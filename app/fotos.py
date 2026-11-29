"""arquivos das fotos: a original em jpeg e o cartao retificado. nomes sorteados, o banco guarda so o nome"""
import secrets

import cv2

from . import config


def _pasta():
    config.PASTA_FOTOS.mkdir(parents=True, exist_ok=True)
    return config.PASTA_FOTOS


def gravar(img, sufixo, qualidade=85):
    nome = f"{secrets.token_hex(12)}-{sufixo}.jpg"
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, qualidade])
    if not ok:
        raise RuntimeError("falhou ao codificar jpeg")
    (_pasta() / nome).write_bytes(buf.tobytes())
    return nome


def caminho(nome):
    # o nome vem do banco, mas nao custa conferir
    if not nome or "/" in nome or "\\" in nome or ".." in nome:
        return None
    p = config.PASTA_FOTOS / nome
    return p if p.is_file() else None


def ler(nome):
    p = caminho(nome)
    return p.read_bytes() if p else None


def ler_cinza(nome):
    p = caminho(nome)
    if p is None:
        return None
    return cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)


def nomes(correcoes):
    return [n for c in correcoes for n in (c.foto, c.retificado) if n]


def apagar(lista):
    for nome in lista:
        p = caminho(nome)
        if p:
            try:
                p.unlink()
            except OSError:
                pass
