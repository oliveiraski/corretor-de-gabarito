"""gera as figuras do relatorio da entrega 2 e mede o tempo de cada etapa.
uso: python -m ferramentas.figuras"""
import pathlib
import sys

import cv2
import numpy as np

from app import analise, desenho
from corretor import processar, simulador

SAIDA = pathlib.Path("entregas/fonte/img")
RESPOSTAS = list("ABCDEABCDEABCDEABCDE")
RESPOSTAS[6] = ""
RESPOSTAS[13] = "BD"
GABARITO = "ABCDEABCDEABCDEAAAAA"
QUESTOES = [{"corretas": c, "peso": 1} for c in GABARITO]


def salvar(nome, img, larg=520):
    esc = larg / img.shape[1]
    img = cv2.resize(img, (larg, int(img.shape[0] * esc)), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(SAIDA / nome), img, [cv2.IMWRITE_JPEG_QUALITY, 82])


def main():
    SAIDA.mkdir(parents=True, exist_ok=True)
    import segno
    qr = segno.make("https://a3-corretor.mario.80-190-78-112.sslip.io/a/K7M2QX9P", error="m").matrix
    info = {"titulo": "Prova 1 de Geometria", "aluno": "Maria Eduarda Santos", "numero": 12,
            "turma": "3º ano A", "data": "20/11/2026", "versao": "A"}
    folha = simulador.desenhar_cartao(RESPOSTAS, ident=1234, info=info, qr=qr)
    foto = simulador.fotografar(folha, semente=4)
    res = processar(foto, guardar_etapas=True)
    aval, pontos = analise.avaliar(res.respostas, QUESTOES)
    e = res.etapas

    salvar("1-foto.jpg", cv2.cvtColor(foto, cv2.COLOR_RGB2BGR))
    salvar("2-binaria.jpg", np.where(e["binaria"], 0, 255).astype(np.uint8))

    # componentes candidatas em cinza, as 4 escolhidas em vermelho com a ordem
    vis = cv2.cvtColor(np.clip(e["suave"], 0, 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)
    for c in e["candidatas"]:
        cv2.rectangle(vis, (c.x0 - 3, c.y0 - 3), (c.x1 + 3, c.y1 + 3), (200, 120, 0), 2)
    for i, (x, y) in enumerate(res.cantos):
        cv2.circle(vis, (int(x), int(y)), 16, (0, 0, 230), 3)
        cv2.putText(vis, f"p{i + 1}", (int(x) + 22, int(y) + 34), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 0, 230), 3)
    salvar("3-marcas.jpg", vis)

    salvar("4-leitura.jpg", desenho.anotar(res, aval))
    bc = np.where(e["binaria_cartao"], 0, 255).astype(np.uint8)
    cv2.imwrite(str(SAIDA / "5-codigo.png"), cv2.cvtColor(cv2.resize(bc[44:76, 132:632], None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST), cv2.COLOR_GRAY2BGR))

    # numeros pro relatorio
    sys.stdout.reconfigure(encoding="utf-8")
    print("cartao", res.ident, "n", res.layout.n, "k", res.layout.k, "| acertos", analise.acertos(aval),
          "nota", analise.nota(pontos, 20), "| nitidez", round(res.nitidez))
    print("lidas  ", " ".join(m or "-" for m in res.respostas))
    print("bits   ", "".join(str(int(v >= 0.5)) for v in res.densidades_codigo),
          f"min1={res.densidades_codigo[res.densidades_codigo >= .5].min():.2f} max0={res.densidades_codigo[res.densidades_codigo < .5].max():.2f}")
    d = res.densidades
    marc = d >= 0.45
    print(f"densidade: marcadas {d[marc].min():.2f} a {d[marc].max():.2f} | vazias {d[~marc].min():.2f} a {d[~marc].max():.2f}")
    print("H =", np.array2string(res.h, precision=5, suppress_small=False))
    for nome, tam, px in [("1200x1600", (1200, 1600), 6), ("3000x4000", (3000, 4000), 10)]:
        f = simulador.fotografar(simulador.desenhar_cartao(RESPOSTAS, px_mm=px), semente=4, tam=tam)
        tempos = [processar(f).tempos for _ in range(5)]
        med = {k: 1000 * float(np.median([t[k] for t in tempos])) for k in tempos[0]}
        print(nome, " ".join(f"{k}={v:.0f}ms" for k, v in med.items()), f"total={sum(med.values()):.0f}ms")
    borrada = simulador.fotografar(folha, semente=4, borrao=4.0)
    try:
        rb = processar(borrada)
        print("borrada: nitidez", round(rb.nitidez), "lidas", "".join(m or "-" for m in rb.respostas))
    except Exception as ex:
        print("borrada:", ex)


if __name__ == "__main__":
    main()
