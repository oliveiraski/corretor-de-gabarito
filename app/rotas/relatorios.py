import io
import re
from collections import Counter

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.orm import Session

from .. import acesso, analise, seguranca, servico
from ..banco import Usuario, sessao_db

rota = APIRouter(prefix="/api")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)

TIPOS = ("dupla", "branco", "duvidosa", "tremida")
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def com_aluno(p):
    return [c for c in p.correcoes if c.aluno_id is not None]


def resumo(p):
    return analise.resumo_prova(servico.questoes(p), servico.letras(p), [c.respostas for c in com_aluno(p)], p.valor)


def contar(avs):
    n = Counter(a["tipo"] for a in avs)
    return {t: n.get(t, 0) for t in TIPOS}


@rota.get("/provas/{prova_id}/relatorio")
def relatorio_prova(prova_id: int, u: Usuario = Eu, db: Session = Db):
    p = acesso.prova(db, u, prova_id)
    qs = servico.questoes(p)
    por_aluno = {c.aluno_id: c for c in com_aluno(p)}
    alunos, lista = [], []
    for a in p.turma.alunos:
        c = por_aluno.get(a.id)
        if c is None:
            alunos.append(servico.aluno_curto(a) | {"situacao": "falta corrigir", "correcao_id": None, "nota": None,
                                                     "acertos": None, "editada": False, "avisos": None})
            continue
        avs = servico.avisos(c)
        av, _ = analise.avaliar(c.respostas, qs)
        alunos.append(servico.aluno_curto(a) | {"situacao": "corrigido", "correcao_id": c.id, "nota": c.nota,
                                                 "acertos": analise.acertos(av), "editada": c.editada,
                                                 "avisos": contar(avs)})
    sem_aluno = []
    for c in sorted(p.correcoes, key=lambda c: c.cartao_numero):
        avs = servico.avisos(c)
        if c.aluno_id is None:
            sem_aluno.append({"correcao_id": c.id, "cartao": c.cartao_numero, "nota": c.nota, "avisos": contar(avs)})
        quem = servico.aluno_curto(c.aluno)
        lista += [{"aluno": quem, "correcao_id": c.id} | a for a in avs]
    lista.sort(key=lambda x: (x["aluno"] is None, x["aluno"]["numero"] if x["aluno"] else 0, x["correcao_id"],
                              x["questao"] or 0))
    return {"prova": {"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor, "n": len(qs),
                      "k": p.k, "publicada": p.publicada},
            "resumo": resumo(p), "alunos": alunos, "sem_aluno": sem_aluno,
            "avisos": contar(lista) | {"lista": lista}}


def _provas_da_turma(t):
    saida = []
    for p in t.provas:
        r = resumo(p)
        saida.append({"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor,
                      "corrigidos": r["corrigidos"], "media": r["media"], "media_10": servico.em_10(r["media"], p.valor),
                      "aprovados": r["aprovados"]})
    return saida


@rota.get("/turmas/{turma_id}/relatorio")
def relatorio_turma(turma_id: int, u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id)
    provas = _provas_da_turma(t)
    notas = {p.id: {c.aluno_id: c.nota for c in com_aluno(p)} for p in t.provas}
    alunos = []
    for a in t.alunos:
        dele = {str(p.id): notas[p.id].get(a.id) for p in t.provas}
        em10 = [servico.em_10(notas[p.id].get(a.id), p.valor) for p in t.provas]
        alunos.append(servico.aluno_curto(a) | {"notas": dele, "media_10": servico.media(em10)})
    return {"turma": {"id": t.id, "nome": t.nome}, "provas": provas, "alunos": alunos,
            "media_10": servico.media([p["media_10"] for p in provas])}


@rota.get("/alunos/{aluno_id}/boletim")
def boletim(aluno_id: int, u: Usuario = Eu, db: Session = Db):
    a = acesso.aluno(db, u, aluno_id)
    provas, conteudos = [], {}
    for p in a.turma.provas:
        qs = servico.questoes(p)
        c = servico.correcao_do_aluno(db, p.id, a.id)
        m = servico.media([x.nota for x in com_aluno(p)])
        item = {"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor, "publicada": p.publicada,
                "correcao_id": None, "nota": None, "nota_10": None, "acertos": None, "total": len(qs),
                "media_turma": m, "media_turma_10": servico.em_10(m, p.valor)}
        if c is not None:
            av, _ = analise.avaliar(c.respostas, qs)
            item |= {"correcao_id": c.id, "nota": c.nota, "nota_10": servico.em_10(c.nota, p.valor),
                     "acertos": analise.acertos(av)}
            for k, (pts, poss) in analise.por_conteudo(av, qs).items():
                t = conteudos.setdefault(k, [0.0, 0.0])
                t[0] += pts
                t[1] += poss
        provas.append(item)
    return {"aluno": servico.aluno_json(a), "turma": {"id": a.turma.id, "nome": a.turma.nome}, "provas": provas,
            "media_10": servico.media([x["nota_10"] for x in provas]),
            "por_conteudo": [{"conteudo": k, "pontos": round(pts, 2), "possivel": round(poss, 2),
                              "aproveitamento": round(100 * pts / poss) if poss else None}
                             for k, (pts, poss) in sorted(conteudos.items())]}


# ---------- planilhas

def _arquivo(nome):
    nome = re.sub(r"[^A-Za-z0-9]+", "-", nome).strip("-") or "notas"
    return f"notas-{nome}.xlsx"


def _baixar(wb, nome):
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="{_arquivo(nome)}"'})


def _negrito(ws, linha=1):
    from openpyxl.styles import Font
    for c in ws[linha]:
        c.font = Font(bold=True)


@rota.get("/provas/{prova_id}/notas.xlsx")
def planilha_prova(prova_id: int, u: Usuario = Eu, db: Session = Db):
    from openpyxl import Workbook
    p = acesso.prova(db, u, prova_id)
    qs = servico.questoes(p)
    wb = Workbook()
    ws = wb.active
    ws.title = "Notas"
    ws.append(["Nº", "Nome", "Matrícula", f"Nota (de {p.valor:g})", "Acertos"] + [f"Q{i + 1}" for i in range(len(qs))])
    ws.append(["", "Gabarito", "", "", ""] + [("anulada" if q["anulada"] else q["corretas"]) for q in qs])
    _negrito(ws)
    por_aluno = {c.aluno_id: c for c in com_aluno(p)}
    for a in p.turma.alunos:
        c = por_aluno.get(a.id)
        if c is None:
            ws.append([a.numero, a.nome, a.matricula or "", "falta corrigir"])
            continue
        av, _ = analise.avaliar(c.respostas, qs)
        ws.append([a.numero, a.nome, a.matricula or "", c.nota, analise.acertos(av)] + [r or "-" for r in c.respostas])
    ws.column_dimensions["B"].width = 34
    return _baixar(wb, p.titulo)


@rota.get("/turmas/{turma_id}/notas.xlsx")
def planilha_turma(turma_id: int, u: Usuario = Eu, db: Session = Db):
    from openpyxl import Workbook
    t = acesso.turma(db, u, turma_id)
    wb = Workbook()
    ws = wb.active
    ws.title = "Notas"
    ws.append(["Nº", "Nome", "Matrícula"] + [f"{p.titulo} (de {p.valor:g})" for p in t.provas] + ["Média (0 a 10)"])
    _negrito(ws)
    notas = {p.id: {c.aluno_id: c.nota for c in com_aluno(p)} for p in t.provas}
    for a in t.alunos:
        linha = [notas[p.id].get(a.id) for p in t.provas]
        m = servico.media([servico.em_10(x, p.valor) for x, p in zip(linha, t.provas)])
        ws.append([a.numero, a.nome, a.matricula or ""] + linha + [m])
    ws.column_dimensions["B"].width = 34
    return _baixar(wb, t.nome)
