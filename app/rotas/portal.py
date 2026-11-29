"""portal do aluno: sem login, so com o codigo do cartao. so mostra prova publicada"""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import analise, servico
from ..banco import Aluno, Correcao, sessao_db
from ..seguranca import freio_portal

rota = APIRouter(prefix="/api/portal")
Db = Depends(sessao_db)


def _aluno(db, request, codigo):
    ip = request.client.host if request.client else "?"
    if freio_portal.bloqueado(ip):
        raise HTTPException(429, "Muitas tentativas com código errado. Espere alguns minutos e tente de novo.")
    a = db.scalar(select(Aluno).where(Aluno.codigo == codigo.strip().upper())) if len(codigo) <= 20 else None
    if a is None:
        freio_portal.anotar(ip)
        raise HTTPException(404, "Código não encontrado. Confira as letras e os números impressos no seu cartão.")
    return a, ip


@rota.get("/{codigo}")
def portal(codigo: str, request: Request, db: Session = Db):
    a, _ = _aluno(db, request, codigo)
    provas = []
    for p in a.turma.provas:
        if not p.publicada:
            continue
        c = servico.correcao_do_aluno(db, p.id, a.id)
        if c is None:
            # publicada mas o cartao dele ainda nao foi lido
            provas.append({"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor,
                           "corrigida": False})
            continue
        qs = servico.questoes(p)
        av, _ = analise.avaliar(c.respostas, qs)
        provas.append({"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor,
                       "corrigida": True, "nota": c.nota,
                       "acertos": analise.acertos(av), "total": len(qs), "versao": c.cartao.versao.letra,
                       "questoes": servico.situacao(c), "avisos": servico.avisos(c, ("dupla", "branco")),
                       "imagem": f"/api/portal/{a.codigo}/correcoes/{c.id}/cartao.jpg"})
    return {"aluno": {"nome": a.nome, "numero": a.numero}, "turma": a.turma.nome, "provas": provas}


@rota.get("/{codigo}/correcoes/{correcao_id}/cartao.jpg")
def imagem(codigo: str, correcao_id: int, request: Request, db: Session = Db):
    a, ip = _aluno(db, request, codigo)
    c = db.get(Correcao, correcao_id)
    if c is None or c.aluno_id != a.id or not c.prova.publicada:
        freio_portal.anotar(ip)
        raise HTTPException(404, "Correção não encontrada.")
    return Response(servico.anotada_jpeg(c), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=0"})
