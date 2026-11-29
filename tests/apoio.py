"""o que os testes da api repetem: contas, turma com alunos, prova e foto simulada de um cartao"""
import itertools

import cv2
from fastapi.testclient import TestClient

from app.banco import criar_tabelas
from app.main import app
from corretor import cartao, simulador

criar_tabelas()
_seq = itertools.count(1)
SENHA = "senha-boa-123"


def usuario(nome="Professora Teste"):
    c = TestClient(app)
    c.email = f"prof{next(_seq)}@escola.com"
    r = c.post("/api/conta", json={"nome": nome, "email": c.email, "senha": SENHA})
    assert r.status_code == 201, r.text
    c.id = r.json()["id"]
    return c


def turma(c, nomes=("Ana Souza", "Bruno Lima", "Carla Dias"), nome="3º ano A", **kw):
    t = c.post("/api/turmas", json={"nome": nome, **kw})
    assert t.status_code == 201, t.text
    t = t.json()
    if nomes:
        r = c.post(f"/api/turmas/{t['id']}/alunos", json={"texto": "\n".join(f"{i + 1} {n}" for i, n in enumerate(nomes))})
        assert r.status_code == 201, r.text
    return c.get(f"/api/turmas/{t['id']}").json()


def prova(c, turma_id, questoes, **kw):
    qs = [q if isinstance(q, dict) else {"corretas": q} for q in questoes]
    r = c.post(f"/api/turmas/{turma_id}/provas", json={"titulo": "Prova 1", "data": "2026-11-20", "questoes": qs, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def cartoes(c, prova_id):
    r = c.get(f"/api/provas/{prova_id}/cartoes")
    assert r.status_code == 200, r.text
    return r.json()


def do_aluno(lista, nome):
    return next(x for x in lista if x["aluno"] and x["aluno"]["nome"] == nome)


def impressas(p, versao, originais):
    """respostas na ordem da prova original -> como o aluno marca no cartao daquela versao"""
    g = next(x for x in p["gabaritos"] if x["letra"] == versao)
    let = p["letras"]
    saida = []
    for linha in g["questoes"]:
        m = originais[linha["questao"] - 1]
        saida.append("".join(sorted(let[linha["alternativas"].index(x)] for x in m)))
    return saida


def gabarito_impresso(p, versao):
    g = next(x for x in p["gabaritos"] if x["letra"] == versao)
    return [linha["corretas"][0] if linha["corretas"] else "" for linha in g["questoes"]]


def foto(numero, marcas, k=5, semente=3, giro=0, fracas=(), n=None):
    """marcas na ordem impressa. fracas: [(posicao a partir de 0, letra)] pintadas de leve"""
    n = n or len(marcas)
    folha = simulador.desenhar_cartao(marcas, n=n, k=k, ident=numero)
    lay = cartao.Layout(n, k)
    for pos, letra in fracas:
        x, y = lay.bolinha_mm(pos, lay.letras.index(letra))
        s = 6.0
        # meia bolinha pintada (6 px no meio): da uns 0.42 de tinta, entre o aviso (0.35) e marcada (0.45)
        cv2.circle(folha, (int(round(x * s)), int(round(y * s))), 6, 25, -1, cv2.LINE_AA)
    img = simulador.fotografar(folha, semente=semente, giro=giro)
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    return buf.tobytes()


def ler(c, dados, nome="f.jpg", tipo="image/jpeg"):
    return c.post("/api/ler", files={"foto": (nome, dados, tipo)})
