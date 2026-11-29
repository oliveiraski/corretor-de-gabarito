import numpy as np

# itu-r bt.601, soma 1
PESOS_CINZA = np.array([0.299, 0.587, 0.114])


def cinza(rgb):
    """imagem M x N x 3 (rgb) -> matriz M x N de intensidades"""
    return rgb.astype(np.float64) @ PESOS_CINZA


def reduzir(img, lado_max=1200):
    """reduz por media de blocos f x f (f inteiro) ate o maior lado caber em lado_max"""
    f = int(np.ceil(max(img.shape[:2]) / lado_max))
    if f <= 1:
        return img.astype(np.float64), 1
    m, n = img.shape[0] // f, img.shape[1] // f
    corte = img[:m * f, :n * f].astype(np.float64)
    return corte.reshape(m, f, n, f, *img.shape[2:]).mean(axis=(1, 3)), f


def nucleo_gauss(k=5):
    """linha k do triangulo de pascal normalizada, ex k=3 -> [1 2 1]/4"""
    linha = [1.0]
    for _ in range(k - 1):
        linha = [a + b for a, b in zip([0.0] + linha, linha + [0.0])]
    v = np.array(linha)
    return v / v.sum()


def filtrar_linhas(f, v):
    """h(x,y) = soma_t v(t) f(x, y+t), borda espelhada"""
    r = len(v) // 2
    n = f.shape[1]
    p = np.pad(f, ((0, 0), (r, r)), mode="reflect")
    h = np.zeros(f.shape, dtype=np.float64)
    for i, peso in enumerate(v):
        if peso != 0:
            h += peso * p[:, i:i + n]
    return h


def filtrar_colunas(f, u):
    return filtrar_linhas(f.T, u).T


def conv_separavel(f, u, v):
    """mascara w = u v^T: filtra as linhas com v e depois as colunas com u"""
    return filtrar_colunas(filtrar_linhas(f, v), u)


def conv2d(f, w):
    """forma direta, k^2 somas por pixel. so pra conferir a separavel"""
    a, b = w.shape[0] // 2, w.shape[1] // 2
    m, n = f.shape
    p = np.pad(f, ((a, a), (b, b)), mode="reflect")
    g = np.zeros(f.shape, dtype=np.float64)
    for s in range(w.shape[0]):
        for t in range(w.shape[1]):
            g += w[s, t] * p[s:s + m, t:t + n]
    return g


def gauss(f, k=5):
    v = nucleo_gauss(k)
    return conv_separavel(f, v, v)


def sobel(f):
    """gx = derivada ao longo das colunas, gy = ao longo das linhas"""
    d = np.array([-1.0, 0.0, 1.0])
    s = np.array([1.0, 2.0, 1.0])
    return conv_separavel(f, s, d), conv_separavel(f, d, s)


def nitidez(f):
    """media de |grad f|^2. foto tremida da valor baixo"""
    gx, gy = sobel(f)
    return float(np.mean(gx * gx + gy * gy))
