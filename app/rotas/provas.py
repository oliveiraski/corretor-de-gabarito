import datetime
import html

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from corretor import cartao as modelo_cartao

from .. import acesso, analise, fotos, seguranca, servico
from ..banco import Prova, Questao, Usuario, Versao, sessao_db

rota = APIRouter(prefix="/api")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)

MAX_VERSOES = 6
MAX_BRANCOS = 200


class DadosQuestao(BaseModel):
    corretas: str = Field("", max_length=10)
    peso: float = Field(1.0, gt=0, le=100)
    conteudo: str = Field("", max_length=80)
    anulada: bool = False


class DadosProva(BaseModel):
    titulo: str = Field(min_length=1, max_length=120)
    data: datetime.date | None = None
    valor: float = Field(10.0, gt=0, le=1000)
    k: int = 5
    versoes: int = Field(1, ge=1, le=MAX_VERSOES)
    embaralhar: bool = False
    questoes: list[DadosQuestao] = Field(min_length=1, max_length=modelo_cartao.MAX_Q)


class MudarProva(BaseModel):
    titulo: str | None = Field(None, min_length=1, max_length=120)
    data: datetime.date | None = None
    valor: float | None = Field(None, gt=0, le=1000)
    k: int | None = None
    versoes: int | None = Field(None, ge=1, le=MAX_VERSOES)
    embaralhar: bool | None = None
    questoes: list[DadosQuestao] | None = Field(None, min_length=1, max_length=modelo_cartao.MAX_Q)


class Publicar(BaseModel):
    publicada: bool = True


class Brancos(BaseModel):
    quantidade: int = Field(ge=1, le=MAX_BRANCOS)


def _frase(msg):
    msg = str(msg)
    return msg[:1].upper() + msg[1:] + ("" if msg.endswith(".") else ".")


def validar(n, k, questoes):
    """-> lista de dicts limpos. levanta 422 com a mensagem pronta"""
    try:
        modelo_cartao.Layout(n, k)
    except ValueError as e:
        raise HTTPException(422, _frase(e))
    letras = modelo_cartao.LETRAS[:k]
    saida = []
    for i, q in enumerate(questoes):
        c = "".join(sorted(set(q["corretas"].upper()) - set(" ,;/")))
        fora = [x for x in c if x not in letras]
        if fora:
            raise HTTPException(422, f"Questão {i + 1}: a alternativa {fora[0]} não existe "
                                     f"(a prova tem {k} alternativas, de A a {letras[-1]}).")
        if not c and not q["anulada"]:
            raise HTTPException(422, f"Questão {i + 1}: escolha a alternativa correta ou anule a questão.")
        saida.append({"corretas": c, "peso": float(q["peso"]), "conteudo": (q["conteudo"] or "").strip(),
                      "anulada": bool(q["anulada"])})
    return saida


def criar_versoes(prova, n):
    for i, v in enumerate(analise.gerar_versoes(n, prova.k, prova.n_versoes, prova.embaralhar)):
        prova.versoes.append(Versao(letra="ABCDEFGHIJ"[i], ordem=v["ordem"], alternativas=v["alternativas"]))


def prova_json(db, u, p):
    qs = servico.questoes(p)
    return {"id": p.id, "turma": {"id": p.turma.id, "nome": p.turma.nome}, "papel": acesso.papel_na_turma(db, u, p.turma),
            "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor, "n": len(qs), "k": p.k,
            "letras": servico.letras(p), "versoes": p.n_versoes, "embaralhar": p.embaralhar, "publicada": p.publicada,
            "questoes": [{"numero": i + 1, **q} for i, q in enumerate(qs)], "peso_total": analise.peso_total(qs),
            "gabaritos": servico.gabaritos(p), "corrigidos": len(p.correcoes), "cartoes": len(p.cartoes)}


@rota.post("/turmas/{turma_id}/provas", status_code=201)
def criar_prova(turma_id: int, d: DadosProva, u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id, acesso.ESCREVER)
    qs = validar(len(d.questoes), d.k, [q.model_dump() for q in d.questoes])
    p = Prova(turma_id=t.id, titulo=d.titulo.strip(), data=d.data or datetime.date.today(), valor=d.valor, k=d.k,
              n_versoes=d.versoes, embaralhar=d.embaralhar, publicada=False)
    for i, q in enumerate(qs):
        p.questoes.append(Questao(ordem=i, **q))
    criar_versoes(p, len(qs))
    db.add(p)
    db.commit()
    db.refresh(p)
    return prova_json(db, u, p)


@rota.get("/provas/{prova_id}")
def ver_prova(prova_id: int, u: Usuario = Eu, db: Session = Db):
    return prova_json(db, u, acesso.prova(db, u, prova_id))


@rota.patch("/provas/{prova_id}")
def mudar_prova(prova_id: int, d: MudarProva, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id, acesso.ESCREVER)
    n_velho = len(p.questoes)
    n = len(d.questoes) if d.questoes is not None else n_velho
    k = d.k if d.k is not None else p.k
    nv = d.versoes if d.versoes is not None else p.n_versoes
    emb = d.embaralhar if d.embaralhar is not None else p.embaralhar
    estrutura = (n, k, nv, emb) != (n_velho, p.k, p.n_versoes, p.embaralhar)
    if estrutura and p.correcoes:
        raise HTTPException(409, f"Esta prova já tem {len(p.correcoes)} cartão(ões) corrigido(s). Depois de corrigir "
                                 "não dá para mudar o número de questões, de alternativas, de versões nem o "
                                 "embaralhamento, porque os cartões já lidos deixariam de valer. Apague as correções "
                                 "ou crie outra prova.")
    novas = [q.model_dump() for q in d.questoes] if d.questoes is not None else servico.questoes(p)
    novas = validar(n, k, novas)

    if d.titulo is not None:
        p.titulo = d.titulo.strip()
    if d.data is not None:
        p.data = d.data
    if d.valor is not None:
        p.valor = d.valor
    if n == n_velho:
        for q, nova in zip(p.questoes, novas):
            q.corretas, q.peso, q.conteudo, q.anulada = nova["corretas"], nova["peso"], nova["conteudo"], nova["anulada"]
    else:
        p.questoes.clear()
        db.flush()
        for i, q in enumerate(novas):
            p.questoes.append(Questao(ordem=i, **q))

    aviso = None
    if estrutura:
        apagados = len(p.cartoes)
        p.cartoes.clear()
        db.flush()
        p.versoes.clear()
        db.flush()
        p.k, p.n_versoes, p.embaralhar = k, nv, emb
        criar_versoes(p, n)
        if apagados:
            aviso = (f"A estrutura da prova mudou: os {apagados} cartões gerados antes foram descartados. "
                     "Gere e imprima os cartões de novo.")
    db.flush()
    recalc = servico.recalcular(p)
    db.commit()
    db.refresh(p)
    return prova_json(db, u, p) | {"recalculadas": recalc, "aviso": aviso}


@rota.post("/provas/{prova_id}/publicar")
def publicar(prova_id: int, d: Publicar | None = None, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id, acesso.ESCREVER)
    p.publicada = True if d is None else d.publicada
    db.commit()
    return {"id": p.id, "publicada": p.publicada}


@rota.delete("/provas/{prova_id}", status_code=204)
def apagar_prova(prova_id: int, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id, acesso.ESCREVER)
    nomes = fotos.nomes(p.correcoes)
    db.delete(p)
    db.commit()
    fotos.apagar(nomes)


# ---------- cartoes

def _ordenados(p):
    return sorted(p.cartoes, key=lambda c: (c.aluno is None, c.aluno.numero if c.aluno else 0, c.numero))


@rota.get("/provas/{prova_id}/cartoes")
def listar_cartoes(prova_id: int, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id)
    # quem so le (coordenacao) ve a lista mas nao cria cartao
    if acesso.NIVEL[acesso.papel_na_turma(db, u, p.turma)] >= acesso.ESCREVER:
        servico.garantir_cartoes(db, p)
        db.refresh(p)
    return [servico.cartao_json(c) for c in _ordenados(p)]


@rota.post("/provas/{prova_id}/cartoes/brancos", status_code=201)
def criar_brancos(prova_id: int, d: Brancos, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id, acesso.ESCREVER)
    return [servico.cartao_json(c) for c in servico.criar_brancos(db, p, d.quantidade)]


@rota.get("/cartoes/{numero}.svg")
def cartao_svg(numero: int, u: Usuario = Eu, db: Session = Db):
    c = acesso.cartao(db, u, numero)
    return Response(servico.svg_cartao(c), media_type="image/svg+xml",
                    headers={"Content-Disposition": f'inline; filename="cartao-{numero}.svg"'})


CSS_IMPRIMIR = (
    "@page{size:A4;margin:0}html,body{margin:0;padding:0}"
    ".p{width:210mm;height:296.9mm;overflow:hidden;break-after:page;background:#fff}"
    ".p:last-child{break-after:auto}svg{display:block}"
    ".b{position:fixed;top:12px;right:12px;font:16px sans-serif;padding:10px 18px;cursor:pointer}"
    "@media screen{body{background:#888}.p{margin:12px auto;box-shadow:0 2px 8px #0005}}"
    "@media print{.b{display:none}}"
)


@rota.get("/provas/{prova_id}/cartoes/imprimir", response_class=HTMLResponse)
def imprimir(prova_id: int, numeros: str | None = None, u: Usuario = Eu, db: Session = Db):
    """todos os cartoes da prova, um por pagina a4. numeros=10001,10002 escolhe quais"""
    p = acesso.prova(db, u, prova_id)
    if acesso.NIVEL[acesso.papel_na_turma(db, u, p.turma)] >= acesso.ESCREVER:
        servico.garantir_cartoes(db, p)
        db.refresh(p)
    cartoes = _ordenados(p)
    if numeros:
        try:
            quero = {int(x) for x in numeros.split(",") if x.strip()}
        except ValueError:
            raise HTTPException(422, "Use números separados por vírgula em 'numeros'.")
        cartoes = [c for c in cartoes if c.numero in quero]
    if not cartoes:
        raise HTTPException(404, "Nenhum cartão para imprimir. Cadastre os alunos ou crie cartões em branco.")
    paginas = "\n".join(f'<div class="p">{servico.svg_cartao(c)}</div>' for c in cartoes)
    titulo = html.escape(f"Cartões — {p.titulo}")
    return ('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
            f"<title>{titulo}</title><style>{CSS_IMPRIMIR}</style></head><body>"
            '<button class="b" onclick="print()">Imprimir</button>' + paginas + "</body></html>")
