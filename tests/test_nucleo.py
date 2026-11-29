import cv2
import numpy as np
import pytest

from corretor import ErroCartao, cartao, componentes, filtros, geometria, leitura, limiar, processar, simulador


@pytest.fixture(scope="module")
def img():
    rng = np.random.default_rng(1)
    return rng.uniform(0, 255, (60, 80))


def test_cinza_preserva_cinza_puro():
    rgb = np.full((4, 4, 3), 137, np.uint8)
    assert np.allclose(filtros.cinza(rgb), 137)


def test_exemplo_numerico_do_relatorio():
    f = np.array([[10, 10, 10, 200, 200]] * 5, dtype=float)
    f[2, 1] = 90
    g = filtros.gauss(f, 3)[1:4, 1:4]
    esperado = [[20, 62.5, 152.5], [30, 67.5, 152.5], [20, 62.5, 152.5]]
    assert np.allclose(g, esperado)


def test_separavel_igual_direta(img):
    v = filtros.nucleo_gauss(5)
    assert np.allclose(filtros.conv_separavel(img, v, v), filtros.conv2d(img, np.outer(v, v)))


def test_gauss_igual_opencv(img):
    v = filtros.nucleo_gauss(5).reshape(-1, 1)
    ref = cv2.sepFilter2D(img, -1, v, v, borderType=cv2.BORDER_REFLECT_101)
    assert np.allclose(filtros.gauss(img, 5), ref)


def test_sobel_igual_opencv(img):
    gx, gy = filtros.sobel(img)
    assert np.allclose(gx, cv2.Sobel(img, cv2.CV_64F, 1, 0, ksize=3, borderType=cv2.BORDER_REFLECT_101))
    assert np.allclose(gy, cv2.Sobel(img, cv2.CV_64F, 0, 1, ksize=3, borderType=cv2.BORDER_REFLECT_101))


def test_otsu_igual_opencv():
    rng = np.random.default_rng(2)
    g = np.concatenate([rng.normal(60, 15, 4000), rng.normal(190, 20, 6000)])
    g = np.clip(g, 0, 255).astype(np.uint8).reshape(100, 100)
    t_cv, _ = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    # opencv separa em g <= t, aqui em g < T
    assert limiar.otsu(g) == int(t_cv) + 1


def test_media_local_igual_opencv(img):
    ref = cv2.blur(img, (7, 7), borderType=cv2.BORDER_REPLICATE)
    assert np.allclose(limiar.media_local(img, 7), ref)


def test_flood_fill_igual_opencv():
    rng = np.random.default_rng(3)
    b = rng.uniform(size=(50, 70)) < 0.55
    rot, comps = componentes.rotular(b)
    n_cv, rot_cv, stats, cent = cv2.connectedComponentsWithStats(b.astype(np.uint8), connectivity=4)
    assert len(comps) == n_cv - 1
    assert (rot == 0).sum() == (~b).sum()
    # mesma particao: cada rotulo nosso cai num unico rotulo do opencv e vice-versa
    pares = set(zip(rot[b].tolist(), rot_cv[b].tolist()))
    assert len(pares) == len(comps)
    assert sorted(c.area for c in comps) == sorted(stats[1:, cv2.CC_STAT_AREA].tolist())


def test_flood_fill_componente_grande():
    # a versao recursiva estouraria a pilha aqui
    b = np.ones((300, 300), bool)
    _, comps = componentes.rotular(b)
    assert len(comps) == 1 and comps[0].area == 90000


def test_homografia_exemplo_do_relatorio():
    origem = [(112, 95), (598, 140), (631, 812), (70, 760)]
    destino = [(0, 0), (500, 0), (500, 700), (0, 700)]
    h = geometria.homografia(origem, destino)
    ref = cv2.getPerspectiveTransform(np.float32(origem), np.float32(destino))
    assert np.allclose(h, ref, atol=1e-6)
    for (x, y), (u, v) in zip(origem, destino):
        assert np.allclose(geometria.aplicar(h, x, y), (u, v), atol=1e-6)
    assert np.allclose(geometria.inversa3(h) @ h, np.eye(3), atol=1e-9)


def test_retificar_igual_opencv():
    rng = np.random.default_rng(4)
    foto = cv2.GaussianBlur(rng.uniform(0, 255, (400, 300)), (0, 0), 3)
    origem = [(40, 30), (260, 45), (270, 370), (25, 350)]
    destino = [(0, 0), (199, 0), (199, 279), (0, 279)]
    h = geometria.homografia(origem, destino)
    nosso = geometria.retificar(foto, h, 200, 280)
    ref = cv2.warpPerspective(foto, h, (200, 280), flags=cv2.INTER_LINEAR)
    # o opencv usa ponto fixo nos pesos da interpolacao, por isso a folga
    assert np.abs(nosso - ref).max() < 1.0


def test_bilinear_fica_na_faixa(img):
    rng = np.random.default_rng(5)
    x = rng.uniform(0, img.shape[1] - 1, 500)
    y = rng.uniform(0, img.shape[0] - 1, 500)
    v = geometria.bilinear(img, x, y)
    assert v.min() >= img.min() and v.max() <= img.max()
    assert np.isclose(geometria.bilinear(img, np.array([7.0]), np.array([3.0]))[0], img[3, 7])


RESPOSTAS = list("ABCDEABCDEABCDEABCDE")


@pytest.mark.parametrize("semente", range(6))
@pytest.mark.parametrize("giro", [0, 1, 2, 3])
def test_pipeline_fotos_simuladas(semente, giro):
    folha = simulador.desenhar_cartao(RESPOSTAS, ident=1000 + semente)
    foto = simulador.fotografar(folha, semente=semente, giro=giro)
    res = processar(foto)
    assert res.respostas == RESPOSTAS
    assert (res.ident, res.layout.n, res.layout.k) == (1000 + semente, 20, 5)


def test_pipeline_branco_e_dupla():
    resp = list(RESPOSTAS)
    resp[2] = ""
    resp[5] = "AD"
    res = processar(simulador.fotografar(simulador.desenhar_cartao(resp), semente=11))
    assert res.respostas == resp


@pytest.mark.parametrize("n,k", [(1, 2), (7, 3), (40, 4), (60, 5), (100, 2), (30, 8), (40, 10)])
def test_cartao_dinamico(n, k):
    letras = cartao.LETRAS[:k]
    rng = np.random.default_rng(n * k)
    resp = ["".join(rng.choice(list(letras), 1)) if rng.random() > 0.1 else "" for _ in range(n)]
    folha = simulador.desenhar_cartao(resp, n=n, k=k, ident=cartao.MAX_ID - n)
    res = processar(simulador.fotografar(folha, semente=n, giro=n % 4))
    assert (res.layout.n, res.layout.k, res.ident) == (n, k, cartao.MAX_ID - n)
    assert res.respostas == resp


def test_cartao_com_nome_e_qr():
    import segno
    qr = segno.make("https://exemplo.com/a/ABCD2345", error="m").matrix
    info = {"titulo": "Prova 1 de Geometria", "aluno": "Maria da Silva", "numero": 12, "turma": "3º A",
            "data": "20/11/2026", "versao": "B"}
    folha = simulador.desenhar_cartao(RESPOSTAS, ident=77, info=info, qr=qr)
    res = processar(simulador.fotografar(folha, semente=21, giro=2))
    assert res.ident == 77 and res.respostas == RESPOSTAS
    assert "Maria da Silva" in cartao.svg(cartao.Layout(20, 5), 77, info, qr)


def test_pipeline_foto_grande():
    foto = simulador.fotografar(simulador.desenhar_cartao(RESPOSTAS, px_mm=10), semente=3, tam=(3000, 4000))
    assert processar(foto).respostas == RESPOSTAS


def na_mesa(foto, fator, coisas=()):
    """poe a foto menor no meio de uma mesa escura, com quadrados pretos (x, y, lado em fracao da mesa)"""
    h, w = foto.shape[:2]
    p = cv2.resize(foto, (int(w * fator), int(h * fator)), interpolation=cv2.INTER_AREA)
    mesa = np.full((h, w, 3), (70, 80, 95), np.uint8)
    y0, x0 = (h - p.shape[0]) // 2, (w - p.shape[1]) // 2
    mesa[y0:y0 + p.shape[0], x0:x0 + p.shape[1]] = p
    for x, y, lado in coisas:
        mesa[int(y * h):int((y + lado) * h), int(x * w):int(x * w + lado * h)] = 15
    return mesa


def test_cartao_longe():
    foto = simulador.fotografar(simulador.desenhar_cartao(RESPOSTAS, ident=31), semente=5)
    r = processar(na_mesa(foto, 0.5))
    assert r.respostas == RESPOSTAS and r.ident == 31


@pytest.mark.parametrize("giro", [0, 1, 2, 3])
def test_coisa_escura_na_mesa(giro):
    # um quadrado preto em cada ponta da mesa, e o que a escolha pelos extremos pega primeiro
    coisas = [(0.02, 0.02, 0.03), (0.9, 0.03, 0.04), (0.88, 0.93, 0.025), (0.03, 0.9, 0.05), (0.5, 0.02, 0.03)]
    foto = simulador.fotografar(simulador.desenhar_cartao(RESPOSTAS, ident=32), semente=giro, giro=giro)
    r = processar(na_mesa(foto, 0.75, coisas))
    assert r.respostas == RESPOSTAS and r.ident == 32


def test_bolinha_nao_passa_por_marca():
    # sem as duas marcas de baixo, as candidatas que sobram la sao bolinhas pintadas
    folha = simulador.desenhar_cartao(RESPOSTAS, ident=33)
    for x, y in cartao.MARCAS[2:]:
        folha[int((y - 6) * 6):int((y + 6) * 6), int((x - 6) * 6):int((x + 6) * 6)] = 255
    with pytest.raises(ErroCartao):
        processar(simulador.fotografar(folha, semente=4))


def test_sem_cartao_da_erro():
    rng = np.random.default_rng(6)
    foto = rng.uniform(80, 120, (800, 600, 3)).astype(np.uint8)
    with pytest.raises(ErroCartao):
        processar(foto)


def test_marca_cortada_da_erro():
    foto = simulador.fotografar(simulador.desenhar_cartao(RESPOSTAS), semente=0, inclinacao=0.0)
    with pytest.raises(ErroCartao):
        processar(foto[:, 260:])


def test_codigo_rasurado_da_erro():
    folha = simulador.desenhar_cartao(RESPOSTAS, ident=5)
    x, y, w, h = cartao.celula_mm(30)
    folha[int(y * 6):int((y + h) * 6), int(x * 6):int((x + w) * 6)] = 0      # um bit trocado
    with pytest.raises(ErroCartao, match="código"):
        processar(simulador.fotografar(folha, semente=2))


def test_crc_detecta_erros():
    bits = cartao.codificar(20, 5, 123456)
    assert cartao.decodificar(bits) == (20, 5, 123456)
    assert cartao.crc8(bits) == 0
    # todo erro de 1 e de 2 bits e pego
    for i in range(cartao.N_BITS):
        b = list(bits)
        b[i] ^= 1
        assert cartao.decodificar(b) is None
        for j in range(i + 1, cartao.N_BITS):
            c = list(b)
            c[j] ^= 1
            assert cartao.decodificar(c) is None
    # faixa toda branca ou toda preta nao vale
    assert cartao.decodificar([0] * 40) is None
    assert cartao.decodificar([1] * 40) is None


def test_crc_exemplo_do_relatorio():
    # 1 0 1 1 -> resto de (x^3 + x + 1) * x^8 por x^8 + x^2 + x + 1
    assert cartao.crc8([1, 0, 1, 1]) == 0b00110001


def test_maximo_por_alternativas():
    assert cartao.maximo_questoes(5) >= 60
    assert cartao.maximo_questoes(2) == 100
    with pytest.raises(ValueError):
        cartao.Layout(cartao.maximo_questoes(10) + 1, 10)
    with pytest.raises(ValueError):
        cartao.Layout(10, 11)


@pytest.mark.parametrize("k", range(2, 11))
def test_layout_cabe_na_folha(k):
    lay = cartao.Layout(cartao.maximo_questoes(k), k)
    c = np.array([lay.bolinha_mm(q, j) for q in range(lay.n) for j in range(k)])
    assert c[:, 0].min() - cartao.ROTULO - cartao.RAIO >= cartao.AREA_X0 - 0.01
    assert c[:, 0].max() + cartao.RAIO <= cartao.AREA_X1 + 0.01
    assert c[:, 1].min() > 62 and c[:, 1].max() <= cartao.AREA_Y1 + 0.01
    # bolinhas nao se encostam
    assert np.diff(c[:k, 0]).min() > 2 * cartao.RAIO
