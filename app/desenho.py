"""desenha o resultado em cima do cartao reto, pra pessoa conferir. so visual, pode usar opencv"""
import cv2
import numpy as np

from corretor import cartao

# bgr
CORES = {"certa": (0, 150, 0), "errada": (0, 0, 220), "dupla": (0, 140, 255), "lida": (200, 110, 0),
         "anulada": (140, 140, 140), "branco": (140, 140, 140), "duvidosa": (0, 210, 240)}


def anotar_cartao(retificado, lay, respostas, questoes=None, duvidosas=()):
    """retificado: cartao reto em cinza. respostas e questoes na ordem impressa
    (questoes = saida do analise.avaliar com o gabarito impresso). sem questoes so mostra o que foi lido.
    duvidosas: [(posicao a partir de 0, letra impressa)] ganham um anel amarelo por fora"""
    img = cv2.cvtColor(np.clip(retificado, 0, 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
    centros = lay.bolinhas_px()
    r = int(cartao.RAIO * cartao.PX_MM) + 3
    for i, marc in enumerate(respostas):
        q = questoes[i] if questoes else {"estado": "dupla" if len(marc) > 1 else "lida", "corretas": ""}
        for letra in marc:
            if letra in lay.letras:
                x, y = centros[i, lay.letras.index(letra)]
                cv2.circle(img, (int(x), int(y)), r, CORES.get(q["estado"], CORES["lida"]), 3)
        # anel fino mostra qual era a certa
        if q["estado"] not in ("certa", "anulada"):
            for letra in q["corretas"]:
                if letra in lay.letras:
                    x, y = centros[i, lay.letras.index(letra)]
                    cv2.circle(img, (int(x), int(y)), r, CORES["certa"], 1)
    for i, letra in duvidosas:
        if i < lay.n and letra in lay.letras:
            x, y = centros[i, lay.letras.index(letra)]
            cv2.circle(img, (int(x), int(y)), r + 6, CORES["duvidosa"], 3)
    return img


def anotar(res, questoes=None):
    return anotar_cartao(res.retificado, res.layout, res.respostas, questoes)
