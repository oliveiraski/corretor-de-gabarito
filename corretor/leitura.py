import numpy as np

from . import cartao

TAU = 0.45          # bolinha com mais que isso de tinta conta como marcada
TAU_BIT = 0.5       # celula do codigo


def densidades(b, centros, raio_px=None):
    """fracao de pixels de tinta no miolo de cada bolinha, em [0, 1].
    centros: matriz (..., 2) -> densidades com o formato (...)"""
    if raio_px is None:
        raio_px = 0.7 * cartao.RAIO * cartao.PX_MM      # fica dentro do contorno impresso
    r = int(np.ceil(raio_px))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disco = xx * xx + yy * yy <= raio_px * raio_px
    planos = centros.reshape(-1, 2)
    d = np.zeros(len(planos))
    for i, (x, y) in enumerate(planos):
        cx, cy = int(round(x)), int(round(y))
        janela = b[cy - r:cy + r + 1, cx - r:cx + r + 1]
        d[i] = janela[disco].mean()
    return d.reshape(centros.shape[:-1])


def densidades_codigo(b):
    """tinta no meio de cada celula do codigo (metade da largura e da altura)"""
    meia_x = int(0.25 * cartao.COD_CEL * cartao.PX_MM)
    meia_y = int(0.25 * cartao.COD_ALT * cartao.PX_MM)
    d = np.zeros(cartao.N_BITS)
    for i, (x, y) in enumerate(cartao.codigo_px()):
        cx, cy = int(round(x)), int(round(y))
        d[i] = b[cy - meia_y:cy + meia_y + 1, cx - meia_x:cx + meia_x + 1].mean()
    return d


def ler_codigo(b):
    """(n, k, ident) ou None, e as densidades das celulas"""
    d = densidades_codigo(b)
    bits = [int(v >= TAU_BIT) for v in d]
    return cartao.decodificar(bits), d


def marcas_conferem(b):
    """no cartao retificado cada canto tem que ter o quadrado preto de 8 mm, do tamanho certo e
    cheio ate as pontas. bolinha pintada ou coisa da mesa que entrou no lugar de uma marca cai aqui"""
    lado = cartao.MARCA_LADO * cartao.PX_MM
    r = int(0.62 * lado)
    m = int(0.3 * lado)
    borradas = 0
    for x, y in cartao.marcas_px():
        cx, cy = int(round(x)), int(round(y))
        w = b[cy - r:cy + r + 1, cx - r:cx + r + 1]
        lin = np.flatnonzero(w.sum(axis=1) >= 3)
        col = np.flatnonzero(w.sum(axis=0) >= 3)
        if len(lin) == 0 or len(col) == 0:
            return False
        alt, larg = lin[-1] - lin[0] + 1, col[-1] - col[0] + 1
        # um circulo enche so 78% do retangulo em volta dele
        certa = (0.75 * lado <= alt <= 1.2 * lado and 0.75 * lado <= larg <= 1.2 * lado
                 and w[lin[0]:lin[-1] + 1, col[0]:col[-1] + 1].mean() >= 0.88)
        if certa:
            continue
        # canto com rabisco ou mancha em volta: fica maior que 8 mm mas o miolo segue todo preto.
        # aceita um so, e nunca menor que a marca (bolinha pintada tem 5,6 mm)
        miolo = b[cy - m:cy + m + 1, cx - m:cx + m + 1].mean()
        if miolo >= 0.95 and alt >= 0.75 * lado and larg >= 0.75 * lado:
            borradas += 1
            if borradas <= 1:
                continue
        return False
    return True


def marcadas(d, letras, tau=TAU):
    """d: densidades (n, k). devolve uma string por questao com as letras marcadas
    ('' = em branco, 'BD' = mais de uma)"""
    r = d >= tau
    return ["".join(letras[j] for j in np.flatnonzero(linha)) for linha in r]
