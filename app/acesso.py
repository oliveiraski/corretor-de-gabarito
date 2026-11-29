"""permissao e sempre pela turma. dono e professores com quem foi compartilhada leem e escrevem,
coordenador da escola da turma so le, so o dono apaga e compartilha"""
from fastapi import HTTPException
from sqlalchemy import select

from .banco import Aluno, Cartao, Correcao, Membro, Prova, Turma, TurmaProfessor

LER, ESCREVER, DONO = 1, 2, 3
NIVEL = {"coordenador": LER, "professor": ESCREVER, "dono": DONO}


def papel_na_turma(db, usuario, turma):
    if turma.dono_id == usuario.id:
        return "dono"
    if db.get(TurmaProfessor, (turma.id, usuario.id)):
        return "professor"
    if turma.escola_id is not None and db.scalar(select(Membro.id).where(
            Membro.usuario_id == usuario.id, Membro.escola_id == turma.escola_id, Membro.papel == "coordenador")):
        return "coordenador"
    return None


def exigir(db, usuario, turma, nivel=LER):
    papel = papel_na_turma(db, usuario, turma)
    if papel is None:
        raise HTTPException(403, "Você não tem acesso a esta turma.")
    if NIVEL[papel] < nivel:
        if papel == "coordenador":
            raise HTTPException(403, "A coordenação só pode ver esta turma. Quem altera é o professor dela.")
        raise HTTPException(403, "Só quem criou a turma pode fazer isso.")
    return papel


def _achar(db, modelo, ident, msg):
    obj = db.get(modelo, ident)
    if obj is None:
        raise HTTPException(404, msg)
    return obj


def turma(db, usuario, turma_id, nivel=LER):
    t = _achar(db, Turma, turma_id, "Turma não encontrada.")
    exigir(db, usuario, t, nivel)
    return t


def prova(db, usuario, prova_id, nivel=LER):
    p = _achar(db, Prova, prova_id, "Prova não encontrada.")
    exigir(db, usuario, p.turma, nivel)
    return p


def aluno(db, usuario, aluno_id, nivel=LER):
    a = _achar(db, Aluno, aluno_id, "Aluno não encontrado.")
    exigir(db, usuario, a.turma, nivel)
    return a


def cartao(db, usuario, numero, nivel=LER):
    c = _achar(db, Cartao, numero, "Cartão não encontrado.")
    exigir(db, usuario, c.prova.turma, nivel)
    return c


def correcao(db, usuario, correcao_id, nivel=LER):
    c = _achar(db, Correcao, correcao_id, "Correção não encontrada.")
    exigir(db, usuario, c.prova.turma, nivel)
    return c
