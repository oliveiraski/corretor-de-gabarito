"""gera cartoes preenchidos e 'fotos' deles, pra testar sem precisar imprimir.
aqui pode usar o opencv a vontade, nao faz parte do nucleo"""
import unicodedata

import cv2
import numpy as np

from . import cartao


def _ascii(texto):
    return unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode()


def desenhar_cartao(respostas=None, n=None, k=5, ident=1, px_mm=6.0, tinta=25, raio_rel=0.95,
                    info=None, qr=None):
    """a4 em tons de cinza, desenhado com as mesmas primitivas do svg.
    respostas: lista com 'A', '', 'BD'... por questao (na ordem impressa)"""
    if n is None:
        n = len(respostas) if respostas else 20
    lay = cartao.Layout(n, k)
    s = px_mm
    img = np.full((int(cartao.ALT_MM * s), int(cartao.LARG_MM * s)), 255, np.uint8)

    def pt(x, y):
        return int(round(x * s)), int(round(y * s))

    fonte = cv2.FONT_HERSHEY_SIMPLEX
    for el in cartao.elementos(lay, ident, info, qr):
        if el[0] == "q":
            _, x, y, w, h = el
            cv2.rectangle(img, pt(x, y), (int(round((x + w) * s)) - 1, int(round((y + h) * s)) - 1), 0, -1)
        elif el[0] == "c":
            cv2.circle(img, pt(el[1], el[2]), int(round(el[3] * s)), 0, max(1, int(round(0.3 * s))), cv2.LINE_AA)
        elif el[0] == "l":
            cv2.line(img, pt(el[1], el[2]), pt(el[3], el[4]), 0, 1)
        else:
            _, x, y, tam, texto, anc, negr, cinza = el
            texto = _ascii(texto)
            esc = tam * s / 22
            (w, _), _ = cv2.getTextSize(texto, fonte, esc, 1)
            x0 = x * s - (w if anc == "end" else w / 2 if anc == "middle" else 0)
            cv2.putText(img, texto, (int(x0), int(y * s)), fonte, esc, 70 if cinza else 0, 2 if negr else 1, cv2.LINE_AA)
    if respostas:
        for q, marc in enumerate(respostas):
            for letra in marc:
                x, y = lay.bolinha_mm(q, lay.letras.index(letra))
                cv2.circle(img, pt(x, y), int(round(cartao.RAIO * s * raio_rel)), tinta, -1, cv2.LINE_AA)
    return img


def fotografar(folha, semente=0, tam=(1200, 1600), giro=0, inclinacao=0.12, ruido=4.0,
               sombra=0.35, borrao=0.0, fundo=(70, 80, 95)):
    """simula a foto: perspectiva aleatoria, fundo, sombra em degrade, ruido e (se quiser) borrao.
    tam = (largura, altura). devolve rgb uint8"""
    rng = np.random.default_rng(semente)
    larg, alt = tam
    h0, w0 = folha.shape
    # cantos da folha na foto: retangulo centrado + perturbacao
    esc = 0.86 * min(larg / w0, alt / h0)
    cw, ch = w0 * esc / 2, h0 * esc / 2
    base = np.array([[-cw, -ch], [cw, -ch], [cw, ch], [-cw, ch]])
    base += rng.uniform(-1, 1, (4, 2)) * inclinacao * min(cw, ch)
    ang = rng.uniform(-0.12, 0.12)
    rot = np.array([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
    dst = (base @ rot.T + [larg / 2, alt / 2]).astype(np.float32)
    src = np.array([[0, 0], [w0, 0], [w0, h0], [0, h0]], np.float32)
    hm = cv2.getPerspectiveTransform(src, dst)
    papel = cv2.warpPerspective(folha, hm, (larg, alt), flags=cv2.INTER_AREA, borderValue=0)
    mascara = cv2.warpPerspective(np.full(folha.shape, 255, np.uint8), hm, (larg, alt)) > 127

    foto = np.empty((alt, larg, 3), np.float64)
    foto[:] = fundo
    foto += rng.normal(0, 6, (alt, larg, 1))            # textura da mesa
    tom = np.array([0.97, 0.96, 0.92])                  # papel levemente amarelado
    foto[mascara] = papel[mascara][:, None] * tom

    # sombra: degrade linear numa direcao qualquer
    yy, xx = np.mgrid[0:alt, 0:larg]
    d = rng.uniform(0, 2 * np.pi)
    grad = (np.cos(d) * (xx / larg - 0.5) + np.sin(d) * (yy / alt - 0.5)) + 0.5
    foto *= (1 - sombra * np.clip(grad, 0, 1))[:, :, None]

    if borrao > 0:
        foto = cv2.GaussianBlur(foto, (0, 0), borrao)
    foto += rng.normal(0, ruido, foto.shape)
    foto = np.clip(foto, 0, 255).astype(np.uint8)
    for _ in range(giro % 4):
        foto = np.rot90(foto, -1)
    return np.ascontiguousarray(foto)
