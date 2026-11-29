from dataclasses import dataclass
from itertools import combinations
from math import atan2, hypot, log

import numpy as np


@dataclass
class Componente:
    rotulo: int
    area: int
    x0: int
    y0: int
    x1: int
    y1: int
    cx: float
    cy: float

    @property
    def largura(self):
        return self.x1 - self.x0 + 1

    @property
    def altura(self):
        return self.y1 - self.y0 + 1

    @property
    def preenchimento(self):
        return self.area / (self.largura * self.altura)


def flood_fill(livre, p0, n, total):
    """pinta a componente 4-conexa de p0 com pilha explicita.
    livre[p] = 1 se o pixel e tinta e ainda nao foi visitado (indice p = linha*n + coluna)"""
    pilha = [p0]
    pintados = []
    while pilha:
        p = pilha.pop()
        if not livre[p]:          # caso base: papel ou ja visitado
            continue
        livre[p] = 0
        pintados.append(p)
        col = p % n
        # quem cai fora da imagem nem entra na pilha
        if p >= n:
            pilha.append(p - n)
        if p + n < total:
            pilha.append(p + n)
        if col > 0:
            pilha.append(p - 1)
        if col < n - 1:
            pilha.append(p + 1)
    return pintados


def rotular(b, area_min=1):
    """divide a imagem binaria em componentes conexas (4-vizinhanca).
    devolve a matriz de rotulos (0 = papel) e a lista de componentes com area >= area_min"""
    m, n = b.shape
    total = m * n
    livre = bytearray(np.ascontiguousarray(b, dtype=np.uint8).tobytes())
    rotulos = np.zeros(total, dtype=np.int32)
    comps = []
    k = 0
    for p0 in np.flatnonzero(b).tolist():
        if not livre[p0]:
            continue
        pintados = flood_fill(livre, p0, n, total)
        k += 1
        idx = np.array(pintados)
        rotulos[idx] = k
        if len(pintados) < area_min:
            continue
        lin, col = idx // n, idx % n
        comps.append(Componente(k, len(pintados), int(col.min()), int(lin.min()),
                                int(col.max()), int(lin.max()),
                                float(col.mean()), float(lin.mean())))
    return rotulos.reshape(m, n), comps


def candidatas_a_marca(comps, forma):
    """quadradas, macicas e de area compativel com a marca de 8 mm"""
    lado = max(forma)
    amin, amax = (0.008 * lado) ** 2, (0.08 * lado) ** 2
    saida = []
    for c in comps:
        if not amin <= c.area <= amax:
            continue
        if not 0.5 <= c.altura / c.largura <= 2.0:
            continue
        if c.preenchimento < 0.45:
            continue
        saida.append(c)
    return saida


def escolher_marcas(cands):
    """4 marcas na ordem sup-esq, sup-dir, inf-dir, inf-esq, ou None"""
    if len(cands) < 4:
        return None
    soma = [c.cx + c.cy for c in cands]
    dif = [c.cx - c.cy for c in cands]
    ids = [int(np.argmin(soma)), int(np.argmax(dif)), int(np.argmax(soma)), int(np.argmin(dif))]
    if len(set(ids)) < 4:
        return None
    marcas = [cands[i] for i in ids]
    areas = [c.area for c in marcas]
    if max(areas) > 4 * min(areas):
        return None
    return marcas


# o retangulo das marcas tem 180 x 267 mm e cada marca 8 mm de lado
PROPORCAO = 267 / 180
MARCA_REL = 8 / 180


def em_volta(grupo):
    """poe 4 candidatas na ordem sup-esq, sup-dir, inf-dir, inf-esq girando em volta do centro delas
    e mede o quanto o quadrilatero foge do desenho do cartao (0 = igual). None se nao serve"""
    mx = sum(c.cx for c in grupo) / 4
    my = sum(c.cy for c in grupo) / 4
    q = sorted(grupo, key=lambda c: atan2(c.cy - my, c.cx - mx))
    lados = []
    for i in range(4):
        a, b, c = q[i], q[(i + 1) % 4], q[(i + 2) % 4]
        # produto vetorial de dois lados seguidos, tem que virar sempre pro mesmo lado
        if (b.cx - a.cx) * (c.cy - b.cy) - (b.cy - a.cy) * (c.cx - b.cx) <= 0:
            return None
        lados.append(hypot(b.cx - a.cx, b.cy - a.cy))
    # lados opostos parecidos, a perspectiva de uma foto normal nao passa disso
    if max(lados[0], lados[2]) > 2 * min(lados[0], lados[2]):
        return None
    if max(lados[1], lados[3]) > 2 * min(lados[1], lados[3]):
        return None
    curto, longo = sorted([(lados[0] + lados[2]) / 2, (lados[1] + lados[3]) / 2])
    prop = longo / curto / PROPORCAO
    areas = [c.area for c in grupo]
    tam = (sum(areas) / 4) ** 0.5 / curto / MARCA_REL
    if not (0.75 < prop < 1.45 and 0.6 < tam < 1.6):
        return None
    # as 4 marcas sao iguais, entao area diferente tambem conta contra
    return abs(log(prop)) + abs(log(tam)) + log(max(areas) / min(areas)), q


def quadras(cands, quantas=20):
    """grupos de 4 candidatas pra testar: primeiro o dos extremos, depois as combinacoes das maiores
    que tem a proporcao do cartao, da mais parecida pra menos. o segundo caso e pra foto com coisa
    escura na mesa (ou outro cartao do lado), que os extremos pegam por engano"""
    primeira = escolher_marcas(cands)
    if primeira is not None:
        yield primeira
    ja_foi = {c.rotulo for c in primeira} if primeira else None
    # primeiro as macicas e quadradas (marca impressa enche ~0.9), depois o resto. sem isso tecla de
    # teclado ou coisa grande na mesa ocupa as 20 vagas e a marca do cartao nem entra
    def boa(c):
        return c.preenchimento >= 0.8 and 0.75 <= c.altura / c.largura <= 1.33
    escolhidas = sorted(cands, key=lambda c: (not boa(c), -c.area))[:quantas]
    maiores = sorted(escolhidas, key=lambda c: -c.area)
    achadas = []
    for grupo in combinations(maiores, 4):          # ja vem da maior pra menor
        if grupo[0].area > 4 * grupo[3].area or {c.rotulo for c in grupo} == ja_foi:
            continue
        r = em_volta(grupo)
        if r is not None:
            achadas.append(r)
    achadas.sort(key=lambda r: r[0])
    for _, q in achadas:
        yield q
