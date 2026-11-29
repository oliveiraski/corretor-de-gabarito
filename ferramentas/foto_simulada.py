"""gera a foto simulada de um cartao preenchido, pra testar o app sem imprimir nada

uso: python -m ferramentas.foto_simulada <cartao> <n> <k> <marcas> <saida.jpg> [semente]
marcas na ordem impressa, separadas por virgula: A,B,AE,,C  (vazio = branco, duas letras = dupla)
"""
import sys
from pathlib import Path

import cv2

# roda tanto como modulo quanto direto pelo caminho
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corretor import simulador  # noqa: E402


def gerar(numero, n, k, marcas, saida, semente=3):
    if len(marcas) != n:
        raise SystemExit(f"vieram {len(marcas)} marcas pra {n} questoes")
    folha = simulador.desenhar_cartao(marcas, n=n, k=k, ident=numero)
    img = simulador.fotografar(folha, semente=semente)
    # o simulador devolve rgb e o opencv grava bgr
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
    if not ok:
        raise SystemExit("nao deu pra gerar o jpeg")
    Path(saida).write_bytes(buf.tobytes())
    return saida


if __name__ == "__main__":
    if len(sys.argv) not in (6, 7):
        raise SystemExit(__doc__)
    num, n, k, marcas, saida = sys.argv[1:6]
    semente = int(sys.argv[6]) if len(sys.argv) == 7 else 3
    gerar(int(num), int(n), int(k), [m.strip().upper() for m in marcas.split(",")], saida, semente)
    print(saida)
