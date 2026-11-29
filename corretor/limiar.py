import numpy as np


def otsu(g):
    """limiar T que maximiza a variancia entre classes. tinta = g < T"""
    hist = np.bincount(np.clip(np.rint(g), 0, 255).astype(np.int64).ravel(), minlength=256)
    p = hist / hist.sum()
    niveis = np.arange(256)
    # w0[T] = soma de p_i com i < T, m0[T] = soma de i p_i com i < T
    w0 = np.concatenate(([0.0], np.cumsum(p)[:-1]))
    m0 = np.concatenate(([0.0], np.cumsum(p * niveis)[:-1]))
    mt = float((p * niveis).sum())
    w1 = 1.0 - w0
    ok = (w0 > 0) & (w1 > 0)
    var = np.zeros(256)
    var[ok] = (mt * w0[ok] - m0[ok]) ** 2 / (w0[ok] * w1[ok])
    return int(np.argmax(var))


def media_local(g, k):
    """media na janela k x k com imagem integral, custo nao depende de k"""
    r = k // 2
    m, n = g.shape
    p = np.pad(g, r, mode="edge")
    ii = np.zeros((m + 2 * r + 1, n + 2 * r + 1))
    ii[1:, 1:] = p.cumsum(axis=0).cumsum(axis=1)
    soma = ii[k:k + m, k:k + n] - ii[:m, k:k + n] - ii[k:k + m, :n] + ii[:m, :n]
    return soma / (k * k)


def binarizar_adaptativo(g, k, c=12.0):
    """B = 1 (tinta) onde g < media da vizinhanca - c"""
    return g < media_local(g, k) - c


def binarizar_otsu(g):
    return g < otsu(g)
