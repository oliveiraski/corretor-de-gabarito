import logging
import secrets
import time

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from corretor import ErroCartao, processar
from corretor.pipeline import NITIDEZ_MIN
from corretor.leitura import TAU

from .. import acesso, analise, config, desenho, fotos, seguranca, servico
from ..banco import Aluno, Cartao, Correcao, Usuario, sessao_db

rota = APIRouter(prefix="/api")
log = logging.getLogger("uvicorn.error")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)

NAO_E_IMAGEM = "O arquivo enviado não é uma imagem. Envie uma foto em JPEG ou PNG."
MSG_SUBSTITUIU = "Este aluno já tinha uma correção nesta prova. A nova leitura substituiu a anterior."
MSG_SUBSTITUIU_BRANCO = "Este cartão já tinha sido lido. A nova leitura substituiu a anterior."
MSG_FALTA_ALUNO = "Cartão em branco: escolha de qual aluno é esta prova."


def abrir_foto(foto):
    """arquivo enviado -> imagem bgr. 422 com a causa se nao servir"""
    tipo = (foto.content_type or "").lower()
    if tipo and not (tipo.startswith("image/") or tipo == "application/octet-stream"):
        raise HTTPException(422, NAO_E_IMAGEM)
    dados = foto.file.read(config.MAX_BYTES + 1)
    if len(dados) > config.MAX_BYTES:
        raise HTTPException(422, "Foto grande demais (máximo de 15 MB). Tire a foto com resolução menor.")
    bgr = cv2.imdecode(np.frombuffer(dados, np.uint8), cv2.IMREAD_COLOR) if dados else None
    if bgr is None:
        raise HTTPException(422, NAO_E_IMAGEM)
    if bgr.shape[0] * bgr.shape[1] > config.MAX_PIXELS:
        raise HTTPException(422, "Foto grande demais (máximo de 40 megapixels). Tire a foto com resolução menor.")
    if min(bgr.shape[:2]) < 300:
        raise HTTPException(422, "Foto pequena demais para ler o cartão. Tire outra com mais resolução.")
    return bgr


def rodar(bgr, guardar_etapas=False):
    try:
        return processar(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), guardar_etapas=guardar_etapas)
    except ErroCartao as e:
        if config.GUARDAR_RECUSADAS:
            guardar_recusada(bgr)
        raise HTTPException(422, str(e))


def guardar_recusada(bgr, manter=20):
    try:
        pasta = config.PASTA_FOTOS / "recusadas"
        pasta.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(pasta / f"{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(3)}.jpg"), bgr)
        for velha in sorted(pasta.glob("*.jpg"))[:-manter]:
            velha.unlink(missing_ok=True)
    except OSError:
        pass


def resposta_correcao(c, substituiu=False, anterior=None):
    msgs = []
    if substituiu:
        msgs.append(MSG_SUBSTITUIU if c.aluno_id is not None else MSG_SUBSTITUIU_BRANCO)
        if anterior and anterior["editada"]:
            msgs.append("A correção anterior tinha ajustes feitos à mão, que foram trocados por esta leitura.")
    if c.aluno_id is None:
        msgs.append(MSG_FALTA_ALUNO)
    return servico.correcao_json(c) | {"substituiu": substituiu, "anterior": anterior, "mensagens": msgs}


# sem async de proposito: o fastapi roda numa thread e o processamento nao trava o servidor
@rota.post("/ler")
def ler(foto: UploadFile = File(...), u: Usuario = Eu, db: Session = Db):
    try:
        return _ler(foto, u, db)
    except HTTPException as e:
        # o motivo vai pro log, a foto nao e guardada quando nao le
        if e.status_code == 422:
            log.info("leitura recusada (usuario %s): %s", u.id, e.detail)
        raise


def _ler(foto, u, db):
    bgr = abrir_foto(foto)
    res = rodar(bgr)
    ct = db.get(Cartao, res.ident)
    if ct is None:
        raise HTTPException(422, f"O cartão nº {res.ident} não está cadastrado. Ele pode ser de uma prova apagada "
                                 "ou ter sido gerado antes de uma mudança na prova. Gere os cartões no aplicativo "
                                 "e imprima de novo.")
    prova = ct.prova
    acesso.exigir(db, u, prova.turma, acesso.ESCREVER)
    n, k = len(prova.questoes), prova.k
    if (res.layout.n, res.layout.k) != (n, k):
        raise HTTPException(422, f"Cartão desatualizado: ele tem {res.layout.n} questões com {res.layout.k} "
                                 f"alternativas, mas a prova agora tem {n} com {k}. Reimprima os cartões desta prova.")
    c, anterior, velhos, novos = servico.montar_correcao(db, ct, bgr, res)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fotos.apagar(novos)
        raise HTTPException(409, "Este cartão está sendo lido em outro aparelho agora. Tente de novo.")
    fotos.apagar(velhos)
    db.refresh(c)
    return resposta_correcao(c, anterior is not None, anterior)


# ---------- correcoes

class MudarCorrecao(BaseModel):
    respostas: list[str] | None = Field(None, max_length=100)     # na ordem impressa no cartao
    conferidas: list[int] | None = Field(None, max_length=100)    # questoes (ordem original) cuja duvida some
    aluno_id: int | None = None
    conferida: bool | None = None       # professor confirmou que a leitura ta certa


@rota.get("/provas/{prova_id}/correcoes")
def listar_correcoes(prova_id: int, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id)
    cs = sorted(p.correcoes, key=lambda c: (c.aluno is None, c.aluno.numero if c.aluno else 0, c.cartao_numero))
    return [servico.correcao_json(c, questoes_tambem=False) for c in cs]


@rota.get("/correcoes/{correcao_id}")
def ver_correcao(correcao_id: int, u: Usuario = Eu, db: Session = Db):
    return resposta_correcao(acesso.correcao(db, u, correcao_id))


@rota.patch("/correcoes/{correcao_id}")
def mudar_correcao(correcao_id: int, d: MudarCorrecao, u: Usuario = Eu, db: Session = Db):
    c = acesso.correcao(db, u, correcao_id, acesso.ESCREVER)
    prova = c.prova
    let = servico.letras(prova)
    ordem = c.cartao.versao.ordem
    duvidas = list(c.duvidas or [])

    if d.respostas is not None:
        if len(d.respostas) != len(c.impressas):
            raise HTTPException(422, f"Envie {len(c.impressas)} respostas, uma por questão, na ordem do cartão.")
        novas = []
        for i, r in enumerate(d.respostas):
            r = "".join(sorted(set(r.upper()) - set(" ,;/")))
            fora = [x for x in r if x not in let]
            if fora:
                raise HTTPException(422, f"Posição {i + 1} do cartão: a alternativa {fora[0]} não existe nesta prova.")
            novas.append(r)
        mudou = {ordem[i] + 1 for i, (a, b) in enumerate(zip(c.impressas, novas)) if a != b}
        if mudou:
            c.impressas = novas
            c.respostas = analise.para_original(novas, servico.versao_dict(c.cartao.versao), let)
            c.editada = True
            duvidas = [x for x in duvidas if x["questao"] not in mudou]
    if d.conferidas:
        duvidas = [x for x in duvidas if x["questao"] not in set(d.conferidas)]
    c.duvidas = duvidas

    substituiu = False
    velhos = []
    if "aluno_id" in d.model_fields_set and d.aluno_id != c.aluno_id:
        if c.cartao.aluno_id is not None:
            raise HTTPException(422, f"Este cartão foi impresso para {c.cartao.aluno.nome}. Só a correção de "
                                     "um cartão em branco pode trocar de aluno.")
        if d.aluno_id is not None:
            a = db.get(Aluno, d.aluno_id)
            if a is None or a.turma_id != prova.turma_id:
                raise HTTPException(422, "Esse aluno não é da turma desta prova.")
            outra = servico.correcao_do_aluno(db, prova.id, a.id)
            if outra is not None:
                velhos = servico.apagar_correcao(db, outra)
                db.flush()
                substituiu = True
        c.aluno_id = d.aluno_id
    if d.conferida is not None:
        c.conferida = d.conferida
    servico.corrigir(c)
    db.commit()
    fotos.apagar(velhos)
    db.refresh(c)
    return resposta_correcao(c, substituiu)


@rota.delete("/correcoes/{correcao_id}", status_code=204)
def apagar_correcao(correcao_id: int, u: Usuario = Eu, db: Session = Db):
    c = acesso.correcao(db, u, correcao_id, acesso.ESCREVER)
    nomes = servico.apagar_correcao(db, c)
    db.commit()
    fotos.apagar(nomes)


# ---------- diagnostico: mostra cada etapa do processamento, nao guarda nada

def _data_url(img, larg=900):
    if img.dtype == bool:
        img = np.where(img, 0, 255).astype(np.uint8)
    img = np.clip(img, 0, 255).astype(np.uint8)
    if img.shape[1] > larg:
        esc = larg / img.shape[1]
        img = cv2.resize(img, (larg, int(img.shape[0] * esc)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 80])
    import base64
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def _marcas(e, cantos=()):
    vis = cv2.cvtColor(np.clip(e["cinza"], 0, 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
    for c in e["candidatas"]:
        cv2.rectangle(vis, (c.x0 - 3, c.y0 - 3), (c.x1 + 3, c.y1 + 3), (200, 120, 0), 2)
    for i, (x, y) in enumerate(cantos):
        cv2.circle(vis, (int(x), int(y)), 16, (0, 0, 230), 3)
        cv2.putText(vis, str(i + 1), (int(x) + 20, int(y) + 30), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 230), 3)
    return vis


def _candidatas(e):
    return [[int(c.x0), int(c.y0), int(c.x1), int(c.y1)] for c in e["candidatas"]]


def _tamanho(e):
    return [int(e["cinza"].shape[1]), int(e["cinza"].shape[0])]


def _falha_diagnostico(err):
    """mesma mensagem de sempre, mais o que deu pra mostrar ate o ponto da falha"""
    e = err.etapas
    corpo = {"detail": str(err)}
    if e:
        corpo |= {"etapas": [
            {"nome": "cinza", "titulo": "Tons de cinza (foto reduzida)", "imagem": _data_url(e["cinza"])},
            {"nome": "suave", "titulo": "Suavizada (filtro gaussiano)", "imagem": _data_url(e["suave"])},
            {"nome": "binaria", "titulo": "Binarizada (limiar adaptativo)", "imagem": _data_url(e["binaria"])},
            {"nome": "marcas", "titulo": "Candidatas a marca", "imagem": _data_url(_marcas(e))}],
            "candidatas": _candidatas(e), "tamanho": _tamanho(e),
            "nitidez": round(float(err.nitidez), 1), "tremida": bool(err.nitidez < NITIDEZ_MIN),
            "tempos_ms": {k: round(1000 * v, 1) for k, v in err.tempos.items()}}
    return JSONResponse(status_code=422, content=corpo)


@rota.post("/diagnostico")
def diagnostico(foto: UploadFile = File(...), u: Usuario = Eu):
    bgr = abrir_foto(foto)
    try:
        res = processar(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), guardar_etapas=True)
    except ErroCartao as err:
        return _falha_diagnostico(err)
    e = res.etapas
    lay = res.layout
    minimo = servico.limiar_duvida(res.densidades)
    duv = [(i, lay.letras[j]) for i, linha in enumerate(res.densidades) for j, d in enumerate(linha)
           if servico.eh_duvida(d, minimo)]
    etapas = [
        {"nome": "cinza", "titulo": "Tons de cinza (foto reduzida)", "imagem": _data_url(e["cinza"])},
        {"nome": "suave", "titulo": "Suavizada (filtro gaussiano)", "imagem": _data_url(e["suave"])},
        {"nome": "binaria", "titulo": "Binarizada (limiar adaptativo)", "imagem": _data_url(e["binaria"])},
        {"nome": "marcas", "titulo": "Candidatas e as 4 marcas escolhidas", "imagem": _data_url(_marcas(e, res.cantos))},
        {"nome": "retificado", "titulo": "Cartão retificado", "imagem": _data_url(res.retificado)},
        {"nome": "leitura", "titulo": "Leitura das bolinhas",
         "imagem": _data_url(desenho.anotar_cartao(res.retificado, lay, res.respostas, None, duv))},
    ]
    return {"cartao": res.ident, "n": lay.n, "k": lay.k, "respostas": res.respostas,
            "nitidez": round(float(res.nitidez), 1), "tremida": bool(res.tremida),
            "tempos_ms": {k: round(1000 * v, 1) for k, v in res.tempos.items()},
            "tempo_total_ms": round(1000 * sum(res.tempos.values()), 1),
            "limiar_marcada": TAU, "faixa_duvida": [config.DUVIDA_MIN, config.DUVIDA_MAX],
            "densidades": [[round(float(d), 3) for d in linha] for linha in res.densidades],
            "densidades_codigo": [round(float(d), 3) for d in res.densidades_codigo],
            "cantos": [[round(float(x), 1), round(float(y), 1)] for x, y in res.cantos],
            "tamanho": _tamanho(e), "candidatas": _candidatas(e),
            "etapas": etapas}


def jpeg(dados):
    return Response(dados, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=0"})


@rota.get("/correcoes/{correcao_id}/cartao.jpg")
def imagem_anotada(correcao_id: int, u: Usuario = Eu, db: Session = Db):
    return jpeg(servico.anotada_jpeg(acesso.correcao(db, u, correcao_id)))


@rota.get("/correcoes/{correcao_id}/foto.jpg")
def foto_original(correcao_id: int, u: Usuario = Eu, db: Session = Db):
    dados = fotos.ler(acesso.correcao(db, u, correcao_id).foto)
    if dados is None:
        raise HTTPException(404, "A foto desta correção não está mais guardada.")
    return jpeg(dados)
