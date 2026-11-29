import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config, seguranca
from ..banco import Usuario, sessao_db

rota = APIRouter(prefix="/api")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)


class DadosConta(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=200)
    senha: str = Field(min_length=8, max_length=200)
    codigo: str | None = Field(None, max_length=200)


class DadosEntrar(BaseModel):
    email: str = Field(max_length=200)
    senha: str = Field(max_length=200)


def eu_json(u):
    escolas = sorted(u.membros, key=lambda m: m.escola.nome.lower())
    return {"id": u.id, "nome": u.nome, "email": u.email,
            "escolas": [{"id": m.escola.id, "nome": m.escola.nome, "papel": m.papel,
                         "codigo": m.escola.codigo if m.papel == "coordenador" else None} for m in escolas]}


@rota.post("/conta", status_code=201)
def criar_conta(d: DadosConta, resposta: Response, db: Session = Db):
    exigido = config.CODIGO_CADASTRO.strip()
    if exigido:
        veio = (d.codigo or "").strip()
        if not veio:
            raise HTTPException(403, "Peça o código de cadastro a quem cuida do sistema.")
        if not secrets.compare_digest(veio.encode(), exigido.encode()):
            raise HTTPException(403, "Código de cadastro errado.")
    email = d.email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, "E-mail inválido.")
    if db.scalar(select(Usuario).where(Usuario.email == email)):
        raise HTTPException(409, "Já existe uma conta com esse e-mail.")
    u = Usuario(nome=d.nome.strip(), email=email, senha_hash=seguranca.hash_senha(d.senha))
    db.add(u)
    db.commit()
    seguranca.abrir_login(db, u, resposta)
    return eu_json(u)


@rota.post("/entrar")
def entrar(d: DadosEntrar, resposta: Response, db: Session = Db):
    email = d.email.strip().lower()
    if seguranca.freio_senha.bloqueado(email):
        raise HTTPException(429, "Muitas tentativas. Espere alguns minutos.")
    u = db.scalar(select(Usuario).where(Usuario.email == email))
    if u is None or not seguranca.conferir_senha(d.senha, u.senha_hash):
        seguranca.freio_senha.anotar(email)
        raise HTTPException(401, "E-mail ou senha incorretos.")
    seguranca.freio_senha.limpar(email)
    seguranca.abrir_login(db, u, resposta)
    return eu_json(u)


@rota.post("/sair", status_code=204)
def sair(request: Request, resposta: Response, db: Session = Db):
    seguranca.fechar_login(db, request, resposta)
    resposta.status_code = 204
    return resposta


@rota.get("/eu")
def eu(u: Usuario = Eu):
    return eu_json(u)
