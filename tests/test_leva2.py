from fastapi.testclient import TestClient

import apoio
from apoio import do_aluno, foto, ler
from app.main import app
from app.rotas import escolas

GAB = "ABCDEABCDE"


def test_escola_coordenacao_le_mas_nao_escreve():
    escolas.freio_convite.limpar()
    coord = apoio.usuario("Coordenadora")
    prof = apoio.usuario("Professor")
    r = coord.post("/api/escolas", json={"nome": "Escola Estadual Centro"})
    assert r.status_code == 201
    e = r.json()
    assert e["papel"] == "coordenador" and len(e["codigo"]) == 8
    assert coord.get("/api/eu").json()["escolas"][0]["codigo"] == e["codigo"]

    assert prof.post("/api/escolas/entrar", json={"codigo": "ERRADO12"}).status_code == 404
    r = prof.post("/api/escolas/entrar", json={"codigo": e["codigo"].lower()})
    assert r.status_code == 200 and r.json()["papel"] == "professor" and r.json()["ja_era_membro"] is False
    assert prof.post("/api/escolas/entrar", json={"codigo": e["codigo"]}).json()["ja_era_membro"] is True
    assert prof.get("/api/eu").json()["escolas"][0]["codigo"] is None     # professor nao ve o convite

    t = apoio.turma(prof, escola_id=e["id"])
    sem_escola = apoio.turma(prof, nome="Turma particular")
    p = apoio.prova(prof, t["id"], list(GAB))
    cs = apoio.cartoes(prof, p["id"])
    ler(prof, foto(do_aluno(cs, "Ana Souza")["numero"], list(GAB)))
    outra = apoio.usuario()
    assert outra.post("/api/turmas", json={"nome": "x", "escola_id": e["id"]}).status_code == 403

    # coordenacao ve a turma da escola, nao a particular
    assert [x["id"] for x in coord.get("/api/turmas").json()] == [t["id"]]
    assert coord.get(f"/api/turmas/{t['id']}").json()["papel"] == "coordenador"
    assert coord.get(f"/api/turmas/{sem_escola['id']}").status_code == 403
    assert coord.get(f"/api/provas/{p['id']}/relatorio").status_code == 200
    assert coord.get(f"/api/provas/{p['id']}/notas.xlsx").status_code == 200
    assert len(coord.get(f"/api/provas/{p['id']}/cartoes").json()) == 3
    msg = "A coordenação só pode ver esta turma. Quem altera é o professor dela."
    for metodo, url, corpo in [
        ("patch", f"/api/turmas/{t['id']}", {"nome": "y"}),
        ("post", f"/api/turmas/{t['id']}/alunos", {"texto": "9 Zé"}),
        ("post", f"/api/turmas/{t['id']}/provas", {"titulo": "x", "questoes": [{"corretas": "A"}]}),
        ("patch", f"/api/provas/{p['id']}", {"titulo": "y"}),
        ("post", f"/api/provas/{p['id']}/cartoes/brancos", {"quantidade": 1}),
        ("delete", f"/api/provas/{p['id']}", None),
    ]:
        r = getattr(coord, metodo)(url, **({"json": corpo} if corpo is not None else {}))
        assert r.status_code == 403 and r.json()["detail"] == msg, (url, r.text)
    assert ler(coord, foto(cs[1]["numero"], list(GAB))).json()["detail"] == msg

    painel = coord.get(f"/api/escolas/{e['id']}/painel").json()
    assert painel["turmas"][0]["id"] == t["id"] and painel["turmas"][0]["provas"][0]["media_10"] == 10.0
    assert {m["nome"] for m in painel["membros"]} == {"Coordenadora", "Professor"}
    assert prof.get(f"/api/escolas/{e['id']}/painel").status_code == 403

    # tirar a turma da escola tira o acesso da coordenacao
    assert prof.patch(f"/api/turmas/{t['id']}", json={"escola_id": None}).json()["escola"] is None
    assert coord.get(f"/api/turmas/{t['id']}").status_code == 403
    assert prof.patch(f"/api/turmas/{t['id']}", json={"escola_id": e["id"]}).json()["escola"]["id"] == e["id"]


def test_compartilhar_turma():
    dona = apoio.usuario("Dona")
    colega = apoio.usuario("Colega")
    t = apoio.turma(dona)
    p = apoio.prova(dona, t["id"], list(GAB))
    assert dona.post(f"/api/turmas/{t['id']}/professores", json={"email": "ninguem@x.com"}).status_code == 404
    assert dona.post(f"/api/turmas/{t['id']}/professores", json={"email": dona.email}).status_code == 422
    r = dona.post(f"/api/turmas/{t['id']}/professores", json={"email": colega.email.upper()})
    assert r.status_code == 200 and [x["id"] for x in r.json()] == [colega.id]

    # colega le e escreve, mas nao apaga a turma nem compartilha
    assert colega.get(f"/api/turmas/{t['id']}").json()["papel"] == "professor"
    ct = apoio.cartoes(colega, p["id"])[0]
    assert ler(colega, foto(ct["numero"], list(GAB))).status_code == 200
    assert colega.patch(f"/api/provas/{p['id']}", json={"titulo": "Prova revisada"}).status_code == 200
    r = colega.delete(f"/api/turmas/{t['id']}")
    assert r.status_code == 403 and r.json()["detail"] == "Só quem criou a turma pode fazer isso."
    terceiro = apoio.usuario()
    assert colega.post(f"/api/turmas/{t['id']}/professores", json={"email": terceiro.email}).status_code == 403

    assert dona.delete(f"/api/turmas/{t['id']}/professores/{colega.id}").status_code == 204
    assert colega.get(f"/api/turmas/{t['id']}").status_code == 403
    # o colega tambem pode sair sozinho
    dona.post(f"/api/turmas/{t['id']}/professores", json={"email": colega.email})
    assert colega.delete(f"/api/turmas/{t['id']}/professores/{colega.id}").status_code == 204
    assert colega.get("/api/turmas").json() == []


def test_diagnostico():
    c = apoio.usuario()
    assert TestClient(app).post("/api/diagnostico", files={"foto": ("f.jpg", b"x", "image/jpeg")}).status_code == 401
    marcas = list(GAB)
    marcas[3] = "AD"
    r = c.post("/api/diagnostico", files={"foto": ("f.jpg", foto(777, marcas, fracas=[(6, "D")]), "image/jpeg")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["cartao"] == 777 and j["n"] == 10 and j["k"] == 5 and j["respostas"][3] == "AD"
    assert [e["nome"] for e in j["etapas"]] == ["cinza", "suave", "binaria", "marcas", "retificado", "leitura"]
    assert all(e["imagem"].startswith("data:image/jpeg;base64,") for e in j["etapas"])
    assert len(j["densidades"]) == 10 and len(j["densidades"][0]) == 5
    assert 0.25 <= j["densidades"][6][3] <= 0.6
    assert set(j["tempos_ms"]) >= {"cinza", "limiar", "leitura"} and j["tempo_total_ms"] > 0
    assert j["nitidez"] > 0 and j["tremida"] is False
    # nao guarda nada, nem precisa o cartao existir
    assert c.get("/api/turmas").json() == []
    r = c.post("/api/diagnostico", files={"foto": ("f.txt", b"oi", "text/plain")})
    assert r.status_code == 422


def test_diagnostico_cantos_e_candidatas():
    c = apoio.usuario()
    r = c.post("/api/diagnostico", files={"foto": ("f.jpg", foto(777, list(GAB)), "image/jpeg")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert len(j["cantos"]) == 4 and all(len(p) == 2 for p in j["cantos"])
    larg, alt = j["tamanho"]
    assert all(0 <= x <= larg and 0 <= y <= alt for x, y in j["cantos"])
    assert len(j["candidatas"]) >= 4 and all(len(b) == 4 and b[0] <= b[2] and b[1] <= b[3] for b in j["candidatas"])


def test_diagnostico_falha_devolve_etapas_parciais():
    import cv2
    import numpy as np
    c = apoio.usuario()
    for img in (np.full((600, 800, 3), 128, np.uint8),
                np.random.default_rng(1).integers(0, 255, (600, 800, 3), dtype=np.uint8)):
        ok, buf = cv2.imencode(".jpg", img)
        r = c.post("/api/diagnostico", files={"foto": ("f.jpg", buf.tobytes(), "image/jpeg")})
        assert r.status_code == 422
        j = r.json()
        assert isinstance(j["detail"], str) and j["detail"]
        assert [e["nome"] for e in j["etapas"]][:3] == ["cinza", "suave", "binaria"]
        assert j["tamanho"] == [800, 600] or j["tamanho"][0] <= 1200
        assert isinstance(j["candidatas"], list) and j["nitidez"] >= 0 and "cinza" in j["tempos_ms"]
    # nao e imagem: erro de sempre
    r = c.post("/api/diagnostico", files={"foto": ("f.txt", b"oi", "text/plain")})
    assert r.status_code == 422 and "etapas" not in r.json()


def test_painel_aprovados():
    from app.banco import Correcao, Sessao
    coord = apoio.usuario("Coord")
    e = coord.post("/api/escolas", json={"nome": "Escola Teste"}).json()
    painel = coord.get(f"/api/escolas/{e['id']}/painel").json()
    assert painel["aprovados"] is None
    t1 = apoio.turma(coord, escola_id=e["id"], nome="A")
    t2 = apoio.turma(coord, escola_id=e["id"], nome="B")
    p1 = apoio.prova(coord, t1["id"], list(GAB))
    p2 = apoio.prova(coord, t2["id"], list(GAB))
    apoio.prova(coord, t2["id"], list(GAB), titulo="Sem correcao")
    for p, tt, notas in ((p1, t1, [10.0, 2.0, 7.0]), (p2, t2, [3.0, 4.0])):
        cs = apoio.cartoes(coord, p["id"])
        for nome, nota in zip(("Ana Souza", "Bruno Lima", "Carla Dias"), notas):
            ler(coord, foto(do_aluno(cs, nome)["numero"], list(GAB)))
        with Sessao() as db:
            from sqlalchemy import select
            lista = db.scalars(select(Correcao).where(Correcao.cartao.has(prova_id=p["id"]))).all()
            for cor, nota in zip(sorted(lista, key=lambda x: x.id), notas):
                cor.nota = nota
            db.commit()
    painel = coord.get(f"/api/escolas/{e['id']}/painel").json()
    a, b = painel["turmas"]
    assert a["provas"][0]["aprovados"] == 67 and a["aprovados"] == 67
    assert b["provas"][0]["aprovados"] == 0 and b["provas"][1]["aprovados"] is None
    assert b["aprovados"] == 0
    assert painel["aprovados"] == 40        # 2 de 5 notas
