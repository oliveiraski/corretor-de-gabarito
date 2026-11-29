"""carrega no banco o lote de cartoes impresso (app/demo.py) pra conta de demonstracao.
uso: DEMO_EMAIL=... DEMO_SENHA=... python -m app.carga_demo [--simuladas]"""
import datetime
import os
import random
import sys

import cv2
import numpy as np
from sqlalchemy import select

from corretor import cartao as modelo_cartao
from corretor import processar, simulador

from . import analise, demo, seguranca, servico
from .banco import Aluno, Cartao, Prova, Questao, Sessao, Turma, Usuario, Versao, criar_tabelas
from .rotas.provas import validar

SEMENTE_VERSOES = 2026
SEMENTE_SIM = 77
RAIO_FRACA = 6      # em px a 6 px/mm, meia bolinha: uns 0.42, na faixa de duvida
TITULO_SIM = "Português — Prova 1"
TEMAS = ["Interpretação", "Gramática", "Ortografia", "Interpretação"]


class ErroCarga(Exception):
    pass


def _questoes(n, k, temas=None):
    # gabarito em rodizio, o professor troca depois pela tela
    let = modelo_cartao.LETRAS[:k]
    qs = [{"corretas": let[i % k], "peso": 1.0, "conteudo": temas[i % len(temas)] if temas else "", "anulada": False}
          for i in range(n)]
    return validar(n, k, qs)


def _nova_prova(db, turma, titulo, n, k, versoes, temas=None):
    p = Prova(turma_id=turma.id, titulo=titulo, data=datetime.date.today(), valor=10.0, k=k, n_versoes=versoes,
              embaralhar=False, publicada=False)
    for i, q in enumerate(_questoes(n, k, temas)):
        p.questoes.append(Questao(ordem=i, **q))
    # mesmo formato do criar_versoes da rota, mas com semente fixa
    for i, v in enumerate(analise.gerar_versoes(n, k, versoes, False, SEMENTE_VERSOES)):
        p.versoes.append(Versao(letra="ABCDEFGHIJ"[i], ordem=v["ordem"], alternativas=v["alternativas"]))
    db.add(p)
    db.flush()
    return p


def _usuario(db, email, senha, nome, res):
    u = db.scalar(select(Usuario).where(Usuario.email == email))
    if u is None:
        u = Usuario(nome=nome, email=email, senha_hash=seguranca.hash_senha(senha))
        db.add(u)
        db.flush()
        res["usuario"] = "criada"
    else:
        res["usuario"] = "já existia, senha mantida"
    return u


def _turma(db, u, res):
    t = db.scalar(select(Turma).where(Turma.dono_id == u.id, Turma.nome == demo.TURMA))
    if t is None:
        t = Turma(dono_id=u.id, nome=demo.TURMA)
        db.add(t)
        db.flush()
        res["turma"] = "criada"
    else:
        res["turma"] = "já existia"
    por_num = {a.numero: a for a in t.alunos}
    for num, nome, cod in demo.ALUNOS:
        a = por_num.get(num)
        if a is None:
            outro = db.scalar(select(Aluno).where(Aluno.codigo == cod))
            if outro is not None:
                raise ErroCarga(f"o código {cod} do portal já é de outro aluno ({outro.nome}). nada foi alterado.")
            db.add(Aluno(turma_id=t.id, numero=num, nome=nome, codigo=cod))
            res["alunos_novos"] += 1
        elif a.codigo != cod:
            raise ErroCarga(f"o aluno {num} da turma já existe com o código {a.codigo} (esperado {cod}). "
                            "nada foi alterado.")
        else:
            res["alunos_ja"] += 1
    db.flush()
    db.refresh(t)
    return t


def _lote(db, t, res):
    alunos = {a.numero: a for a in t.alunos}
    for d in demo.PROVAS:
        p = next((x for x in t.provas if x.titulo == d["titulo"]), None)
        if p is None:
            p = _nova_prova(db, t, d["titulo"], d["n"], d["k"], d["versoes"])
            db.refresh(p)
            res["provas_novas"] += 1
        else:
            res["provas_ja"] += 1
        # publicar nao trava a edicao do gabarito (mudar_prova nao olha isso), entao publica
        p.publicada = True
        versoes = {v.letra: v for v in p.versoes}
        for num, num_aluno, letra in d["cartoes"]:
            a = alunos[num_aluno]
            c = db.get(Cartao, num)
            if c is not None:
                if c.prova_id != p.id or c.aluno_id != a.id or c.versao.letra != letra:
                    raise ErroCarga(f"o cartão {num} já está em uso por outra prova ou outro aluno. "
                                    "nada foi alterado.")
                res["cartoes_ja"] += 1
                continue
            outro = next((x for x in p.cartoes if x.aluno_id == a.id), None)
            if outro is not None:
                raise ErroCarga(f"o aluno {a.numero} já tem o cartão {outro.numero} na prova '{p.titulo}'. "
                                "nada foi alterado.")
            db.add(Cartao(numero=num, prova_id=p.id, versao_id=versoes[letra].id, aluno_id=a.id))
            db.flush()
            db.refresh(p)
            res["cartoes_novos"] += 1


# ---------- correcoes simuladas

def _marcas(n, k, rnd):
    """respostas de 13 alunos: 3 fortes, 7 medios, 3 fracos, em ordem aleatoria com semente"""
    let = modelo_cartao.LETRAS[:k]
    gab = [let[i % k] for i in range(n)]
    perfis = [0.93, 0.9, 0.87, 0.7, 0.65, 0.6, 0.55, 0.7, 0.62, 0.58, 0.35, 0.3, 0.4]
    rnd.shuffle(perfis)
    return [[gab[i] if rnd.random() < pc else rnd.choice([x for x in let if x != gab[i]]) for i in range(n)]
            for pc in perfis]


def _outra(letra, *evitar):
    return next(x for x in "BCDE" if x != letra and x not in evitar)


def _foto(numero, marcas, k, semente, fracas=()):
    n = len(marcas)
    folha = simulador.desenhar_cartao(marcas, n=n, k=k, ident=numero)
    lay = modelo_cartao.Layout(n, k)
    for pos, letra in fracas:
        x, y = lay.bolinha_mm(pos, lay.letras.index(letra))
        cv2.circle(folha, (int(round(x * 6.0)), int(round(y * 6.0))), RAIO_FRACA, 25, -1, cv2.LINE_AA)
    img = simulador.fotografar(folha, semente=semente)
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    return cv2.imdecode(np.frombuffer(buf.tobytes(), np.uint8), cv2.IMREAD_COLOR)


def _simuladas(db, t, res):
    if any(p.titulo == TITULO_SIM for p in t.provas):
        res["sim"] = "já existia, nada gerado"
        return
    n, k = 15, 5
    p = _nova_prova(db, t, TITULO_SIM, n, k, 1, temas=TEMAS)
    p.publicada = True
    db.commit()
    db.refresh(p)
    servico.garantir_cartoes(db, p)      # numeros a partir de 10000, como a aplicacao faz
    db.refresh(p)
    cartoes = {c.aluno.numero: c for c in p.cartoes}
    marcas = _marcas(n, k, random.Random(SEMENTE_SIM))
    fracas = {}
    for i, m in enumerate(marcas):
        if i in (2, 8):
            q = 3 if i == 2 else 8
            m[q] = "".join(sorted({m[q], _outra(m[q])}))      # marcou duas
        if i in (1, 5, 9):
            m[(4, 10, 1)[(1, 5, 9).index(i)]] = ""             # em branco
        if i == 11:
            fracas[i] = [(6, _outra(m[6]))]                    # marcacao fraca noutra bolinha
    # alunos 1 a 13 corrigidos, 14 e 15 ficam faltando
    for i, m in enumerate(marcas):
        ct = cartoes[i + 1]
        bgr = _foto(ct.numero, m, k, 100 + i, fracas.get(i, ()))
        try:
            lido = processar(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        except Exception as e:
            db.rollback()
            raise ErroCarga(f"falhou ao ler o cartão simulado {ct.numero}: {e}")
        servico.montar_correcao(db, ct, bgr, lido)
        db.commit()
        res["correcoes"] += 1
    res["sim"] = "criada"


def carregar(email, senha, nome, simuladas=False):
    res = {"alunos_novos": 0, "alunos_ja": 0, "provas_novas": 0, "provas_ja": 0, "cartoes_novos": 0,
           "cartoes_ja": 0, "correcoes": 0, "sim": None}
    criar_tabelas()
    with Sessao() as db:
        try:
            u = _usuario(db, email, senha, nome, res)
            t = _turma(db, u, res)
            _lote(db, t, res)
            db.commit()
        except Exception:
            db.rollback()
            raise
        res["email"], res["turma_nome"] = u.email, t.nome
        if simuladas:
            _simuladas(db, t, res)
    return res


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if [a for a in argv if a != "--simuladas"]:
        print("uso: python -m app.carga_demo [--simuladas]  (DEMO_EMAIL, DEMO_SENHA e DEMO_NOME vêm do ambiente)")
        return 1
    email = os.environ.get("DEMO_EMAIL", "").strip().lower()
    senha = os.environ.get("DEMO_SENHA", "")
    nome = os.environ.get("DEMO_NOME", "").strip() or "Professor Demonstração"
    if not email or not senha:
        print("defina DEMO_EMAIL e DEMO_SENHA no ambiente.")
        return 1
    try:
        r = carregar(email, senha, nome, "--simuladas" in argv)
    except ErroCarga as e:
        print("erro:", e)
        return 1
    print(f"conta: {r['email']} ({r['usuario']})")
    print(f"turma: {r['turma_nome']} ({r['turma']}), alunos: {r['alunos_novos']} novos, {r['alunos_ja']} já existiam")
    print(f"provas: {r['provas_novas']} novas, {r['provas_ja']} já existiam")
    print(f"cartões do lote: {r['cartoes_novos']} novos, {r['cartoes_ja']} já existiam")
    if "--simuladas" in argv:
        print(f"simuladas '{TITULO_SIM}': {r['sim']}, correções novas: {r['correcoes']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
