"""o que as rotas repetem: json dos objetos, nota de uma correcao, alocar cartao, imagem anotada"""
import cv2
import numpy as np
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from corretor import cartao as modelo_cartao
from corretor.leitura import TAU

from . import analise, config, desenho, fotos
from .banco import Cartao, Contador, Correcao


def letras(prova):
    return modelo_cartao.LETRAS[:prova.k]


def questoes(prova):
    return [{"corretas": q.corretas, "peso": q.peso, "anulada": q.anulada, "conteudo": q.conteudo}
            for q in prova.questoes]


def versao_dict(v):
    return {"ordem": v.ordem, "alternativas": v.alternativas}


def media(v):
    v = [x for x in v if x is not None]
    return round(sum(v) / len(v), 2) if v else None


def em_10(nota, valor):
    return round(10 * nota / valor, 2) if nota is not None and valor else None


# ---------- json

def aluno_json(a):
    return {"id": a.id, "numero": a.numero, "nome": a.nome, "matricula": a.matricula, "codigo": a.codigo,
            "portal": f"{config.URL_PUBLICA}/a/{a.codigo}"}


def aluno_curto(a):
    return {"id": a.id, "numero": a.numero, "nome": a.nome} if a else None


def usuario_curto(u):
    return {"id": u.id, "nome": u.nome, "email": u.email}


def cartao_json(c):
    return {"numero": c.numero, "prova_id": c.prova_id, "versao": c.versao.letra, "aluno": aluno_curto(c.aluno),
            "svg": f"/api/cartoes/{c.numero}.svg", "corrigido": bool(c.correcoes)}


def gabaritos(prova):
    """gabarito como sai impresso em cada versao, pro professor montar o caderno"""
    qs, let = questoes(prova), letras(prova)
    saida = []
    for v in prova.versoes:
        imp = analise.para_impressa(qs, versao_dict(v), let)
        linhas = []
        for i, q in enumerate(imp):
            alt = v.alternativas[i] if v.alternativas else list(range(prova.k))
            linhas.append({"posicao": i + 1, "questao": v.ordem[i] + 1, "corretas": q["corretas"],
                           "alternativas": "".join(let[j] for j in alt)})
        saida.append({"letra": v.letra, "questoes": linhas})
    return saida


def situacao(c):
    """cada questao na ordem da prova original, com a posicao em que apareceu no cartao"""
    prova = c.prova
    qs = questoes(prova)
    av, _ = analise.avaliar(c.respostas, qs)
    ordem = c.cartao.versao.ordem
    pos = {q: i for i, q in enumerate(ordem)}
    saida = []
    for j, a in enumerate(av):
        p = pos[j]
        saida.append({"numero": j + 1, "posicao": p + 1, "marcada": a["marcada"], "marcada_impressa": c.impressas[p],
                      "estado": a["estado"], "corretas": a["corretas"], "peso": a["peso"], "pontos": a["pontos"],
                      "conteudo": qs[j]["conteudo"] or ""})
    return saida


def limiar_duvida(densidades):
    """minimo de tinta pra marcacao fraca nesta foto: o fixo ou a mediana das vazias + folga, o que for maior"""
    d = np.asarray(densidades, dtype=float).ravel()
    vazias = d[d < TAU]   # as nao marcadas. alguma fraca no meio quase nao mexe na mediana
    base = float(np.median(vazias)) if vazias.size else 0.0
    return max(config.DUVIDA_MIN, base + config.DUVIDA_FOLGA)


def eh_duvida(d, minimo):
    return minimo <= d <= config.DUVIDA_MAX


def duvidas_da_leitura(densidades, versao, let):
    """densidades (n, k) na ordem impressa -> marcacoes fracas ja na ordem original"""
    ordem, alt = versao["ordem"], versao.get("alternativas")
    minimo = limiar_duvida(densidades)
    saida = []
    for i, linha in enumerate(densidades):
        for j, d in enumerate(linha):
            if eh_duvida(d, minimo):
                orig = alt[i][j] if alt else j
                saida.append({"questao": ordem[i] + 1, "letra": let[orig], "posicao": i + 1,
                              "letra_impressa": let[j], "densidade": round(float(d), 3)})
    return sorted(saida, key=lambda x: (x["questao"], x["letra"]))


def avisos(c, tipos=None):
    av, _ = analise.avaliar(c.respostas, questoes(c.prova))
    r = analise.avisos(av, c.duvidas or [], c.tremida)
    return [a for a in r if a["tipo"] in tipos] if tipos else r


def correcao_json(c, questoes_tambem=True):
    prova = c.prova
    qs = questoes(prova)
    av, _ = analise.avaliar(c.respostas, qs)
    d = {"id": c.id, "prova": {"id": prova.id, "titulo": prova.titulo}, "aluno": aluno_curto(c.aluno),
         "cartao": c.cartao_numero, "versao": c.cartao.versao.letra, "nota": c.nota, "valor": prova.valor,
         "pontos": c.pontos, "peso_total": analise.peso_total(qs), "acertos": analise.acertos(av), "total": len(qs),
         "tremida": c.tremida, "nitidez": round(c.nitidez) if c.nitidez is not None else None,
         "editada": c.editada, "conferida": bool(c.conferida), "falta_aluno": c.aluno_id is None,
         "imagem": f"/api/correcoes/{c.id}/cartao.jpg", "foto": f"/api/correcoes/{c.id}/foto.jpg",
         "atualizado_em": c.atualizado_em.isoformat(timespec="milliseconds") + "Z",
         "duvidas": c.duvidas or [], "avisos": avisos(c)}
    if questoes_tambem:
        d["questoes"] = situacao(c)
    return d


# ---------- nota

def corrigir(c):
    """recalcula pontos e nota a partir das respostas guardadas (ordem original)"""
    qs = questoes(c.prova)
    _, pontos = analise.avaliar(c.respostas, qs)
    c.pontos = pontos
    c.nota = analise.nota(pontos, analise.peso_total(qs), c.prova.valor)


def recalcular(prova):
    for c in prova.correcoes:
        corrigir(c)
    return len(prova.correcoes)


def anotada_jpeg(c):
    ret = fotos.ler_cinza(c.retificado)
    if ret is None:
        raise HTTPException(404, "A imagem desta correção não está mais guardada.")
    prova = c.prova
    lay = modelo_cartao.Layout(len(c.impressas), prova.k)
    imp = analise.para_impressa(questoes(prova), versao_dict(c.cartao.versao), letras(prova))
    av, _ = analise.avaliar(c.impressas, imp)
    ok, buf = cv2.imencode(".jpg", desenho.anotar_cartao(
        ret, lay, c.impressas, av, [(d["posicao"] - 1, d["letra_impressa"]) for d in c.duvidas or []]), [cv2.IMWRITE_JPEG_QUALITY, 82])
    return buf.tobytes()


def apagar_correcao(db, c):
    """apaga do banco e devolve os arquivos pra apagar depois do commit"""
    nomes = fotos.nomes([c])
    db.delete(c)
    return nomes


def montar_correcao(db, ct, bgr, res):
    """grava as fotos e cria ou atualiza a correcao do cartao com a leitura. nao faz commit.
    -> (correcao, anterior ou None, nomes velhos pra apagar depois do commit, nomes novos)"""
    prova = ct.prova
    questoes(prova)      # carrega antes de criar a correcao, senao o autoflush grava ela sem nota
    let = letras(prova)
    vd = versao_dict(ct.versao)
    if ct.aluno_id is not None:
        c = correcao_do_aluno(db, prova.id, ct.aluno_id)
    else:
        c = db.scalar(select(Correcao).where(Correcao.cartao_numero == ct.numero))
    # o que tinha antes, pra tela avisar que o cartao ja tinha sido corrigido
    anterior = None if c is None else {
        "nota": c.nota, "editada": bool(c.editada),
        "em": (c.atualizado_em or c.criado_em).isoformat(timespec="milliseconds") + "Z"}
    velhos = fotos.nomes([c]) if c else []
    novos = [fotos.gravar(bgr, "foto", 85),
             fotos.gravar(np.clip(res.retificado, 0, 255).astype(np.uint8), "cartao", 92)]
    if c is None:
        c = Correcao(prova=prova, aluno_id=ct.aluno_id)
        db.add(c)
    c.cartao_numero = ct.numero
    c.impressas = list(res.respostas)
    c.respostas = analise.para_original(res.respostas, vd, let)
    c.duvidas = duvidas_da_leitura(res.densidades, vd, let)
    c.tremida, c.nitidez = bool(res.tremida), float(res.nitidez)
    c.foto, c.retificado = novos
    c.editada = False
    c.conferida = False
    corrigir(c)
    return c, anterior, velhos, novos


# ---------- cartoes

def reservar_numeros(db, qtd):
    cont = db.get(Contador, "cartao", with_for_update=True)
    if cont is None:
        cont = Contador(nome="cartao", valor=config.PRIMEIRO_CARTAO - 1)
        db.add(cont)
    maior = db.scalar(select(func.max(Cartao.numero)).where(Cartao.numero >= config.PRIMEIRO_CARTAO)) or 0
    ini = max(cont.valor, maior, config.PRIMEIRO_CARTAO - 1) + 1
    fim = ini + qtd - 1
    if fim > modelo_cartao.MAX_ID:
        raise HTTPException(409, "Acabaram os números de cartão disponíveis.")
    cont.valor = fim
    return list(range(ini, fim + 1))


def garantir_cartoes(db, prova):
    """um cartao por aluno, versoes em rodizio pela ordem da chamada. so cria os que faltam"""
    for _ in range(3):
        tem = {c.aluno_id for c in prova.cartoes if c.aluno_id is not None}
        faltam = [(i, a) for i, a in enumerate(prova.turma.alunos) if a.id not in tem]
        if not faltam:
            return
        nv = len(prova.versoes)
        try:
            for (i, a), num in zip(faltam, reservar_numeros(db, len(faltam))):
                db.add(Cartao(numero=num, prova=prova, versao=prova.versoes[i % nv], aluno=a))
            db.commit()
            return
        except IntegrityError:
            # outra requisicao criou ao mesmo tempo
            db.rollback()
            db.refresh(prova)
    raise HTTPException(409, "Não consegui criar os cartões agora. Tente de novo.")


def criar_brancos(db, prova, qtd):
    nv = len(prova.versoes)
    ja = sum(1 for c in prova.cartoes if c.aluno_id is None)
    novos = []
    for i, num in enumerate(reservar_numeros(db, qtd)):
        c = Cartao(numero=num, prova=prova, versao=prova.versoes[(ja + i) % nv], aluno=None)
        db.add(c)
        novos.append(c)
    db.commit()
    return novos


def info_cartao(c):
    prova = c.prova
    info = {"titulo": prova.titulo, "turma": prova.turma.nome, "data": prova.data.strftime("%d/%m/%Y")}
    if prova.n_versoes > 1:
        info["versao"] = c.versao.letra
    qr = None
    if c.aluno is not None:
        import segno
        info["aluno"], info["numero"] = c.aluno.nome, c.aluno.numero
        qr = segno.make(f"{config.URL_PUBLICA}/a/{c.aluno.codigo}", error="m").matrix
    return info, qr


def svg_cartao(c):
    info, qr = info_cartao(c)
    lay = modelo_cartao.Layout(len(c.prova.questoes), c.prova.k)
    return modelo_cartao.svg(lay, c.numero, info, qr)


# ---------- alunos

def codigo_livre(db, modelo):
    from .seguranca import sortear_codigo
    while True:
        cod = sortear_codigo()
        if db.scalar(select(modelo.id).where(modelo.codigo == cod)) is None:
            return cod


def correcao_do_aluno(db, prova_id, aluno_id):
    return db.scalar(select(Correcao).where(Correcao.prova_id == prova_id, Correcao.aluno_id == aluno_id))

