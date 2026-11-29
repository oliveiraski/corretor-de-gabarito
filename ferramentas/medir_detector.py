"""gera as fotos simuladas pra medir o detector da camera (web/src/captura/detectar.ts)

uso: python ferramentas/medir_detector.py <pasta> [quantos] [semente_base]
(quantos = 0 gera so a serie de borrao, pra calibrar a nitidez)
grava em <pasta> cada quadro ja reduzido (rgba cru, lado maior 400) e um casos.json com
os cantos de referencia, achados pelo corretor.pipeline na foto inteira.
depois: node ferramentas/medir_detector.mjs <pasta>
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corretor import cartao, filtros, pipeline, simulador  # noqa: E402

LADO_QUADRO = 400


def reduzir(rgb):
    h, w = rgb.shape[:2]
    e = LADO_QUADRO / max(h, w)
    p = cv2.resize(rgb, (round(w * e), round(h * e)), interpolation=cv2.INTER_AREA)
    return np.dstack([p, np.full(p.shape[:2], 255, np.uint8)])


def respostas(rng, n, k):
    letras = cartao.LETRAS[:k]
    saida = []
    for _ in range(n):
        r = rng.random()
        saida.append("" if r < 0.1 else letras[rng.integers(k)] + (letras[rng.integers(k)] if r > 0.95 else ""))
    return ["".join(sorted(set(s))) for s in saida]


def afastar(rgb, fator, semente):
    """poe a foto menor no meio de uma mesa maior, pra simular o cartao mais longe"""
    rng = np.random.default_rng(semente)
    h, w = rgb.shape[:2]
    p = cv2.resize(rgb, (int(w * fator), int(h * fator)), interpolation=cv2.INTER_AREA)
    mesa = np.clip(rng.normal(0, 6, (h, w, 1)) + [60, 70, 85], 0, 255).astype(np.uint8)
    y0, x0 = (h - p.shape[0]) // 2, (w - p.shape[1]) // 2
    mesa[y0:y0 + p.shape[0], x0:x0 + p.shape[1]] = p
    return mesa


def positivos(quantos=36, base=0):
    formatos = [(10, 5), (20, 5), (40, 4)]
    tamanhos = [(1200, 1600), (1080, 1920), (1920, 1080), (1600, 1200)]
    incl = [0.04, 0.12, 0.2]
    casos = []
    for i in range(quantos):
        n, k = formatos[i % 3]
        rng = np.random.default_rng(100 + i + base)
        folha = simulador.desenhar_cartao(respostas(rng, n, k), n=n, k=k, ident=1000 + i)
        tam = tamanhos[(i // 3) % 4]
        giro = (i // 2) % 4
        borrao = 1.2 if i % 7 == 3 else 0.0
        foto = simulador.fotografar(folha, semente=i + base, tam=tam, giro=giro, inclinacao=incl[i % 3], borrao=borrao)
        # alguns mais longe: 0.6 da mais ou menos o minimo de 45% do quadro que a camera pede
        fator = {5: 0.75, 2: 0.6}.get(i % 6, 1.0)
        if fator < 1:
            foto = afastar(foto, fator, i + base)
        casos.append((f"pos{i:02d}", foto, dict(n=n, k=k, giro=giro, tam=list(tam), inclinacao=incl[i % 3],
                                                borrao=borrao, fator=fator)))
    return casos


def negativos():
    rng = np.random.default_rng(7)
    casos = []
    casos.append(("neg-ruido", rng.integers(0, 256, (1200, 1600, 3), dtype=np.uint8), {}))
    mesa = np.clip(rng.normal(0, 8, (1080, 1920, 1)) + [70, 80, 95], 0, 255).astype(np.uint8)
    casos.append(("neg-mesa", mesa, {}))
    casos.append(("neg-branca", simulador.fotografar(np.full((1782, 1260), 255, np.uint8), semente=1), {}))

    # folha de texto
    texto = np.full((1782, 1260), 255, np.uint8)
    for li in range(40):
        frase = "".join(rng.choice(list("abcdefghij klmnopqrs tuvwxyz ABCDE 0123456789."), 48))
        cv2.putText(texto, frase, (60, 80 + li * 42), cv2.FONT_HERSHEY_SIMPLEX, 1.0, 0, 2, cv2.LINE_AA)
    casos.append(("neg-texto", simulador.fotografar(texto, semente=2), {}))

    # quadrados soltos de tamanhos variados
    quad = np.full((1782, 1260), 255, np.uint8)
    for _ in range(25):
        x, y, s = rng.integers(40, 1150), rng.integers(40, 1700), rng.integers(15, 70)
        cv2.rectangle(quad, (int(x), int(y)), (int(x + s), int(y + s)), 0, -1)
    casos.append(("neg-quadrados", simulador.fotografar(quad, semente=3), {}))

    # cartao com marca tampada (papel em cima)
    px = 6.0
    for qual, nome in [(0, "sup-esq"), (2, "inf-dir"), (3, "inf-esq")]:
        folha = simulador.desenhar_cartao(respostas(rng, 20, 5), n=20, k=5, ident=77)
        cx, cy = cartao.MARCAS[qual]
        cv2.rectangle(folha, (int((cx - 7) * px), int((cy - 7) * px)), (int((cx + 7) * px), int((cy + 7) * px)), 255, -1)
        casos.append((f"neg-tampada-{nome}", simulador.fotografar(folha, semente=10 + qual), {}))

    # duas tampadas
    folha = simulador.desenhar_cartao(respostas(rng, 40, 4), n=40, k=4, ident=78)
    for qual in (1, 2):
        cx, cy = cartao.MARCAS[qual]
        cv2.rectangle(folha, (int((cx - 7) * px), int((cy - 7) * px)), (int((cx + 7) * px), int((cy + 7) * px)), 255, -1)
    casos.append(("neg-duas-tampadas", simulador.fotografar(folha, semente=20), {}))

    # outra folha de texto, letra maior e em negrito
    texto = np.full((1782, 1260), 255, np.uint8)
    for li in range(22):
        frase = "".join(rng.choice(list("OIMHWX#@ oaeu 8"), 20))
        cv2.putText(texto, frase, (50, 90 + li * 76), cv2.FONT_HERSHEY_SIMPLEX, 2.2, 0, 6, cv2.LINE_AA)
    casos.append(("neg-texto-negrito", simulador.fotografar(texto, semente=4), {}))

    # grade de quadrados alinhados, tipo palavra cruzada
    grade = np.full((1782, 1260), 255, np.uint8)
    for yy in range(80, 1700, 90):
        for xx in range(80, 1180, 90):
            if rng.random() < 0.45:
                cv2.rectangle(grade, (xx, yy), (xx + 48, yy + 48), 0, -1)
    casos.append(("neg-grade", simulador.fotografar(grade, semente=5), {}))

    # cartao com a quarta marca tampada e uma bolinha forte perto do canto
    folha = simulador.desenhar_cartao(respostas(rng, 10, 5), n=10, k=5, ident=80)
    cx, cy = cartao.MARCAS[1]
    cv2.rectangle(folha, (int((cx - 7) * px), int((cy - 7) * px)), (int((cx + 7) * px), int((cy + 7) * px)), 255, -1)
    casos.append(("neg-tampada-sup-dir", simulador.fotografar(folha, semente=22, giro=1), {}))

    # cartao sem a barra (outra folha com 4 quadrados nos cantos)
    so_marcas = np.full((1782, 1260), 255, np.uint8)
    for cx, cy in cartao.MARCAS:
        cv2.rectangle(so_marcas, (int((cx - 4) * px), int((cy - 4) * px)), (int((cx + 4) * px), int((cy + 4) * px)), 0, -1)
    casos.append(("neg-so-marcas", simulador.fotografar(so_marcas, semente=23), {}))

    # metade de cima do cartao so, a de baixo fora do quadro
    folha = simulador.desenhar_cartao(respostas(rng, 10, 5), n=10, k=5, ident=79)
    foto = simulador.fotografar(folha, semente=21, tam=(1200, 1600))
    casos.append(("neg-cortado", np.ascontiguousarray(foto[:900]), {}))
    return casos


def borroes():
    """mesmo cartao com borrao crescente, pra escolher a nitidez minima da camera"""
    casos = []
    folha = simulador.desenhar_cartao(["A"] * 20, n=20, k=5, ident=3)
    for tam in [(1080, 1920), (1920, 1080)]:
        for b in [0, 1.5, 3, 4, 5, 8]:
            foto = simulador.fotografar(folha, semente=1, tam=tam, borrao=b)
            casos.append((f"pos-borrao{b}-{tam[0]}", foto, dict(borrao=b)))
    return casos


def main(pasta, quantos=36, base=0):
    pasta = Path(pasta)
    pasta.mkdir(parents=True, exist_ok=True)
    saida = []
    casos = borroes() if quantos == 0 else positivos(quantos, base) + negativos()
    for nome, foto, info in casos:
        ref = None
        if nome.startswith("pos"):
            try:
                r = pipeline.processar(foto)
                _, f = filtros.reduzir(foto, pipeline.LADO_MAX)
                hp, wp = foto.shape[0] // f, foto.shape[1] // f
                ref = [[(x + 0.5) / wp, (y + 0.5) / hp] for x, y in r.cantos]
            except pipeline.ErroCartao as e:
                info["erro_servidor"] = str(e)
        q = reduzir(foto)
        (pasta / f"{nome}.rgba").write_bytes(q.tobytes())
        cv2.imwrite(str(pasta / f"{nome}.jpg"), cv2.cvtColor(foto, cv2.COLOR_RGB2BGR))
        saida.append(dict(nome=nome, w=q.shape[1], h=q.shape[0], ref=ref, positivo=nome.startswith("pos"), **info))
    (pasta / "casos.json").write_text(json.dumps(saida, indent=1))
    print(f"{len(saida)} casos em {pasta}")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3, 4):
        raise SystemExit(__doc__)
    main(sys.argv[1], *[int(v) for v in sys.argv[2:]])
