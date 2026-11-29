import numpy as np


def resolver(a, b):
    """resolve a x = b por eliminacao de gauss com pivoteamento parcial"""
    a = np.array(a, dtype=np.float64)
    b = np.array(b, dtype=np.float64)
    n = len(b)
    for j in range(n):
        piv = j + int(np.argmax(np.abs(a[j:, j])))
        if abs(a[piv, j]) < 1e-12:
            raise ValueError("sistema singular")
        if piv != j:
            a[[j, piv]] = a[[piv, j]]
            b[[j, piv]] = b[[piv, j]]
        for i in range(j + 1, n):
            f = a[i, j] / a[j, j]
            a[i, j:] -= f * a[j, j:]
            b[i] -= f * b[j]
    x = np.zeros(n)
    for i in range(n - 1, -1, -1):
        x[i] = (b[i] - a[i, i + 1:] @ x[i + 1:]) / a[i, i]
    return x


def homografia(origem, destino):
    """H 3x3 (h33 = 1) com H (x,y,1) ~ (u,v,1) para os 4 pares de pontos"""
    a = np.zeros((8, 8))
    b = np.zeros(8)
    for i, ((x, y), (u, v)) in enumerate(zip(origem, destino)):
        a[2 * i] = [x, y, 1, 0, 0, 0, -u * x, -u * y]
        a[2 * i + 1] = [0, 0, 0, x, y, 1, -v * x, -v * y]
        b[2 * i], b[2 * i + 1] = u, v
    h = resolver(a, b)
    return np.append(h, 1.0).reshape(3, 3)


def det3(h):
    return (h[0, 0] * (h[1, 1] * h[2, 2] - h[1, 2] * h[2, 1])
            - h[0, 1] * (h[1, 0] * h[2, 2] - h[1, 2] * h[2, 0])
            + h[0, 2] * (h[1, 0] * h[2, 1] - h[1, 1] * h[2, 0]))


def inversa3(h):
    """inversa pela adjunta (matriz dos cofatores transposta) / det"""
    d = det3(h)
    if abs(d) < 1e-12:
        raise ValueError("matriz singular")
    adj = np.empty((3, 3))
    for i in range(3):
        for j in range(3):
            l = [k for k in range(3) if k != j]
            c = [k for k in range(3) if k != i]
            menor = h[l[0], c[0]] * h[l[1], c[1]] - h[l[0], c[1]] * h[l[1], c[0]]
            adj[i, j] = (-1) ** (i + j) * menor
    return adj / d


def aplicar(h, x, y):
    """leva os pontos (x, y) por H, ja dividindo por w"""
    w = h[2, 0] * x + h[2, 1] * y + h[2, 2]
    return ((h[0, 0] * x + h[0, 1] * y + h[0, 2]) / w,
            (h[1, 0] * x + h[1, 1] * y + h[1, 2]) / w)


def bilinear(img, x, y):
    """valor de img nas posicoes reais (x = coluna, y = linha)"""
    m, n = img.shape
    j = np.clip(np.floor(x).astype(np.int64), 0, n - 2)
    i = np.clip(np.floor(y).astype(np.int64), 0, m - 2)
    a = np.clip(x - j, 0.0, 1.0)
    b = np.clip(y - i, 0.0, 1.0)
    return ((1 - a) * (1 - b) * img[i, j] + a * (1 - b) * img[i, j + 1]
            + (1 - a) * b * img[i + 1, j] + a * b * img[i + 1, j + 1])


def retificar(img, h, largura, altura):
    """mapeamento inverso: pra cada pixel da saida busca em H^-1 de onde ele veio na foto"""
    hi = inversa3(h)
    u, v = np.meshgrid(np.arange(largura, dtype=np.float64), np.arange(altura, dtype=np.float64))
    x, y = aplicar(hi, u, v)
    return bilinear(img, x, y)
