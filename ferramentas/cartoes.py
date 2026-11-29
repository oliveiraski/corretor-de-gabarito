"""gera docs/cartoes-demo.pdf: um cartao por pagina a4, na ordem de app/demo.py.
uso (da raiz): python ferramentas/cartoes.py"""
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

import segno

from app import demo
from corretor import cartao

SAIDA = RAIZ / "docs" / "cartoes-demo.pdf"
CAMINHOS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
]


def achar_chrome():
    cand = [os.environ.get("CHROME")] + CAMINHOS
    for c in cand:
        if c and (os.path.isfile(c) or shutil.which(c)):
            return c
    raise SystemExit("chrome nao encontrado, defina a variavel CHROME")


def svgs():
    alunos = {a[0]: a for a in demo.ALUNOS}
    for prova in demo.PROVAS:
        lay = cartao.Layout(prova["n"], prova["k"])
        for ident, num, versao in prova["cartoes"]:
            info = {"titulo": prova["titulo"], "turma": demo.TURMA}
            if prova["versoes"] > 1:
                info["versao"] = versao
            qr = None
            if num is not None:
                _, nome, codigo = alunos[num]
                info["aluno"], info["numero"] = nome, num
                qr = segno.make(demo.URL_PORTAL + codigo, error="m").matrix
            yield cartao.svg(lay, ident, info, qr)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    # contêiner um pouco menor que a pagina pra o chrome nao criar pagina em branco por arredondamento
    css = ("@page{size:A4;margin:0}html,body{margin:0;padding:0}"
           ".p{width:210mm;height:296.9mm;overflow:hidden;break-after:page}"
           ".p:last-child{break-after:auto}svg{display:block}")
    corpo = "\n".join(f'<div class="p">{s}</div>' for s in svgs())
    html = f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>{corpo}</body></html>'
    tmp = pathlib.Path(tempfile.mkdtemp())
    try:
        arq = tmp / "cartoes.html"
        arq.write_text(html, encoding="utf-8")
        SAIDA.parent.mkdir(exist_ok=True)
        cmd = [achar_chrome(), "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
               f"--print-to-pdf={SAIDA}", arq.as_uri()]
        subprocess.run(cmd, check=True, timeout=180, capture_output=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("gravado", SAIDA)


if __name__ == "__main__":
    main()
