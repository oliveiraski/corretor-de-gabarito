"""faz um video .y4m a partir de uma foto, pra usar de camera falsa no chrome

uso: python ferramentas/video_camera.py <foto.jpg> <saida.y4m> [largura altura vazios cheios]
padrao 720 960, 15 quadros so de mesa e 45 com a foto, a 10 quadros por segundo.
o chrome repete o arquivo em loop (--use-file-for-fake-video-capture=<saida.y4m>)
"""
import sys

import cv2
import numpy as np


def i420(rgb):
    yuv = cv2.cvtColor(rgb, cv2.COLOR_RGB2YUV_I420)
    return yuv.tobytes()


def main(foto, saida, largura=720, altura=960, vazios=15, cheios=45):
    # y4m 4:2:0 precisa de lado par
    largura -= largura % 2
    altura -= altura % 2
    bgr = cv2.imread(foto)
    if bgr is None:
        raise SystemExit(f"nao abri {foto}")
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    # encaixa a foto no quadro sem distorcer, sobra vira mesa
    h, w = rgb.shape[:2]
    e = min(largura / w, altura / h)
    p = cv2.resize(rgb, (round(w * e), round(h * e)), interpolation=cv2.INTER_AREA)
    rng = np.random.default_rng(1)
    mesa = np.clip(rng.normal(0, 6, (altura, largura, 1)) + [60, 70, 85], 0, 255).astype(np.uint8)
    cheio = mesa.copy()
    y0, x0 = (altura - p.shape[0]) // 2, (largura - p.shape[1]) // 2
    cheio[y0:y0 + p.shape[0], x0:x0 + p.shape[1]] = p
    qv, qc = i420(mesa), i420(cheio)
    with open(saida, "wb") as f:
        f.write(f"YUV4MPEG2 W{largura} H{altura} F10:1 Ip A1:1 C420jpeg\n".encode())
        for q in [qv] * vazios + [qc] * cheios:
            f.write(b"FRAME\n")
            f.write(q)
    print(f"{vazios + cheios} quadros {largura}x{altura} em {saida}")


if __name__ == "__main__":
    if len(sys.argv) not in (3, 7):
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2], *[int(v) for v in sys.argv[3:]])
