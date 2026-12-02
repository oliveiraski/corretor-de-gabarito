import pathlib
import shutil
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse

from corretor import cartao

from . import analise, config
from .banco import criar_tabelas
from .rotas import conta, escolas, leitura, portal, provas, relatorios, turmas



# pedacos da tela de versoes anteriores. aba aberta antes de uma atualizacao ainda pede os nomes velhos
ASSETS_VELHOS = config.PASTA_FOTOS / "web-assets"


def guardar_assets():
    """copia os arquivos da tela atual pra pasta que sobrevive ao deploy (fica no volume das fotos)"""
    origem = config.PASTA_WEB / "assets"
    if not origem.is_dir():
        return
    try:
        ASSETS_VELHOS.mkdir(parents=True, exist_ok=True)
        for f in origem.iterdir():
            if f.is_file() and not (ASSETS_VELHOS / f.name).exists():
                shutil.copy2(f, ASSETS_VELHOS / f.name)
    except OSError:
        pass


@asynccontextmanager
async def ciclo(app):
    criar_tabelas()
    guardar_assets()
    yield


app = FastAPI(title="Corretor de Gabarito", docs_url=None, redoc_url=None, lifespan=ciclo)
for m in (conta, turmas, provas, leitura, relatorios, portal, escolas):
    app.include_router(m.rota)

CAMPOS = {"body": "", "query": "parâmetro ", "path": "endereço ", "header": "cabeçalho ", "cookie": "cookie "}


@app.exception_handler(RequestValidationError)
async def erro_validacao(request: Request, exc: RequestValidationError):
    # o pydantic responde em ingles, aqui vira uma frase so e a lista vai junto pra quem quiser detalhe
    erros = []
    for e in exc.errors():
        loc = [str(x) for x in e.get("loc", ())]
        onde = CAMPOS.get(loc[0], "") if loc else ""
        campo = ".".join(loc[1:]) or "corpo"
        erros.append({"campo": campo, "tipo": e.get("type"), "mensagem": e.get("msg")})
        if len(erros) == 1:
            primeiro = f"Dado inválido em {onde}{campo}"
    tipo = erros[0]["tipo"] if erros else ""
    if tipo == "missing":
        detalhe = primeiro.replace("Dado inválido em", "Falta o campo") + "."
    else:
        detalhe = (primeiro + ".") if erros else "Dados inválidos."
    return JSONResponse({"detail": detalhe, "erros": erros}, status_code=422)


@app.get("/api/saude")
def saude():
    return {"ok": True}


@app.get("/api/config")
def configuracao():
    return {"cadastro_com_codigo": bool(config.CODIGO_CADASTRO.strip()),
            "questoes": {"min": cartao.MIN_Q,
                         "max_por_alternativas": {str(k): cartao.maximo_questoes(k)
                                                  for k in range(cartao.MIN_ALT, cartao.MAX_ALT + 1)}},
            "alternativas": {"min": cartao.MIN_ALT, "max": cartao.MAX_ALT},
            "aprovacao": analise.APROVACAO,
            "faixa_duvida": [config.DUVIDA_MIN, config.DUVIDA_MAX]}


@app.api_route("/api/{resto:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_inexistente(resto: str):
    raise HTTPException(404, "Endereço não encontrado.")


def _dentro(pasta, resto):
    try:
        alvo = (pasta / resto).resolve()
        alvo.relative_to(pasta.resolve())
    except (ValueError, OSError):
        return None
    return alvo if alvo.is_file() else None


def pagina(resto: str):
    alvo = _dentro(config.PASTA_WEB, resto) if resto else None
    if alvo is None and resto and not resto.startswith("assets/"):
        # pasta com index.html propria (slides, quiz) abre ela e nao a tela do app
        alvo = _dentro(config.PASTA_WEB, resto.rstrip("/") + "/index.html")
    if alvo is None and resto.startswith("assets/"):
        alvo = _dentro(ASSETS_VELHOS, resto[len("assets/"):])
        if alvo is None:
            # arquivo de tela que nao existe: 404 de verdade, nao a pagina (o navegador nao entende html no lugar de js)
            raise HTTPException(404, "Arquivo não encontrado.")
    if alvo is not None:
        cache = "public, max-age=31536000, immutable" if resto.startswith("assets/") else "no-cache"
        return FileResponse(alvo, headers={"Cache-Control": cache})
    return FileResponse(config.PASTA_WEB / "index.html", headers={"Cache-Control": "no-cache"})


# a pagina react, quando ja foi compilada. sem ela a api sobe do mesmo jeito
if config.PASTA_WEB.is_dir():
    app.get("/{resto:path}", include_in_schema=False)(pagina)
