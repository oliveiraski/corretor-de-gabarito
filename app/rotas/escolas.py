from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import analise, seguranca, servico
from ..banco import Escola, Membro, Turma, Usuario, sessao_db
from .conta import eu_json

rota = APIRouter(prefix="/api/escolas")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)

freio_convite = seguranca.Freio(900, 10)


class DadosEscola(BaseModel):
    nome: str = Field(min_length=2, max_length=120)


class Convite(BaseModel):
    codigo: str = Field(min_length=1, max_length=20)


@rota.post("", status_code=201)
def criar_escola(d: DadosEscola, u: Usuario = Eu, db: Session = Db):
    e = Escola(nome=d.nome.strip(), codigo=servico.codigo_livre(db, Escola))
    db.add(e)
    db.add(Membro(usuario=u, escola=e, papel="coordenador"))
    db.commit()
    db.refresh(u)
    return {"id": e.id, "nome": e.nome, "codigo": e.codigo, "papel": "coordenador", "eu": eu_json(u)}


@rota.post("/entrar")
def entrar_na_escola(d: Convite, u: Usuario = Eu, db: Session = Db):
    if freio_convite.bloqueado(u.id):
        raise HTTPException(429, "Muitas tentativas com código errado. Espere alguns minutos.")
    e = db.scalar(select(Escola).where(Escola.codigo == d.codigo.strip().upper()))
    if e is None:
        freio_convite.anotar(u.id)
        raise HTTPException(404, "Código de escola não encontrado. Peça o código de novo à coordenação.")
    m = db.scalar(select(Membro).where(Membro.usuario_id == u.id, Membro.escola_id == e.id))
    ja = m is not None
    if not ja:
        m = Membro(usuario=u, escola=e, papel="professor")
        db.add(m)
        db.commit()
        db.refresh(u)
    return {"id": e.id, "nome": e.nome, "papel": m.papel, "ja_era_membro": ja, "eu": eu_json(u)}


@rota.get("/{escola_id}/painel")
def painel(escola_id: int, u: Usuario = Eu, db: Session = Db):
    e = db.get(Escola, escola_id)
    if e is None:
        raise HTTPException(404, "Escola não encontrada.")
    m = db.scalar(select(Membro).where(Membro.usuario_id == u.id, Membro.escola_id == e.id))
    if m is None or m.papel != "coordenador":
        raise HTTPException(403, "Só a coordenação da escola vê o painel.")
    turmas = []
    passou_escola = total_escola = 0
    for t in db.scalars(select(Turma).where(Turma.escola_id == e.id).order_by(Turma.nome, Turma.id)):
        provas, medias = [], []
        passou = total = 0
        for p in t.provas:
            notas = [c.nota for c in p.correcoes if c.aluno_id is not None]
            m10 = servico.em_10(servico.media(notas), p.valor)
            medias.append(m10)
            # aprovacao da turma conta nota por nota, cada uma na escala da sua prova
            passou += sum(x >= analise.APROVACAO * p.valor for x in notas)
            total += len(notas)
            provas.append({"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "corrigidos": len(notas),
                           "media_10": m10, "aprovados": analise.percentual_aprovados(notas, p.valor)})
        turmas.append({"id": t.id, "nome": t.nome, "dono": {"id": t.dono.id, "nome": t.dono.nome},
                       "alunos": len(t.alunos), "provas": provas, "media_10": servico.media(medias),
                       "aprovados": round(100 * passou / total) if total else None})
        passou_escola += passou
        total_escola += total
    todas = [t["media_10"] for t in turmas if t["media_10"] is not None]
    return {"escola": {"id": e.id, "nome": e.nome, "codigo": e.codigo},
            "membros": [servico.usuario_curto(x.usuario) | {"papel": x.papel}
                        for x in sorted(e.membros, key=lambda x: (x.papel != "coordenador", x.usuario.nome.lower()))],
            "turmas": turmas, "media_10": servico.media(todas),
            "aprovados": round(100 * passou_escola / total_escola) if total_escola else None,
            "abaixo_da_media": sum(1 for x in todas if x < 10 * analise.APROVACAO)}
