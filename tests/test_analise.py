from app import analise

L = "ABCDE"
Q = [{"corretas": "A", "peso": 1}, {"corretas": "BC", "peso": 2}, {"corretas": "D", "peso": 1, "anulada": True},
     {"corretas": "E", "peso": 1, "conteudo": "geo"}]


def test_avaliar_pesos_anulada_dupla():
    av, pts = analise.avaliar(["A", "C", "", "AE"], Q)
    assert [a["estado"] for a in av] == ["certa", "certa", "anulada", "dupla"]
    assert pts == 4 and analise.nota(pts, analise.peso_total(Q)) == 8.0
    assert analise.acertos(av) == 3


def test_versoes_ida_e_volta():
    for v in analise.gerar_versoes(4, 5, 3, embaralhar_alternativas=True, semente=1)[1:]:
        imp = analise.para_impressa(Q, v, L)
        # quem marca o gabarito impresso tira nota cheia na ordem original
        marc = [q["corretas"][0] for q in imp]
        orig = analise.para_original(marc, v, L)
        _, pts = analise.avaliar(orig, Q)
        assert pts == analise.peso_total(Q)


def test_versao_a_e_identidade():
    a = analise.gerar_versoes(4, 5, 2, semente=3)
    assert a[0]["ordem"] == [0, 1, 2, 3] and a[1]["ordem"] != [0, 1, 2, 3]


def test_resumo():
    r = analise.resumo_prova(Q, L, [["A", "B", "", "E"], ["B", "", "", "E"]])
    assert r["corrigidos"] == 2 and r["media"] == 7.0 and r["aprovados"] == 50
    assert sum(f["n"] for f in r["histograma"]) == 2
    assert r["por_questao"][0]["acerto"] == 50 and r["por_questao"][0]["marcas"]["B"] == 1
    assert r["por_conteudo"] == [{"conteudo": "geo", "aproveitamento": 100}]


def test_avisos():
    av, _ = analise.avaliar(["BD", "", "", "ABE"], Q)
    r = analise.avisos(av, [{"questao": 1, "letra": "C"}, {"questao": 3, "letra": "A"}], tremida=True)
    assert [(a["tipo"], a["questao"]) for a in r] == [("dupla", 1), ("duvidosa", 1), ("branco", 2),
                                                       ("dupla", 4), ("tremida", None)]
    assert r[0]["texto"] == "Questão 1: duas alternativas marcadas (B e D). Vale zero."
    assert r[1]["texto"] == "Questão 1: marcação fraca ou incompleta na alternativa C. Confira."
    assert r[2]["texto"] == "Questão 2: em branco."
    assert r[3]["texto"] == "Questão 4: três alternativas marcadas (A, B e E). Vale zero."
    assert r[4]["texto"] == "Foto tremida ou fora de foco. Confira a leitura."
    assert analise.avisos(av[:1]) == r[:1] and analise.avisos([]) == []


def test_marcacao_fraca_relativa_as_vazias():
    import numpy as np
    from app import servico
    vd = {"ordem": list(range(4))}
    let = "ABCDE"
    # foto borrada: vazias com 0.2-0.3 de tinta nao viram aviso
    suja = np.array([[1, .22, .29, .27, .24], [.23, .3, 1, .25, .21], [.18, .26, .31, 1, .2], [1, .24, .28, .22, .25]])
    assert servico.duvidas_da_leitura(suja, vd, let) == []
    # foto limpa: uma marcacao de lapis fraquinha tem de aparecer
    limpa = np.array([[1, .05, .04, .06, .05], [.05, .38, 1, .04, .03], [.06, .05, .04, 1, .05], [1, .04, .05, .06, .04]])
    d = servico.duvidas_da_leitura(limpa, vd, let)
    assert [(x["questao"], x["letra"]) for x in d] == [(2, "B")]
