"""layout do cartao-resposta. medidas em mm na folha a4, origem no canto de cima a esquerda.
a parte fixa (marcas, barra, codigo) e igual em todo cartao. a grade de bolinhas depende
de quantas questoes e alternativas a prova tem, e isso vem escrito no proprio codigo"""
import math
from dataclasses import dataclass, field

import numpy as np

LARG_MM, ALT_MM = 210.0, 297.0

MARCA_LADO = 8.0
# centros das 4 marcas: sup-esq, sup-dir, inf-dir, inf-esq
MARCAS = [(15.0, 15.0), (195.0, 15.0), (195.0, 282.0), (15.0, 282.0)]

# barra que diz qual lado e o de cima
BARRA_CENTRO = (105.0, 15.0)
BARRA_LARG, BARRA_ALT = 30.0, 5.0

LETRAS = "ABCDEFGHIJ"
MIN_Q, MAX_Q = 1, 100
MIN_ALT, MAX_ALT = 2, 10

# codigo proprio: uma linha de 40 celulas (preta = 1) logo abaixo da barra
#   7 bits questoes | 4 bits alternativas | 21 bits numero do cartao | 8 bits crc
BITS_Q, BITS_ALT, BITS_ID, BITS_CRC = 7, 4, 21, 8
N_BITS = BITS_Q + BITS_ALT + BITS_ID + BITS_CRC
MAX_ID = 2 ** BITS_ID - 1
COD_X0, COD_Y = 45.0, 24.0          # canto esquerdo da 1a celula e centro vertical da linha
COD_CEL, COD_ALT = 3.0, 4.0
POLI_CRC = 0x07                     # x^8 + x^2 + x + 1

# area das bolinhas
AREA_X0, AREA_X1 = 20.0, 190.0
AREA_Y0, AREA_Y1 = 64.0, 270.0      # y0 = linha das letras, y1 = ultimo centro possivel
RAIO = 2.8
PASSO_X = 7.5
PASSO_Y_MIN, PASSO_Y_MAX = 8.5, 12.0
ROTULO = 8.0                        # espaco do numero da questao a esquerda do A
VAO_MIN, VAO_MAX = 7.0, 20.0        # entre colunas de questoes

# cartao retificado: 4 px por mm, com 6 mm de folga em volta dos centros das marcas
PX_MM = 4.0
FOLGA = 6.0
LARG_PX = int((MARCAS[1][0] - MARCAS[0][0] + 2 * FOLGA) * PX_MM)
ALT_PX = int((MARCAS[2][1] - MARCAS[0][1] + 2 * FOLGA) * PX_MM)


def mm_para_px(x, y):
    return (x - MARCAS[0][0] + FOLGA) * PX_MM, (y - MARCAS[0][1] + FOLGA) * PX_MM


def marcas_px():
    return [mm_para_px(x, y) for x, y in MARCAS]


# ---------- codigo

def crc8(bits):
    """resto da divisao do polinomio dos bits por x^8+x^2+x+1, aritmetica mod 2 (msb primeiro)"""
    r = 0
    for b in bits:
        topo = (r >> 7) & 1
        r = (r << 1) & 0xFF
        if topo ^ b:
            r ^= POLI_CRC
    return r


def _bits(valor, n):
    return [(valor >> (n - 1 - i)) & 1 for i in range(n)]


def _valor(bits):
    v = 0
    for b in bits:
        v = 2 * v + int(b)
    return v


def codificar(n, k, ident):
    """(questoes, alternativas, numero do cartao) -> lista de 40 bits"""
    if not (MIN_Q <= n <= MAX_Q and MIN_ALT <= k <= MAX_ALT and 0 <= ident <= MAX_ID):
        raise ValueError("fora da faixa do codigo")
    dados = _bits(n, BITS_Q) + _bits(k, BITS_ALT) + _bits(ident, BITS_ID)
    return dados + _bits(crc8(dados), BITS_CRC)


def decodificar(bits):
    """lista de 40 bits -> (n, k, ident), ou None se o crc nao bate ou os valores nao fazem sentido"""
    if len(bits) != N_BITS or crc8(bits) != 0:
        return None
    n = _valor(bits[:BITS_Q])
    k = _valor(bits[BITS_Q:BITS_Q + BITS_ALT])
    ident = _valor(bits[BITS_Q + BITS_ALT:BITS_Q + BITS_ALT + BITS_ID])
    if not (MIN_Q <= n <= MAX_Q and MIN_ALT <= k <= MAX_ALT):
        return None
    return n, k, ident


def celula_mm(i):
    """retangulo (x, y, larg, alt) da celula i do codigo"""
    return COD_X0 + i * COD_CEL, COD_Y - COD_ALT / 2, COD_CEL, COD_ALT


def codigo_px():
    """centros das 40 celulas no cartao retificado, matriz (40, 2)"""
    return np.array([mm_para_px(COD_X0 + (i + 0.5) * COD_CEL, COD_Y) for i in range(N_BITS)])


# ---------- grade de bolinhas

def _largura_coluna(k):
    return ROTULO + (k - 1) * PASSO_X + 2 * RAIO


def _linhas_max():
    return int((AREA_Y1 - (AREA_Y0 + 7.0)) // PASSO_Y_MIN) + 1


def _colunas_max(k):
    w = AREA_X1 - AREA_X0
    return int((w + VAO_MIN) // (_largura_coluna(k) + VAO_MIN))


def maximo_questoes(k):
    """quantas questoes com k alternativas cabem numa folha"""
    return min(MAX_Q, _colunas_max(k) * _linhas_max())


@dataclass(frozen=True)
class Layout:
    n: int                  # questoes
    k: int                  # alternativas por questao
    colunas: int = field(init=False)
    linhas: int = field(init=False)
    passo_y: float = field(init=False)
    x_colunas: tuple = field(init=False)

    def __post_init__(self):
        if not MIN_ALT <= self.k <= MAX_ALT:
            raise ValueError(f"use de {MIN_ALT} a {MAX_ALT} alternativas")
        cap = maximo_questoes(self.k)
        if not MIN_Q <= self.n <= cap:
            raise ValueError(f"com {self.k} alternativas cabem de 1 a {cap} questões")
        lmax = _linhas_max()
        # prova curta tambem vai em 2 colunas, pra nao ficar uma fila comprida
        cols = max(math.ceil(self.n / lmax), min(_colunas_max(self.k), math.ceil(self.n / 15)))
        linhas = math.ceil(self.n / cols)
        ya = AREA_Y0 + 7.0
        passo_y = min(PASSO_Y_MAX, (AREA_Y1 - ya) / (linhas - 1)) if linhas > 1 else 0.0
        larg = _largura_coluna(self.k)
        w = AREA_X1 - AREA_X0
        vao = min(VAO_MAX, (w - cols * larg) / (cols - 1)) if cols > 1 else 0.0
        x0 = AREA_X0 + (w - cols * larg - (cols - 1) * vao) / 2
        object.__setattr__(self, "colunas", cols)
        object.__setattr__(self, "linhas", linhas)
        object.__setattr__(self, "passo_y", passo_y)
        object.__setattr__(self, "x_colunas", tuple(x0 + c * (larg + vao) for c in range(cols)))

    @property
    def letras(self):
        return LETRAS[:self.k]

    def bolinha_mm(self, q, j):
        """centro da alternativa j da questao q (as duas a partir de 0)"""
        c, l = divmod(q, self.linhas)
        return self.x_colunas[c] + ROTULO + RAIO + j * PASSO_X, AREA_Y0 + 7.0 + l * self.passo_y

    def bolinhas_px(self):
        """matriz (n, k, 2) com os centros no cartao retificado"""
        c = np.zeros((self.n, self.k, 2))
        for q in range(self.n):
            for j in range(self.k):
                c[q, j] = mm_para_px(*self.bolinha_mm(q, j))
        return c


# ---------- desenho

def elementos(lay, ident, info=None, qr=None):
    """o cartao como lista de primitivas em mm, usada pelo svg e pelo simulador.
    ("q", x, y, w, h) quadrado preto | ("c", cx, cy, r) bolinha | ("l", x1, y1, x2, y2) linha
    ("t", x, y, tam, texto, ancora, negrito, cinza)
    info: titulo, aluno, numero, turma, data, versao (tudo opcional). qr: matriz de 0/1 ou None"""
    info = info or {}
    e = []
    m = MARCA_LADO / 2
    for x, y in MARCAS:
        e.append(("q", x - m, y - m, MARCA_LADO, MARCA_LADO))
    bx, by = BARRA_CENTRO
    e.append(("q", bx - BARRA_LARG / 2, by - BARRA_ALT / 2, BARRA_LARG, BARRA_ALT))
    # celulas pretas vizinhas viram um retangulo so
    bits = codificar(lay.n, lay.k, ident)
    i = 0
    while i < N_BITS:
        if bits[i]:
            j = i
            while j < N_BITS and bits[j]:
                j += 1
            x, y, _, h = celula_mm(i)
            e.append(("q", x, y, (j - i) * COD_CEL, h))
            i = j
        else:
            i += 1
    e.append(("t", COD_X0 + N_BITS * COD_CEL + 3, COD_Y + 1.2, 2.8, f"#{ident}", "start", False, True))

    def corta(s, n):
        s = str(s)
        return s if len(s) <= n else s[:n - 1] + "…"

    larg_txt = 64 if qr is not None else 80
    e.append(("t", 22, 36, 5.2, corta(info.get("titulo") or "Cartão-resposta", larg_txt - 18), "start", True, False))
    if info.get("aluno"):
        quem = corta(info["aluno"], larg_txt - 10)
        if info.get("numero") is not None:
            quem += f"  (nº {info['numero']})"
        e.append(("t", 22, 43.5, 4.2, "Aluno: " + quem, "start", False, False))
    else:
        e.append(("t", 22, 43.5, 4.2, "Nome:", "start", False, False))
        e.append(("l", 35, 43.8, 160 if qr is not None else 188, 43.8))
    linha3 = []
    if info.get("turma"):
        linha3.append("Turma: " + corta(info["turma"], 30))
    if info.get("data"):
        linha3.append("Data: " + str(info["data"]))
    if info.get("versao"):
        linha3.append("Versão " + str(info["versao"]))
    if linha3:
        e.append(("t", 22, 50, 3.8, "   ·   ".join(linha3), "start", False, False))
    e.append(("t", 22, 57, 3.2, "Preencha a bolinha inteira com caneta preta ou azul. Uma alternativa por questão.",
              "start", False, True))
    if qr is not None:
        lado = 20.0
        mod = lado / len(qr)
        x0, y0 = 168.0, 29.0
        for r, linha in enumerate(qr):
            c = 0
            while c < len(linha):
                if linha[c]:
                    c2 = c
                    while c2 < len(linha) and linha[c2]:
                        c2 += 1
                    e.append(("q", x0 + c * mod, y0 + r * mod, (c2 - c) * mod, mod))
                    c = c2
                else:
                    c += 1
        e.append(("t", x0 + lado / 2, y0 + lado + 3.2, 2.6, "veja sua nota", "middle", False, True))

    for c, xc in enumerate(lay.x_colunas):
        for j, letra in enumerate(lay.letras):
            x = xc + ROTULO + RAIO + j * PASSO_X
            e.append(("t", x, AREA_Y0 + 1.3, 3.4, letra, "middle", True, True))
    for q in range(lay.n):
        x, y = lay.bolinha_mm(q, 0)
        e.append(("t", x - RAIO - 1.6, y + 1.3, 3.6, f"{q + 1:02d}", "end", False, False))
        for j in range(lay.k):
            e.append(("c", *lay.bolinha_mm(q, j), RAIO))
    e.append(("t", 105, 283, 2.8, "Não escreva perto dos quadrados pretos nem do código. Não dobre a folha.",
              "middle", False, True))
    return e


def _esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def svg(lay, ident, info=None, qr=None):
    """cartao em svg, 1 unidade = 1 mm"""
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{LARG_MM:g}mm" height="{ALT_MM:g}mm" '
         f'viewBox="0 0 {LARG_MM:g} {ALT_MM:g}" font-family="Arial, Helvetica, sans-serif">',
         '<rect width="100%" height="100%" fill="#fff"/>']
    for el in elementos(lay, ident, info, qr):
        t = el[0]
        if t == "q":
            p.append(f'<rect x="{el[1]:.3f}" y="{el[2]:.3f}" width="{el[3]:.3f}" height="{el[4]:.3f}" fill="#000"/>')
        elif t == "c":
            p.append(f'<circle cx="{el[1]:.2f}" cy="{el[2]:.2f}" r="{el[3]:g}" fill="none" stroke="#000" stroke-width="0.3"/>')
        elif t == "l":
            p.append(f'<line x1="{el[1]:g}" y1="{el[2]:g}" x2="{el[3]:g}" y2="{el[4]:g}" stroke="#000" stroke-width="0.25"/>')
        else:
            _, x, y, tam, texto, anc, negr, cinza = el
            extra = (' font-weight="bold"' if negr else "") + (' fill="#444"' if cinza else "")
            p.append(f'<text x="{x:.2f}" y="{y:.2f}" font-size="{tam:g}" text-anchor="{anc}"{extra}>{_esc(texto)}</text>')
    p.append("</svg>")
    return "\n".join(p)


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    print(svg(Layout(20, 5), 1))
