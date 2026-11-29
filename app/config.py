import os
import pathlib

URL_PUBLICA = os.environ.get("URL_PUBLICA", "http://127.0.0.1:18420").rstrip("/")
PASTA_FOTOS = pathlib.Path(os.environ.get("PASTA_FOTOS", "./dados/fotos"))
# so pra teste: guarda as ultimas fotos que nao leram, em PASTA_FOTOS/recusadas
GUARDAR_RECUSADAS = os.environ.get("GUARDAR_RECUSADAS", "") == "1"
PASTA_WEB = pathlib.Path(os.environ.get("PASTA_WEB", "web/dist"))
COOKIE_SEGURO = os.environ.get("COOKIE_SEGURO", "0") == "1"   # ligar quando estiver atras de https

# se preenchido, quem cria conta precisa informar esse codigo. vazio = cadastro aberto
CODIGO_CADASTRO = os.environ.get("CODIGO_CADASTRO", "")

MAX_BYTES = 15 * 1024 * 1024
MAX_PIXELS = 40_000_000
# bolinha com tinta nessa faixa vira aviso de marcacao fraca. 0.35 depois das fotos reais de 27/11 (vazia borrada chegava a 0.32).
# ate 0.85 pra pegar X e meia bolinha (0.5-0.7); pintada de verdade da 0.93-1.0
DUVIDA_MIN, DUVIDA_MAX = 0.35, 0.85
# e tem de passar das vazias do proprio cartao por essa folga. foto desfocada ou com luz torta
# deixa bolinha vazia com 0.2-0.3 de tinta (contorno borrado), entao o fixo sozinho da alarme falso
DUVIDA_FOLGA = 0.15
PRIMEIRO_CARTAO = 10000     # de 1 a 9999 e do lote de demonstracao
