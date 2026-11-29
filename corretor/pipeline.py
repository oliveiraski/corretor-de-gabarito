import time
from dataclasses import dataclass, field

import numpy as np

from . import cartao, componentes, filtros, geometria, leitura, limiar

LADO_MAX = 1200
NITIDEZ_MIN = 150.0     # provisorio, calibrar com fotos de verdade
TENTATIVAS = 15         # quantas quadras com barra a gente retifica antes de desistir


class ErroCartao(Exception):
    """a foto nao serve, a mensagem diz o que fazer"""
    # com guardar_etapas o processar deixa aqui o que deu pra fazer ate falhar
    etapas = {}
    nitidez = None
    tempos = {}


@dataclass
class Resultado:
    respostas: list              # uma string por questao, na ordem impressa: '', 'B', 'BD'...
    ident: int                   # numero do cartao lido do codigo
    layout: cartao.Layout        # questoes e alternativas, tambem lidas do codigo
    nitidez: float
    tremida: bool
    densidades: np.ndarray       # (n, k)
    densidades_codigo: np.ndarray
    cantos: list                 # centros das marcas na foto reduzida, ja na ordem certa
    h: np.ndarray
    retificado: np.ndarray       # cartao reto em tons de cinza
    tempos: dict = field(default_factory=dict)
    etapas: dict = field(default_factory=dict)


def janela_impar(v):
    k = int(v)
    return k if k % 2 else k + 1


def densidade_barra(b, hi):
    """fracao de tinta onde a barra de orientacao deveria estar, pra uma dada H^-1"""
    cx, cy = cartao.mm_para_px(*cartao.BARRA_CENTRO)
    dx = 0.4 * cartao.BARRA_LARG * cartao.PX_MM
    dy = 0.3 * cartao.BARRA_ALT * cartao.PX_MM
    u, v = np.meshgrid(np.linspace(cx - dx, cx + dx, 25), np.linspace(cy - dy, cy + dy, 5))
    x, y = geometria.aplicar(hi, u, v)
    j = np.rint(x).astype(int)
    i = np.rint(y).astype(int)
    dentro = (i >= 0) & (i < b.shape[0]) & (j >= 0) & (j < b.shape[1])
    if not dentro.all():
        return 0.0
    return float(b[i, j].mean())


def orientar(b, marcas):
    """a foto pode estar de lado ou de cabeca pra baixo: testa os 4 giros e fica com o que acha a barra.
    devolve (densidade da barra, H, marcas na ordem do giro) ou None"""
    pts = [(c.cx, c.cy) for c in marcas]
    destino = cartao.marcas_px()
    melhor = None
    for giro in range(4):
        origem = pts[giro:] + pts[:giro]
        try:
            h = geometria.homografia(origem, destino)
            dens = densidade_barra(b, geometria.inversa3(h))
        except ValueError:
            continue
        if melhor is None or dens > melhor[0]:
            melhor = (dens, h, origem)
    return melhor


def copia_de_leitura(rgb, g, fator):
    """de onde a retificacao tira os pixels. as marcas sao achadas na foto pequena, que e rapida,
    mas pra ler bolinha e codigo com o cartao longe ela e pouca: aqui vai uma copia com ate o dobro
    do lado. devolve a imagem e a matriz que leva um ponto dela pra foto pequena"""
    maior, f2 = filtros.reduzir(rgb, 2 * LADO_MAX)
    if f2 == fator:
        return g, np.eye(3)
    r = f2 / fator
    d = (f2 - fator) / (2 * fator)      # o centro de um bloco nao cai no centro do outro
    return filtros.gauss(filtros.cinza(maior), 5), np.array([[r, 0, d], [0, r, d], [0, 0, 1.0]])


def processar(rgb, guardar_etapas=False):
    """foto (M x N x 3, rgb) -> Resultado. levanta ErroCartao se nao der pra ler"""
    t = {}
    t0 = time.perf_counter()

    pequena, fator = filtros.reduzir(rgb, LADO_MAX)
    f = filtros.cinza(pequena)
    t["cinza"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    nit = filtros.nitidez(f)
    g = filtros.gauss(f, 5)
    t["filtros"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    b = limiar.binarizar_adaptativo(g, janela_impar(max(g.shape) / 8), 12.0)
    t["limiar"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    amin = int((0.008 * max(g.shape)) ** 2)
    rotulos, comps = componentes.rotular(b, amin)
    cands = componentes.candidatas_a_marca(comps, g.shape)
    t["componentes"] = time.perf_counter() - t0

    # quase sempre a primeira quadra ja serve. as outras sao pra quando alguma coisa na mesa
    # se passa por marca: vale a quadra que tem a barra, as 4 marcas no lugar e codigo com crc certo
    t.update(homografia=0.0, retificar=0.0, leitura=0.0)
    janela = janela_impar(8 * cartao.RAIO * cartao.PX_MM)
    codigo = None
    leit = None
    testadas = com_barra = com_marcas = 0
    for marcas in componentes.quadras(cands):
        testadas += 1
        t0 = time.perf_counter()
        melhor = orientar(b, marcas)
        t["homografia"] += time.perf_counter() - t0
        if melhor is None or melhor[0] < 0.6:
            continue
        com_barra += 1
        _, h, origem = melhor

        t0 = time.perf_counter()
        if leit is None:
            leit = copia_de_leitura(rgb, g, fator)
        ret = geometria.retificar(leit[0], h @ leit[1], cartao.LARG_PX, cartao.ALT_PX)
        t["retificar"] += time.perf_counter() - t0

        t0 = time.perf_counter()
        bc = limiar.binarizar_adaptativo(ret, janela, 12.0)
        if leitura.marcas_conferem(bc):
            com_marcas += 1
            codigo, d_cod = leitura.ler_codigo(bc)
        t["leitura"] += time.perf_counter() - t0
        if codigo is not None or com_barra == TENTATIVAS:
            break

    def falhou(msg):
        e = ErroCartao(msg)
        if guardar_etapas:
            e.etapas = {"cinza": f, "suave": g, "binaria": b, "rotulos": rotulos, "candidatas": cands}
            e.nitidez, e.tempos = nit, t
        return e

    if testadas == 0:
        raise falhou("Não achei as 4 marcas dos cantos. Enquadre o cartão inteiro e tire outra foto.")
    if com_marcas == 0:
        raise falhou("Achei 4 marcas, mas não parece ser o cartão. Tire outra foto, sem cortar a folha.")
    if codigo is None:
        raise falhou("Não consegui ler o código do cartão (a faixa de quadradinhos no alto). "
                     "Tire outra foto com a folha bem iluminada e sem dobra.")

    t0 = time.perf_counter()
    n, k, ident = codigo
    lay = cartao.Layout(n, k)
    d = leitura.densidades(bc, lay.bolinhas_px())
    respostas = leitura.marcadas(d, lay.letras)
    t["leitura"] += time.perf_counter() - t0

    res = Resultado(respostas=respostas, ident=ident, layout=lay, nitidez=nit, tremida=nit < NITIDEZ_MIN,
                    densidades=d, densidades_codigo=d_cod, cantos=origem, h=h, retificado=ret, tempos=t)
    if guardar_etapas:
        res.etapas = {"cinza": f, "suave": g, "binaria": b, "rotulos": rotulos,
                      "candidatas": cands, "binaria_cartao": bc}
    return res
