import datetime
import hashlib
import hmac
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .banco import Login, Usuario, agora, sessao_db
from .config import COOKIE_SEGURO

COOKIE = "sessao"
VALIDADE = datetime.timedelta(days=30)

N, R, P = 2 ** 14, 8, 1

# codigos do portal e convites: sem 0/O e 1/I pra nao confundir
ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def sortear_codigo(tam=8):
    return "".join(secrets.choice(ALFABETO) for _ in range(tam))


def hash_senha(senha):
    sal = secrets.token_bytes(16)
    h = hashlib.scrypt(senha.encode(), salt=sal, n=N, r=R, p=P, dklen=32)
    return f"scrypt${sal.hex()}${h.hex()}"


def conferir_senha(senha, guardado):
    try:
        _, sal, h = guardado.split("$")
        novo = hashlib.scrypt(senha.encode(), salt=bytes.fromhex(sal), n=N, r=R, p=P, dklen=32)
    except ValueError:
        return False
    return hmac.compare_digest(novo.hex(), h)


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def abrir_login(db, usuario, resposta):
    token = secrets.token_urlsafe(32)
    db.add(Login(token_hash=hash_token(token), usuario_id=usuario.id, expira_em=agora() + VALIDADE))
    db.commit()
    resposta.set_cookie(COOKIE, token, max_age=int(VALIDADE.total_seconds()), httponly=True,
                        samesite="lax", secure=COOKIE_SEGURO, path="/")


def fechar_login(db, request, resposta):
    token = request.cookies.get(COOKIE)
    if token:
        login = db.get(Login, hash_token(token))
        if login:
            db.delete(login)
            db.commit()
    resposta.delete_cookie(COOKIE, path="/")


def usuario_atual(request: Request, db: Session = Depends(sessao_db)):
    token = request.cookies.get(COOKIE)
    login = db.get(Login, hash_token(token)) if token else None
    if login is None or login.expira_em < agora():
        raise HTTPException(401, "Entre na sua conta para continuar.")
    return db.get(Usuario, login.usuario_id)


class Freio:
    """conta erros por chave (email, ip) numa janela de tempo. fica na memoria do processo"""

    def __init__(self, janela, maximo):
        self.janela, self.maximo = janela, maximo
        self.erros = {}

    def bloqueado(self, chave):
        t = time.monotonic()
        self.erros[chave] = [x for x in self.erros.get(chave, []) if t - x < self.janela]
        return len(self.erros[chave]) >= self.maximo

    def anotar(self, chave):
        self.erros.setdefault(chave, []).append(time.monotonic())

    def limpar(self, chave=None):
        if chave is None:
            self.erros.clear()
        else:
            self.erros.pop(chave, None)


# 8 senhas erradas por email em 15 min
freio_senha = Freio(15 * 60, 8)
# portal: 20 codigos errados por ip em 15 min
freio_portal = Freio(15 * 60, 20)
