import io
import os

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

import apoio
from apoio import do_aluno, foto, impressas, ler
from app import analise, config, seguranca
from app.main import app

GAB = "ABCDEABCDE"


@pytest.fixture(autouse=True)
def soltar_freios():
    seguranca.freio_senha.limpar()
    seguranca.freio_portal.limpar()
    yield


@pytest.fixture(scope="module")
def cena():
    """uma professora, turma de 3 alunos e uma prova simples de 10 questoes"""
    c = apoio.usuario()
    t = apoio.turma(c)
    p = apoio.prova(c, t["id"], list(GAB))
    return {"c": c, "t": t, "p": p, "cartoes": apoio.cartoes(c, p["id"])}


# ---------- conta

def test_conta_e_sessao():
    c = TestClient(app)
    assert c.get("/api/eu").status_code == 401
    assert c.post("/api/conta", json={"nome": "Rita", "email": "sem-arroba", "senha": "12345678"}).json()["detail"] == "E-mail inválido."
    r = c.post("/api/conta", json={"nome": "Rita Alves", "email": "Rita@Escola.com", "senha": "senha-forte-1"})
    assert r.status_code == 201
    assert r.json()["email"] == "rita@escola.com" and r.json()["escolas"] == []
    assert c.get("/api/eu").json()["nome"] == "Rita Alves"
    assert c.post("/api/conta", json={"nome": "Outra", "email": "rita@escola.com", "senha": "senha-forte-1"}).status_code == 409
    assert c.post("/api/sair").status_code == 204
    assert c.get("/api/eu").status_code == 401
    r = c.post("/api/entrar", json={"email": "rita@escola.com", "senha": "errada"})
    assert r.status_code == 401 and r.json()["detail"] == "E-mail ou senha incorretos."
    assert c.post("/api/entrar", json={"email": "RITA@escola.com", "senha": "senha-forte-1"}).status_code == 200
    assert c.get("/api/eu").status_code == 200


def test_senha_curta_mensagem_em_portugues():
    r = TestClient(app).post("/api/conta", json={"nome": "Rita", "email": "a@b.com", "senha": "123"})
    assert r.status_code == 422
    assert r.json()["detail"].startswith("Dado inválido em senha")
    assert TestClient(app).post("/api/conta", json={"nome": "Rita"}).json()["detail"] == "Falta o campo email."


def test_muitas_tentativas_de_senha():
    c = apoio.usuario()
    for _ in range(8):
        assert c.post("/api/entrar", json={"email": c.email, "senha": "errada"}).status_code == 401
    r = c.post("/api/entrar", json={"email": c.email, "senha": apoio.SENHA})
    assert r.status_code == 429


def test_saude_e_rota_inexistente():
    c = TestClient(app)
    assert c.get("/api/saude").json() == {"ok": True}
    assert c.get("/api/nao-existe").status_code == 404
    assert c.get("/").status_code == 404     # sem web/dist nao ha pagina
    for velha in ("/cartao", "/api/cartao.svg"):
        assert c.get(velha).status_code == 404
    assert c.post("/api/corrigir").status_code == 404


# ---------- isolamento

def test_outro_professor_nao_ve_nada(cena):
    c, t, p = cena["c"], cena["t"], cena["p"]
    ct = cena["cartoes"][0]
    r = ler(c, foto(ct["numero"], list(GAB)))
    assert r.status_code == 200
    corr = r.json()["id"]
    aluno = t["alunos"][0]["id"]

    b = apoio.usuario("Outro Professor")
    assert b.get("/api/turmas").json() == []
    nega = [
        ("get", f"/api/turmas/{t['id']}"), ("patch", f"/api/turmas/{t['id']}"), ("delete", f"/api/turmas/{t['id']}"),
        ("post", f"/api/turmas/{t['id']}/alunos"), ("patch", f"/api/alunos/{aluno}"), ("delete", f"/api/alunos/{aluno}"),
        ("post", f"/api/turmas/{t['id']}/provas"), ("get", f"/api/provas/{p['id']}"), ("patch", f"/api/provas/{p['id']}"),
        ("delete", f"/api/provas/{p['id']}"), ("post", f"/api/provas/{p['id']}/publicar"),
        ("get", f"/api/provas/{p['id']}/cartoes"), ("post", f"/api/provas/{p['id']}/cartoes/brancos"),
        ("get", f"/api/cartoes/{ct['numero']}.svg"), ("get", f"/api/provas/{p['id']}/cartoes/imprimir"),
        ("get", f"/api/provas/{p['id']}/correcoes"), ("get", f"/api/correcoes/{corr}"),
        ("patch", f"/api/correcoes/{corr}"), ("delete", f"/api/correcoes/{corr}"),
        ("get", f"/api/correcoes/{corr}/cartao.jpg"), ("get", f"/api/correcoes/{corr}/foto.jpg"),
        ("get", f"/api/provas/{p['id']}/relatorio"), ("get", f"/api/turmas/{t['id']}/relatorio"),
        ("get", f"/api/alunos/{aluno}/boletim"), ("get", f"/api/provas/{p['id']}/notas.xlsx"),
        ("get", f"/api/turmas/{t['id']}/notas.xlsx"), ("post", f"/api/turmas/{t['id']}/professores"),
    ]
    corpos = {"patch": {}, "post": {"nome": "x", "quantidade": 1, "email": b.email, "texto": "1 X",
                                    "titulo": "x", "questoes": [{"corretas": "A"}]}}
    for metodo, url in nega:
        kw = {"json": corpos[metodo]} if metodo in corpos else {}
        r = getattr(b, metodo)(url, **kw)
        assert r.status_code == 403, (metodo, url, r.status_code, r.text)
        assert r.json()["detail"] == "Você não tem acesso a esta turma."
    # o cartao da outra professora tambem nao pode ser lido
    r = ler(b, foto(ct["numero"], list(GAB)))
    assert r.status_code == 403
    # o que nao existe e 404
    for url in ("/api/turmas/99999", "/api/provas/99999", "/api/correcoes/99999", "/api/cartoes/99999.svg",
                "/api/alunos/99999/boletim"):
        assert b.get(url).status_code == 404, url
    # nada mudou pra dona
    assert c.get(f"/api/correcoes/{corr}").status_code == 200
    assert c.delete(f"/api/correcoes/{corr}").status_code == 204


def test_sem_login_tudo_401(cena):
    anon = TestClient(app)
    for url in ("/api/turmas", f"/api/provas/{cena['p']['id']}", f"/api/provas/{cena['p']['id']}/relatorio"):
        assert anon.get(url).status_code == 401
    assert anon.post("/api/ler", files={"foto": ("f.jpg", b"x", "image/jpeg")}).status_code == 401


# ---------- alunos

def test_importar_texto_com_previa():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=())
    url = f"/api/turmas/{t['id']}/alunos"
    texto = "3 - Maria Silva\nJoão Pedro\n\n7\tLuíza Costa\t2026001"
    r = c.post(url + "?previa=1", json={"texto": texto})
    assert r.status_code == 200
    alunos = r.json()["alunos"]
    assert [(a["numero"], a["nome"]) for a in alunos] == [(3, "Maria Silva"), (1, "João Pedro"), (7, "Luíza Costa")]
    assert alunos[2]["matricula"] == "2026001"
    assert c.get(f"/api/turmas/{t['id']}").json()["alunos"] == []     # previa nao grava
    r = c.post(url, json={"texto": texto})
    assert r.status_code == 201
    novos = r.json()
    assert len({a["codigo"] for a in novos}) == 3
    assert all(len(a["codigo"]) == 8 and set(a["codigo"]) <= set(seguranca.ALFABETO) for a in novos)
    # numero repetido: nada e gravado
    r = c.post(url, json={"texto": "3 Pedro\n9 Rafa"})
    assert r.status_code == 422 and "Nada foi gravado" in r.json()["detail"]
    r = c.post(url + "?previa=1", json={"texto": "3 Pedro\n9 Rafa"})
    assert r.json()["problemas"][0]["linha"] == 1
    assert len(c.get(f"/api/turmas/{t['id']}").json()["alunos"]) == 3

    a = novos[0]
    assert c.patch(f"/api/alunos/{a['id']}", json={"numero": 1}).status_code == 409
    r = c.patch(f"/api/alunos/{a['id']}", json={"nome": "Maria  Silva Santos", "numero": 4})
    assert r.json()["nome"] == "Maria Silva Santos" and r.json()["numero"] == 4
    assert c.delete(f"/api/alunos/{a['id']}").status_code == 204
    assert len(c.get(f"/api/turmas/{t['id']}").json()["alunos"]) == 2


def test_importar_csv_e_xlsx():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=())
    url = f"/api/turmas/{t['id']}/alunos"
    csv = "Número;Nome do aluno;Matrícula\n1;Ana Júlia;A1\n2;Beto;A2\n".encode("latin-1")
    r = c.post(url + "?previa=1", files={"arquivo": ("lista.csv", csv, "text/csv")})
    assert [a["nome"] for a in r.json()["alunos"]] == ["Ana Júlia", "Beto"]
    assert c.post(url, files={"arquivo": ("lista.csv", csv, "text/csv")}).status_code == 201

    wb = Workbook()
    ws = wb.active
    ws.append(["Chamada", "Nome", "RA"])
    ws.append([3, "Caio Mendes", "A3"])
    ws.append([None, "Dora Reis", None])
    buf = io.BytesIO()
    wb.save(buf)
    xlsx = ("lista.xlsx", buf.getvalue(), "application/octet-stream")
    r = c.post(url + "?previa=1", files={"arquivo": xlsx})
    assert [(a["numero"], a["nome"], a["matricula"]) for a in r.json()["alunos"]] == [(3, "Caio Mendes", "A3"), (4, "Dora Reis", None)]
    assert c.post(url, files={"arquivo": xlsx}).status_code == 201
    nomes = [a["nome"] for a in c.get(f"/api/turmas/{t['id']}").json()["alunos"]]
    assert nomes == ["Ana Júlia", "Beto", "Caio Mendes", "Dora Reis"]
    r = c.post(url, files={"arquivo": ("velha.xls", b"\xd0\xcf\x11\xe0", "application/vnd.ms-excel")})
    assert r.status_code == 422


# ---------- prova

def test_prova_valida_gabarito():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=())
    url = f"/api/turmas/{t['id']}/provas"
    r = c.post(url, json={"titulo": "P", "questoes": [{"corretas": "F"}]})
    assert r.status_code == 422 and r.json()["detail"].startswith("Questão 1: a alternativa F não existe")
    r = c.post(url, json={"titulo": "P", "questoes": [{"corretas": "A"}, {"corretas": ""}]})
    assert r.json()["detail"] == "Questão 2: escolha a alternativa correta ou anule a questão."
    r = c.post(url, json={"titulo": "P", "k": 1, "questoes": [{"corretas": "A"}]})
    assert r.status_code == 422


def test_pesos_anulada_e_duas_certas():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    qs = [{"corretas": "A", "peso": 2, "conteudo": "Frações"}, {"corretas": "B", "anulada": True},
          {"corretas": "AC", "conteudo": "Frações"}, {"corretas": "D", "conteudo": "Geometria"}]
    p = apoio.prova(c, t["id"], qs, valor=8)
    assert p["peso_total"] == 5
    ct = apoio.cartoes(c, p["id"])[0]
    r = ler(c, foto(ct["numero"], ["A", "", "C", "E"]))
    assert r.status_code == 200, r.text
    j = r.json()
    # A certa (2) + anulada (1) + C aceita (1) + D errada = 4 de 5
    assert j["pontos"] == 4 and j["nota"] == analise.nota(4, 5, 8) == 6.4
    assert [q["estado"] for q in j["questoes"]] == ["certa", "anulada", "certa", "errada"]
    assert j["acertos"] == 3 and j["total"] == 4
    # anulada nao gera aviso de branco
    assert j["avisos"] == []


def test_mudar_estrutura_sem_correcao_descarta_cartoes():
    c = apoio.usuario()
    t = apoio.turma(c)
    p = apoio.prova(c, t["id"], list("ABCDE"))
    antes = {x["numero"] for x in apoio.cartoes(c, p["id"])}
    r = c.patch(f"/api/provas/{p['id']}", json={"versoes": 2})
    assert r.status_code == 200 and "descartados" in r.json()["aviso"]
    depois = {x["numero"] for x in apoio.cartoes(c, p["id"])}
    assert not antes & depois                    # numero de cartao nunca e reaproveitado
    assert r.json()["versoes"] == 2 and len(r.json()["gabaritos"]) == 2


# ---------- cartoes

def test_cartoes_idempotente_brancos_e_svg(cena):
    c, p = cena["c"], cena["p"]
    lista = apoio.cartoes(c, p["id"])
    assert lista == apoio.cartoes(c, p["id"])
    assert [x["aluno"]["nome"] for x in lista] == ["Ana Souza", "Bruno Lima", "Carla Dias"]
    assert all(x["numero"] >= config.PRIMEIRO_CARTAO for x in lista)
    assert len({x["numero"] for x in lista}) == 3

    r = c.post(f"/api/provas/{p['id']}/cartoes/brancos", json={"quantidade": 2})
    assert r.status_code == 201 and all(x["aluno"] is None for x in r.json())
    assert len(apoio.cartoes(c, p["id"])) == 5

    svg = c.get(lista[1]["svg"])
    assert svg.status_code == 200 and svg.headers["content-type"].startswith("image/svg+xml")
    assert "Bruno Lima" in svg.text and "20/11/2026" in svg.text and "3º ano A" in svg.text
    assert "<path" in svg.text or "<rect" in svg.text
    branco = c.get(r.json()[0]["svg"]).text
    assert "Bruno" not in branco

    h = c.get(f"/api/provas/{p['id']}/cartoes/imprimir")
    assert h.status_code == 200 and "@page{size:A4;margin:0}" in h.text and "@media print{.b{display:none}}" in h.text
    assert h.text.count('<div class="p">') == 5
    h = c.get(f"/api/provas/{p['id']}/cartoes/imprimir?numeros={lista[0]['numero']}")
    assert h.text.count('<div class="p">') == 1


def test_versao_so_aparece_com_mais_de_uma():
    c = apoio.usuario()
    t = apoio.turma(c)
    p1 = apoio.prova(c, t["id"], list("ABCDE"))
    p2 = apoio.prova(c, t["id"], list("ABCDE"), versoes=2)
    s1 = c.get(apoio.cartoes(c, p1["id"])[0]["svg"]).text
    l2 = apoio.cartoes(c, p2["id"])
    assert [x["versao"] for x in l2] == ["A", "B", "A"]
    s2 = c.get(l2[1]["svg"]).text
    assert "Versão" not in s1 and "Versão B" in s2


# ---------- leitura

def test_foto_ate_nota_guardada(cena):
    c, p = cena["c"], cena["p"]
    ct = do_aluno(cena["cartoes"], "Carla Dias")
    marcas = list(GAB)
    marcas[1] = "C"
    r = ler(c, foto(ct["numero"], marcas, giro=1))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["aluno"]["nome"] == "Carla Dias" and j["versao"] == "A" and j["cartao"] == ct["numero"]
    assert j["acertos"] == 9 and j["nota"] == 9.0 and j["substituiu"] is False and j["falta_aluno"] is False
    assert j["questoes"][1]["estado"] == "errada"
    for chave in ("id", "prova", "valor", "pontos", "total", "tremida", "imagem", "avisos"):
        assert chave in j
    img = c.get(j["imagem"])
    assert img.status_code == 200 and img.content[:2] == b"\xff\xd8"
    assert c.get(j["foto"]).content[:2] == b"\xff\xd8"
    assert c.get(f"/api/correcoes/{j['id']}").json()["nota"] == 9.0
    lista = c.get(f"/api/provas/{p['id']}/correcoes").json()
    assert any(x["id"] == j["id"] for x in lista)


def test_versao_b_nota_maxima():
    c = apoio.usuario()
    t = apoio.turma(c)
    p = apoio.prova(c, t["id"], list("ABCDEABCDEBBCC"), versoes=2, embaralhar=True)
    ct = do_aluno(apoio.cartoes(c, p["id"]), "Bruno Lima")
    assert ct["versao"] == "B"
    marcas = apoio.gabarito_impresso(p, "B")
    assert marcas != list("ABCDEABCDEBBCC")
    r = ler(c, foto(ct["numero"], marcas, semente=8))
    j = r.json()
    assert j["nota"] == 10.0 and j["acertos"] == 14 and j["versao"] == "B"
    assert [q["marcada"] for q in j["questoes"]] == list("ABCDEABCDEBBCC")
    # a mesma folha lida como se fosse a versao A daria nota menor
    ca = do_aluno(apoio.cartoes(c, p["id"]), "Ana Souza")
    assert ler(c, foto(ca["numero"], marcas, semente=8)).json()["nota"] < 10


def test_reler_substitui(cena):
    c, p = cena["c"], cena["p"]
    ct = do_aluno(cena["cartoes"], "Bruno Lima")
    r1 = ler(c, foto(ct["numero"], list("AAAAAAAAAA"))).json()
    nomes_velhos = []
    for u in (r1["imagem"], r1["foto"]):
        assert c.get(u).status_code == 200
    from app.banco import Correcao, Sessao
    with Sessao() as db:
        x = db.get(Correcao, r1["id"])
        nomes_velhos = [x.foto, x.retificado]
    r2 = ler(c, foto(ct["numero"], list(GAB), semente=9)).json()
    assert r2["substituiu"] is True and r2["nota"] == 10.0
    assert "substituiu a anterior" in r2["mensagens"][0]
    assert r1["anterior"] is None
    assert r2["anterior"]["nota"] == r1["nota"] and r2["anterior"]["editada"] is False and r2["anterior"]["em"].endswith("Z")
    alunos = [x["aluno"]["nome"] for x in c.get(f"/api/provas/{p['id']}/correcoes").json() if x["aluno"]]
    assert alunos.count("Bruno Lima") == 1
    for n in nomes_velhos:
        assert not os.path.exists(config.PASTA_FOTOS / n)


def test_cartao_em_branco_e_escolher_aluno():
    c = apoio.usuario()
    t = apoio.turma(c)
    p = apoio.prova(c, t["id"], list(GAB))
    normais = apoio.cartoes(c, p["id"])
    b = c.post(f"/api/provas/{p['id']}/cartoes/brancos", json={"quantidade": 1}).json()[0]
    r = ler(c, foto(b["numero"], list(GAB))).json()
    assert r["aluno"] is None and r["falta_aluno"] is True and r["nota"] == 10.0
    assert any("escolha de qual aluno" in m for m in r["mensagens"])
    r2 = ler(c, foto(b["numero"], list("ABCDEABCDA"), semente=5)).json()
    assert r2["id"] == r["id"] and r2["substituiu"] is True and r2["falta_aluno"] is True and r2["nota"] == 9.0
    # aparece no relatorio como sem aluno e nao entra na media
    rel = c.get(f"/api/provas/{p['id']}/relatorio").json()
    assert rel["resumo"]["corrigidos"] == 0 and rel["sem_aluno"][0]["correcao_id"] == r["id"]

    ana = t["alunos"][0]
    ler(c, foto(do_aluno(normais, "Ana Souza")["numero"], list("AAAAAAAAAA")))
    j = c.patch(f"/api/correcoes/{r['id']}", json={"aluno_id": ana["id"]}).json()
    assert j["aluno"]["id"] == ana["id"] and j["falta_aluno"] is False and j["substituiu"] is True
    cs = [x for x in c.get(f"/api/provas/{p['id']}/correcoes").json() if x["aluno"] and x["aluno"]["id"] == ana["id"]]
    assert len(cs) == 1 and cs[0]["nota"] == 9.0
    # cartao com nome nao troca de aluno
    outro = ler(c, foto(do_aluno(normais, "Bruno Lima")["numero"], list(GAB))).json()
    r = c.patch(f"/api/correcoes/{outro['id']}", json={"aluno_id": ana["id"]})
    assert r.status_code == 422


def test_cartao_desatualizado_e_nao_cadastrado(cena):
    c = cena["c"]
    ct = cena["cartoes"][0]
    r = ler(c, foto(ct["numero"], list("ABCDEABC")))
    assert r.status_code == 422 and "desatualizado" in r.json()["detail"] and "Reimprima" in r.json()["detail"]
    r = ler(c, foto(42, list(GAB)))
    assert r.status_code == 422 and r.json()["detail"].startswith("O cartão nº 42 não está cadastrado")


def test_arquivo_que_nao_e_imagem(cena):
    c = cena["c"]
    r = ler(c, b"isto nao e uma foto", "notas.txt", "text/plain")
    assert r.status_code == 422 and r.json()["detail"] == "O arquivo enviado não é uma imagem. Envie uma foto em JPEG ou PNG."
    assert ler(c, b"\xff\xd8 lixo", "f.jpg").status_code == 422
    import cv2
    import numpy as np
    ok, buf = cv2.imencode(".png", np.full((600, 800, 3), 255, np.uint8))
    r = ler(c, buf.tobytes(), "branca.png", "image/png")
    assert r.status_code == 422 and "marcas" in r.json()["detail"]


def test_correcao_manual_recalcula(cena):
    c = cena["c"]
    ct = do_aluno(cena["cartoes"], "Ana Souza")
    j = ler(c, foto(ct["numero"], list("ABCDEABCDA"))).json()
    assert j["nota"] == 9.0
    marcas = [q["marcada_impressa"] for q in sorted(j["questoes"], key=lambda q: q["posicao"])]
    marcas[9] = "E"
    r = c.patch(f"/api/correcoes/{j['id']}", json={"respostas": marcas})
    assert r.status_code == 200
    assert r.json()["nota"] == 10.0 and r.json()["editada"] is True
    assert c.patch(f"/api/correcoes/{j['id']}", json={"respostas": ["A"]}).status_code == 422
    marcas[0] = "Z"
    assert c.patch(f"/api/correcoes/{j['id']}", json={"respostas": marcas}).status_code == 422


def test_mudar_gabarito_recalcula_todas():
    c = apoio.usuario()
    t = apoio.turma(c)
    p = apoio.prova(c, t["id"], list(GAB))
    cs = apoio.cartoes(c, p["id"])
    ids = [ler(c, foto(x["numero"], list(GAB), semente=i)).json()["id"] for i, x in enumerate(cs[:2])]
    qs = [{"corretas": x} for x in GAB]
    qs[0] = {"corretas": "B"}
    qs[1] = {"corretas": "B", "peso": 3}
    r = c.patch(f"/api/provas/{p['id']}", json={"questoes": qs})
    assert r.status_code == 200 and r.json()["recalculadas"] == 2
    for i in ids:
        x = c.get(f"/api/correcoes/{i}").json()
        assert x["pontos"] == 11 and x["nota"] == analise.nota(11, 12, 10)
    # q1 continua B (aluno marcou A), q2 anulada vale pra todos: 9 de 10
    r = c.patch(f"/api/provas/{p['id']}", json={"questoes": qs[:1] + [{"corretas": "A", "anulada": True}] + qs[2:]})
    assert c.get(f"/api/correcoes/{ids[0]}").json()["nota"] == 9.0
    r = c.patch(f"/api/provas/{p['id']}", json={"valor": 5})
    assert c.get(f"/api/correcoes/{ids[1]}").json()["nota"] == 4.5
    # estrutura nao muda depois de corrigir
    r = c.patch(f"/api/provas/{p['id']}", json={"k": 4})
    assert r.status_code == 409
    assert c.patch(f"/api/provas/{p['id']}", json={"questoes": qs[:5]}).status_code == 409


def test_apagar_prova_apaga_arquivos():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p = apoio.prova(c, t["id"], list("ABCDE"))
    j = ler(c, foto(apoio.cartoes(c, p["id"])[0]["numero"], list("ABCDE"))).json()
    from app.banco import Correcao, Sessao
    with Sessao() as db:
        x = db.get(Correcao, j["id"])
        nomes = [x.foto, x.retificado]
    assert all(os.path.exists(config.PASTA_FOTOS / n) for n in nomes)
    assert c.delete(f"/api/provas/{p['id']}").status_code == 204
    assert not any(os.path.exists(config.PASTA_FOTOS / n) for n in nomes)
    assert c.get(f"/api/correcoes/{j['id']}").status_code == 404


# ---------- avisos

def test_avisos_dupla_branco_e_fraca():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p = apoio.prova(c, t["id"], list(GAB))
    ct = apoio.cartoes(c, p["id"])[0]
    marcas = list(GAB)
    marcas[6] = "BD"          # questao 7 com duas
    marcas[9] = ""           # questao 10 em branco
    j = ler(c, foto(ct["numero"], marcas, fracas=[(4, "C")])).json()
    q7 = j["questoes"][6]
    assert q7["estado"] == "dupla" and q7["pontos"] == 0
    assert j["nota"] == 8.0
    textos = [a["texto"] for a in j["avisos"]]
    assert "Questão 7: duas alternativas marcadas (B e D). Vale zero." in textos
    assert "Questão 10: em branco." in textos
    assert "Questão 5: marcação fraca ou incompleta na alternativa C. Confira." in textos
    assert j["duvidas"][0]["questao"] == 5 and j["duvidas"][0]["letra"] == "C"
    assert 0.25 <= j["duvidas"][0]["densidade"] <= 0.6
    assert c.get(j["imagem"]).status_code == 200

    # relatorio lista os avisos
    rel = c.get(f"/api/provas/{p['id']}/relatorio").json()
    assert rel["alunos"][0]["avisos"] == {"dupla": 1, "branco": 1, "duvidosa": 1, "tremida": 0}
    assert rel["alunos"][0]["correcao_id"] == j["id"]
    assert rel["avisos"]["dupla"] == 1 and rel["avisos"]["branco"] == 1 and rel["avisos"]["duvidosa"] == 1
    assert {(x["aluno"]["nome"], x["questao"]) for x in rel["avisos"]["lista"]} == {("Ana", 7), ("Ana", 10), ("Ana", 5)}
    assert "por_questao" in rel["resumo"]

    # conferir a questao 5 tira a duvida; corrigir a 7 a mao tira o aviso de dupla
    marcas2 = [q["marcada_impressa"] for q in j["questoes"]]
    marcas2[6] = "B"
    r = c.patch(f"/api/correcoes/{j['id']}", json={"respostas": marcas2, "conferidas": [5]}).json()
    assert [a["tipo"] for a in r["avisos"]] == ["branco"] and r["duvidas"] == [] and r["nota"] == 9.0
    assert c.get(f"/api/correcoes/{j['id']}").json()["avisos"] == r["avisos"]


def test_corrigir_a_mao_tira_a_duvida_da_questao():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p = apoio.prova(c, t["id"], list(GAB))
    ct = apoio.cartoes(c, p["id"])[0]
    marcas = list(GAB)
    marcas[2] = ""
    j = ler(c, foto(ct["numero"], marcas, fracas=[(2, "C"), (8, "A")])).json()
    assert {d["questao"] for d in j["duvidas"]} == {3, 9}
    m = list(j["questoes"][i]["marcada_impressa"] for i in range(10))
    m[2] = "C"
    r = c.patch(f"/api/correcoes/{j['id']}", json={"respostas": m}).json()
    assert [d["questao"] for d in r["duvidas"]] == [9] and r["nota"] == 10.0
    assert [a["tipo"] for a in r["avisos"]] == ["duvidosa"]


def test_aviso_na_versao_b_aponta_questao_original(monkeypatch):
    # sorteio fixo, senao a marca fraca cai cada vez num lugar e as vezes sai da faixa de duvida
    sorteio = analise.gerar_versoes
    monkeypatch.setattr(analise, "gerar_versoes", lambda *a, **k: sorteio(*a, **{**k, "semente": 12}))
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana", "Bruno"))
    original = list("ABCDEABCDEABCD")
    p = apoio.prova(c, t["id"], original, versoes=2, embaralhar=True)
    ct = do_aluno(apoio.cartoes(c, p["id"]), "Bruno")
    respostas = list(original)
    respostas[3] = "AE"         # questao 4 da prova original
    respostas[8] = ""           # questao 9
    marcas = impressas(p, "B", respostas)
    g = next(x for x in p["gabaritos"] if x["letra"] == "B")["questoes"]
    pos4 = next(x["posicao"] for x in g if x["questao"] == 4)
    pos11 = next(x for x in g if x["questao"] == 11)
    letra_fraca_impressa = next(l for l in "ABCDE" if l not in marcas[pos11["posicao"] - 1])
    original_da_fraca = pos11["alternativas"][p["letras"].index(letra_fraca_impressa)]
    assert pos4 != 4
    j = ler(c, foto(ct["numero"], marcas, semente=12, fracas=[(pos11["posicao"] - 1, letra_fraca_impressa)])).json()
    assert j["versao"] == "B"
    por_tipo = {a["tipo"]: a for a in j["avisos"]}
    assert por_tipo["dupla"]["questao"] == 4 and por_tipo["dupla"]["letras"] == "AE"
    assert por_tipo["dupla"]["texto"] == "Questão 4: duas alternativas marcadas (A e E). Vale zero."
    assert por_tipo["branco"]["questao"] == 9
    assert por_tipo["duvidosa"]["questao"] == 11 and por_tipo["duvidosa"]["letras"] == original_da_fraca
    assert j["duvidas"][0]["posicao"] == pos11["posicao"]


# ---------- relatorios e planilhas

def test_relatorios_batem_com_analise(cena):
    c, p, t = cena["c"], cena["p"], cena["t"]
    rel = c.get(f"/api/provas/{p['id']}/relatorio").json()
    cs = [x for x in c.get(f"/api/provas/{p['id']}/correcoes").json() if x["aluno"]]
    respostas = []
    for x in cs:
        respostas.append([q["marcada"] for q in c.get(f"/api/correcoes/{x['id']}").json()["questoes"]])
    qs = [{"corretas": g, "peso": 1.0, "anulada": False, "conteudo": ""} for g in GAB]
    assert rel["resumo"] == analise.resumo_prova(qs, "ABCDE", respostas, 10.0)
    corrigidos = {x["aluno"]["id"] for x in cs}
    for a in rel["alunos"]:
        if a["id"] in corrigidos:
            assert a["situacao"] == "corrigido" and a["nota"] is not None
        else:
            assert a["situacao"] == "falta corrigir" and a["nota"] is None

    rt = c.get(f"/api/turmas/{t['id']}/relatorio").json()
    assert rt["provas"][0]["media"] == rel["resumo"]["media"]
    a0 = t["alunos"][0]
    bol = c.get(f"/api/alunos/{a0['id']}/boletim").json()
    linha = next(x for x in rt["alunos"] if x["id"] == a0["id"])
    assert bol["provas"][0]["nota"] == linha["notas"][str(p["id"])]


def test_boletim_soma_conteudos():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p1 = apoio.prova(c, t["id"], [{"corretas": "A", "conteudo": "Frações"}, {"corretas": "B", "conteudo": "Geometria"}])
    p2 = apoio.prova(c, t["id"], [{"corretas": "C", "conteudo": "Frações", "peso": 2}, {"corretas": "D"}], valor=5)
    ler(c, foto(apoio.cartoes(c, p1["id"])[0]["numero"], ["A", "C"]))
    ler(c, foto(apoio.cartoes(c, p2["id"])[0]["numero"], ["E", "D"], semente=6))
    bol = c.get(f"/api/alunos/{t['alunos'][0]['id']}/boletim").json()
    assert [x["nota"] for x in bol["provas"]] == [5.0, analise.nota(1, 3, 5)]
    assert [x["nota_10"] for x in bol["provas"]] == [5.0, round(10 * analise.nota(1, 3, 5) / 5, 2)]
    fr = next(x for x in bol["por_conteudo"] if x["conteudo"] == "Frações")
    assert fr["pontos"] == 1 and fr["possivel"] == 3 and fr["aproveitamento"] == 33
    geo = next(x for x in bol["por_conteudo"] if x["conteudo"] == "Geometria")
    assert geo["pontos"] == 0 and geo["possivel"] == 1


def test_planilhas_abrem_com_as_notas(cena):
    c, p, t = cena["c"], cena["p"], cena["t"]
    ct = do_aluno(cena["cartoes"], "Carla Dias")
    nota = ler(c, foto(ct["numero"], list(GAB), semente=4)).json()["nota"]
    r = c.get(f"/api/provas/{p['id']}/notas.xlsx")
    assert r.status_code == 200 and "spreadsheetml" in r.headers["content-type"]
    ws = load_workbook(io.BytesIO(r.content)).active
    linhas = list(ws.iter_rows(values_only=True))
    assert linhas[0][:4] == ("Nº", "Nome", "Matrícula", "Nota (de 10)")
    carla = next(x for x in linhas if x[1] == "Carla Dias")
    assert carla[3] == nota and carla[5:] == tuple(GAB)
    r = c.get(f"/api/turmas/{t['id']}/notas.xlsx")
    linhas = list(load_workbook(io.BytesIO(r.content)).active.iter_rows(values_only=True))
    assert next(x for x in linhas if x[1] == "Carla Dias")[3] == nota


# ---------- portal

def test_portal_so_mostra_publicada_e_freia():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana", "Bruno"))
    p = apoio.prova(c, t["id"], list(GAB))
    ana = t["alunos"][0]
    ct = do_aluno(apoio.cartoes(c, p["id"]), "Ana")
    marcas = list(GAB)
    marcas[0] = "AB"
    j = ler(c, foto(ct["numero"], marcas, fracas=[(5, "B")])).json()
    anon = TestClient(app)
    r = anon.get(f"/api/portal/{ana['codigo']}")
    assert r.status_code == 200
    assert r.json() == {"aluno": {"nome": "Ana", "numero": 1}, "turma": "3º ano A", "provas": []}
    assert anon.get(f"/api/portal/{ana['codigo']}/correcoes/{j['id']}/cartao.jpg").status_code == 404

    assert c.post(f"/api/provas/{p['id']}/publicar").json()["publicada"] is True
    # outra prova publicada sem o cartao lido aparece como ainda nao corrigida
    p2 = apoio.prova(c, t["id"], list(GAB))
    assert c.post(f"/api/provas/{p2['id']}/publicar").status_code == 200
    r = anon.get(f"/api/portal/{ana['codigo'].lower()}").json()
    assert len(r["provas"]) == 2
    falta = next(x for x in r["provas"] if x["id"] == p2["id"])
    assert falta["corrigida"] is False and "nota" not in falta
    pr = next(x for x in r["provas"] if x["id"] == p["id"])
    assert pr["corrigida"] is True and pr["nota"] == 9.0 and len(pr["questoes"]) == 10
    # so dupla e branco, nada da marcacao fraca
    assert [a["tipo"] for a in pr["avisos"]] == ["dupla"]
    img = anon.get(pr["imagem"])
    assert img.status_code == 200 and img.content[:2] == b"\xff\xd8"
    # o codigo do bruno nao abre a correcao da ana
    bruno = t["alunos"][1]
    assert anon.get(f"/api/portal/{bruno['codigo']}/correcoes/{j['id']}/cartao.jpg").status_code == 404

    seguranca.freio_portal.limpar()
    for _ in range(seguranca.freio_portal.maximo):
        assert anon.get("/api/portal/ZZZZZZZZ").status_code == 404
    r = anon.get(f"/api/portal/{ana['codigo']}")
    assert r.status_code == 429 and "Muitas tentativas" in r.json()["detail"]
    seguranca.freio_portal.limpar()
    assert anon.get(f"/api/portal/{ana['codigo']}").status_code == 200
    # despublicar esconde de novo
    c.post(f"/api/provas/{p['id']}/publicar", json={"publicada": False})
    assert [x["id"] for x in anon.get(f"/api/portal/{ana['codigo']}").json()["provas"]] == [p2["id"]]


def test_apagar_turma_apaga_tudo():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p = apoio.prova(c, t["id"], list("ABCDE"))
    j = ler(c, foto(apoio.cartoes(c, p["id"])[0]["numero"], list("ABCDE"))).json()
    assert c.delete(f"/api/turmas/{t['id']}").status_code == 204
    assert c.get(f"/api/provas/{p['id']}").status_code == 404
    assert c.get(f"/api/correcoes/{j['id']}").status_code == 404
    assert TestClient(app).get(f"/api/portal/{t['alunos'][0]['codigo']}").status_code == 404


def test_previa_avisa_nome_repetido():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=["Ana Souza"])
    url = f"/api/turmas/{t['id']}/alunos?previa=1"
    r = c.post(url, json={"texto": "5 Maria Silva\n6 maria  SILVA\n7 Ana Souza\n8 João"})
    j = r.json()
    assert j["problemas"] == [] and len(j["alunos"]) == 4
    assert j["avisos"] == [{"linha": 2, "mensagem": "Mesmo nome da linha 1."},
                           {"linha": 3, "mensagem": "Já existe na turma com o número 1."}]
    # acento e maiuscula tambem
    j = c.post(url, json={"texto": "5 JOAO\n6 João"}).json()
    assert j["avisos"] == [{"linha": 2, "mensagem": "Mesmo nome da linha 1."}]
    # aviso nao impede a importacao
    r = c.post(url.replace("?previa=1", ""), json={"texto": "5 Maria\n6 Maria\n7 Ana Souza"})
    assert r.status_code == 201 and len(r.json()) == 3


def test_config_publica():
    from corretor import cartao
    r = TestClient(app).get("/api/config")
    assert r.status_code == 200
    j = r.json()
    assert j["cadastro_com_codigo"] is False
    assert j["alternativas"] == {"min": cartao.MIN_ALT, "max": cartao.MAX_ALT}
    assert j["questoes"]["min"] == cartao.MIN_Q
    assert j["questoes"]["max_por_alternativas"] == {
        str(k): cartao.maximo_questoes(k) for k in range(cartao.MIN_ALT, cartao.MAX_ALT + 1)}
    assert j["aprovacao"] == analise.APROVACAO
    assert j["faixa_duvida"] == [config.DUVIDA_MIN, config.DUVIDA_MAX]


def test_codigo_de_cadastro(monkeypatch):
    monkeypatch.setattr(config, "CODIGO_CADASTRO", "  segredo-123 ")
    c = TestClient(app)
    assert c.get("/api/config").json()["cadastro_com_codigo"] is True
    assert "segredo" not in c.get("/api/config").text
    corpo = {"nome": "Nova Pessoa", "email": "codigo1@escola.com", "senha": "senha-boa-123"}
    r = c.post("/api/conta", json=corpo)
    assert r.status_code == 403 and r.json()["detail"] == "Peça o código de cadastro a quem cuida do sistema."
    r = c.post("/api/conta", json=corpo | {"codigo": "errado"})
    assert r.status_code == 403 and r.json()["detail"] == "Código de cadastro errado."
    assert c.post("/api/conta", json=corpo | {"codigo": " segredo-123"}).status_code == 201
    monkeypatch.setattr(config, "CODIGO_CADASTRO", "")
    assert c.get("/api/config").json()["cadastro_com_codigo"] is False
    assert TestClient(app).post("/api/conta", json=corpo | {"email": "codigo2@escola.com"}).status_code == 201


def test_conferir_correcao():
    c = apoio.usuario()
    t = apoio.turma(c, nomes=("Ana",))
    p = apoio.prova(c, t["id"], list(GAB))
    ct = do_aluno(apoio.cartoes(c, p["id"]), "Ana")
    j = ler(c, foto(ct["numero"], list(GAB))).json()
    assert j["conferida"] is False
    r = c.patch(f"/api/correcoes/{j['id']}", json={"conferida": True}).json()
    assert r["conferida"] is True and r["nota"] == j["nota"]
    lista = c.get(f"/api/provas/{p['id']}/correcoes").json()
    assert lista[0]["conferida"] is True
    # leitura nova do mesmo cartao precisa ser conferida de novo
    j2 = ler(c, foto(ct["numero"], list(GAB), semente=7)).json()
    assert j2["id"] == j["id"] and j2["conferida"] is False


def test_asset_velho_e_inexistente(tmp_path, monkeypatch):
    from app import main
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<html></html>")
    (web / "assets" / "Tela-novo.js").write_text("export const a = 1")
    velhos = tmp_path / "velhos"
    velhos.mkdir()
    (velhos / "Tela-velho.js").write_text("export const a = 0")
    monkeypatch.setattr(main.config, "PASTA_WEB", web)
    monkeypatch.setattr(main, "ASSETS_VELHOS", velhos)
    pagina = main.pagina
    assert pagina("assets/Tela-novo.js").path.name == "Tela-novo.js"
    assert pagina("assets/Tela-velho.js").path.name == "Tela-velho.js"
    import pytest as _p
    from fastapi import HTTPException as _H
    with _p.raises(_H) as e:
        pagina("assets/Tela-sumiu.js")
    assert e.value.status_code == 404
    assert pagina("turmas/1").path.name == "index.html"
    (web / "slide").mkdir()
    (web / "slide" / "index.html").write_text("<html>slides</html>")
    assert pagina("slide").path.parent.name == "slide"
    assert pagina("slide/").path.parent.name == "slide"
    assert pagina("turmas/1").path.parent == web
    # deploy novo: copia os atuais pra pasta dos velhos
    main.guardar_assets()
    assert (velhos / "Tela-novo.js").exists()
