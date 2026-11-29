"""carga do lote de demonstracao: cartoes impressos, portal e correcoes simuladas"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import carga_demo, demo
from app.banco import Aluno, Cartao, Correcao, Prova, Sessao
from app.main import app
from tests import apoio

EMAIL, SENHA = "demo@escola.com", "senha-demo-123"


def contagens():
    with Sessao() as db:
        return [db.scalar(select(func.count()).select_from(m)) for m in (Aluno, Prova, Cartao, Correcao)]


@pytest.fixture(scope="module")
def carga():
    r1 = carga_demo.carregar(EMAIL, SENHA, "Professor Demo")
    antes = contagens()
    r2 = carga_demo.carregar(EMAIL, SENHA, "Professor Demo")
    depois = contagens()
    r3 = carga_demo.carregar(EMAIL, SENHA, "Professor Demo", simuladas=True)
    return {"r1": r1, "r2": r2, "r3": r3, "antes": antes, "depois": depois}


@pytest.fixture
def prof(carga):
    c = TestClient(app)
    r = c.post("/api/entrar", json={"email": EMAIL, "senha": SENHA})
    assert r.status_code == 200, r.text
    return c


def prova_por_titulo(titulo):
    with Sessao() as db:
        return db.scalar(select(Prova).where(Prova.titulo == titulo)).id


def test_cartoes_do_lote(carga):
    assert carga["r1"]["cartoes_novos"] == 32
    por_num = {n: nome for n, nome, _ in demo.ALUNOS}
    with Sessao() as db:
        for d in demo.PROVAS:
            for num, aluno, letra in d["cartoes"]:
                c = db.get(Cartao, num)
                assert c is not None
                assert c.prova.titulo == d["titulo"]
                assert c.aluno.numero == aluno and c.aluno.nome == por_num[aluno]
                assert c.versao.letra == letra
        for num, nome, cod in demo.ALUNOS:
            a = db.scalar(select(Aluno).where(Aluno.codigo == cod))
            assert a.numero == num and a.nome == nome
        titulos = [d["titulo"] for d in demo.PROVAS]
        assert all(p.publicada for p in db.scalars(select(Prova).where(Prova.titulo.in_(titulos))))


def test_portal_ana(carga):
    r = TestClient(app).get("/api/portal/R4TN8WQ2")
    assert r.status_code == 200
    assert r.json()["aluno"]["nome"] == "Ana Beatriz Souza"


def test_ler_cartao_1005(prof):
    marcas = list("ABCDEABCDEABCDEABCDE")
    r = apoio.ler(prof, apoio.foto(1005, marcas, k=5))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["aluno"]["numero"] == 5 and j["aluno"]["nome"] == "Eduarda Martins Costa"
    assert j["versao"] == "B"


def test_ler_cartao_3001(prof):
    r = apoio.ler(prof, apoio.foto(3001, list("ABCDEABCDE"), k=5))
    assert r.status_code == 200, r.text
    assert r.json()["aluno"]["nome"] == "Ana Beatriz Souza"


def test_idempotente(carga):
    assert carga["antes"] == carga["depois"]
    r2 = carga["r2"]
    assert r2["cartoes_novos"] == 0 and r2["provas_novas"] == 0 and r2["alunos_novos"] == 0
    assert r2["cartoes_ja"] == 32


def test_listar_nao_duplica_e_numero_novo_alto(prof):
    pid = prova_por_titulo("Matemática — Prova 1")
    lista = apoio.cartoes(prof, pid)
    assert len(lista) == 15
    # os 12 do lote continuam com os numeros impressos
    assert sorted(c["numero"] for c in lista if c["numero"] < 10000) == list(range(1001, 1013))
    novos = [c["numero"] for c in lista if c["numero"] >= 10000]
    assert len(novos) == 3
    assert len(apoio.cartoes(prof, pid)) == 15
    pid = prova_por_titulo("Quiz da apresentação")
    assert len(apoio.cartoes(prof, pid)) == 15
    r = prof.post(f"/api/provas/{pid}/cartoes/brancos", json={"quantidade": 1})
    assert r.json()[0]["numero"] >= 10000


def test_conflito_de_cartao(carga, monkeypatch):
    # cartao do lote 1001 apontando pra outro aluno: para sem mexer em nada
    antes = contagens()
    provas = [dict(d) for d in demo.PROVAS]
    provas[0]["cartoes"] = [(1001, 2, "A")] + provas[0]["cartoes"][1:]
    monkeypatch.setattr(demo, "PROVAS", provas)
    with pytest.raises(carga_demo.ErroCarga):
        carga_demo.carregar(EMAIL, SENHA, "Professor Demo")
    assert contagens() == antes
    with Sessao() as db:
        assert db.get(Cartao, 1001).aluno.numero == 1


def test_simuladas(carga, prof):
    assert carga["r3"]["correcoes"] == 13
    pid = prova_por_titulo(carga_demo.TITULO_SIM)
    assert len(prof.get(f"/api/provas/{pid}/correcoes").json()) == 13
    rel = prof.get(f"/api/provas/{pid}/relatorio")
    assert rel.status_code == 200, rel.text
    j = rel.json()
    tipos = {a["tipo"] for a in j["avisos"]["lista"]}
    assert {"dupla", "branco", "duvidosa"} <= tipos
    assert sum(1 for a in j["alunos"] if a["situacao"] == "falta corrigir") == 2
    # a segunda carga com simuladas nao gera de novo
    again = carga_demo.carregar(EMAIL, SENHA, "Professor Demo", simuladas=True)
    assert again["correcoes"] == 0
