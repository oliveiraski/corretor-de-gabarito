import csv

import cv2
import pytest

from corretor import leitura, simulador
from ferramentas import avaliar_fotos as av

# (arquivo, n, k, marcas, numero, borrao)
CASOS = [
    ("a01.jpg", 10, 5, ["A", "B", "C", "D", "E", "A", "B", "C", "D", "E"], 11, 0),
    ("a02.jpg", 20, 5, ["A", "B", "C", "D", "E"] * 4, 12, 0),
    ("a03.jpg", 10, 5, ["A", "BD", "C", "D", "E", "A", "B", "C", "AE", "E"], 13, 0),
    ("a04.jpg", 20, 5, ["A", "", "C", "", "E", "A", "B", "", "D", "E"] * 2, 14, 0),
    ("a05.jpg", 10, 5, ["B"] * 10, 15, 0),
    ("a06.jpg", 10, 5, ["C"] * 10, 16, 14),     # borrao forte, nao deve ler
]


def gravar(pasta, nome, n, k, marcas, num, borrao, semente):
    folha = simulador.desenhar_cartao(marcas, n=n, k=k, ident=num)
    img = simulador.fotografar(folha, semente=semente, borrao=borrao)
    cv2.imwrite(str(pasta / nome), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])


@pytest.fixture(scope="module")
def lote(tmp_path_factory):
    pasta = tmp_path_factory.mktemp("fotos")
    linhas = ["# marcado de verdade", "arquivo;marcas"]
    for i, (nome, n, k, marcas, num, borrao) in enumerate(CASOS):
        gravar(pasta, nome, n, k, marcas, num, borrao, i + 1)
        linhas.append(f"{nome};{','.join(marcas)}")
    (pasta / "notas.txt").write_text("nao e foto")
    (pasta / "iphone.heic").write_bytes(b"falso")
    gab = pasta.parent / "marcado.csv"
    gab.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    saida = pasta.parent / "saida"
    texto = []
    cod = av.principal([str(pasta), "--gabarito", str(gab), "--saida", str(saida)], texto.append)
    return {"pasta": pasta, "gab": gab, "saida": saida, "texto": "\n".join(texto), "cod": cod}


def test_codigo_zero_e_ignorados(lote):
    assert lote["cod"] == 0
    assert "notas.txt" in lote["texto"] and "iphone.heic" in lote["texto"]
    assert "JPEG" in lote["texto"]


def test_fotos_boas_sem_erro(lote):
    linhas = {r["arquivo"]: r for r in csv.DictReader(open(lote["saida"] / "resultado.csv", encoding="utf-8"), delimiter=";")}
    assert sorted(linhas) == [c[0] for c in CASOS]
    for nome in ("a01.jpg", "a02.jpg", "a03.jpg", "a04.jpg", "a05.jpg"):
        r = linhas[nome]
        assert r["resultado"] == "ok" and r["erros"] == "0", nome
    assert linhas["a01.jpg"]["cartao"] == "11" and linhas["a01.jpg"]["n"] == "10"
    assert linhas["a02.jpg"]["n"] == "20"
    assert linhas["a03.jpg"]["respostas"].split()[1] == "BD"
    assert linhas["a04.jpg"]["respostas"].split()[1] == "-"
    assert linhas["a06.jpg"]["resultado"] != "ok" or linhas["a06.jpg"]["tremida"] == "1" or int(linhas["a06.jpg"]["erros"]) > 0


def test_imagens_salvas(lote):
    assert (lote["saida"] / "a01.jpg.jpg").exists()
    assert not (lote["saida"] / "notas.txt.jpg").exists()


def test_varredura_inclui_tau_atual(lote):
    t = lote["texto"]
    assert "varredura de TAU" in t
    assert "na faixa? sim" in t
    assert "questoes certas:" in t and "fotos lidas sem nenhum erro" in t


def test_varredura_funcao():
    import numpy as np
    d = {"dens": np.array([[0.9, 0.1], [0.1, 0.1]]), "marcado": np.array([[True, False], [False, False]])}
    erros = av.varredura([d])
    menor, faixa = av.faixa_minima(erros)
    assert menor == 0 and faixa[0] <= leitura.TAU <= faixa[-1]
    assert erros[0.20] == 0


def test_sem_gabarito(lote, tmp_path):
    texto = []
    assert av.principal([str(lote["pasta"]), "--saida", str(tmp_path / "s")], texto.append) == 0
    t = "\n".join(texto)
    assert "mais arriscadas" in t and "== gabarito ==" not in t


def test_csv_malformado(lote, tmp_path, capsys):
    ruim = tmp_path / "ruim.csv"
    ruim.write_text("# x\narquivo;marcas\na01.jpg;A,B\nlinha sem ponto e virgula\n", encoding="utf-8")
    assert av.principal([str(lote["pasta"]), "--gabarito", str(ruim), "--saida", str(tmp_path / "s")], lambda *_: None) == 1
    assert "linha 4" in capsys.readouterr().err


def test_pasta_inexistente(tmp_path):
    assert av.principal([str(tmp_path / "nao-existe")], lambda *_: None) == 1
