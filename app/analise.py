"""correcao e contas dos relatorios. funcoes puras, nao sabem de banco nem de http.

uma questao e um dict: corretas ('A', ou 'AC' se aceita mais de uma), peso, anulada, conteudo.
respostas: uma string por questao ('' branco, 'B', 'BD' = marcou duas)"""
import random
import statistics

APROVACAO = 0.6          # fracao do valor da prova
FAIXAS = 5


# ---------- versoes

def gerar_versoes(n, k, quantas, embaralhar_alternativas=False, semente=None):
    """versao A e a prova como foi escrita. as outras embaralham a ordem das questoes
    (e, se pedir, das alternativas). cada versao: {ordem, alternativas}
      ordem[i] = questao original que aparece na posicao i do cartao
      alternativas[i][j] = alternativa original que aparece na posicao j da questao i (ou None)"""
    rnd = random.Random(semente)
    versoes = [{"ordem": list(range(n)), "alternativas": None}]
    for _ in range(1, quantas):
        ordem = list(range(n))
        if n > 1:
            while ordem == list(range(n)):
                rnd.shuffle(ordem)
        alt = None
        if embaralhar_alternativas:
            alt = []
            for _ in range(n):
                p = list(range(k))
                rnd.shuffle(p)
                alt.append(p)
        versoes.append({"ordem": ordem, "alternativas": alt})
    return versoes


def para_original(impressas, versao, letras):
    """respostas na ordem do cartao da versao -> na ordem da prova original"""
    ordem, alt = versao["ordem"], versao.get("alternativas")
    orig = [""] * len(ordem)
    for i, marc in enumerate(impressas):
        if alt:
            marc = "".join(sorted(letras[alt[i][letras.index(c)]] for c in marc))
        orig[ordem[i]] = marc
    return orig


def para_impressa(questoes, versao, letras):
    """gabarito visto no cartao da versao: corretas de cada posicao impressa"""
    ordem, alt = versao["ordem"], versao.get("alternativas")
    saida = []
    for i, q in enumerate(ordem):
        c = questoes[q]["corretas"]
        if alt:
            c = "".join(sorted(letras[alt[i].index(letras.index(x))] for x in c))
        saida.append(dict(questoes[q], corretas=c))
    return saida


# ---------- correcao

def avaliar(respostas, questoes):
    """-> (lista por questao, pontos). anulada vale o peso pra todo mundo"""
    saida, pontos = [], 0.0
    for i, q in enumerate(questoes):
        m = respostas[i] if i < len(respostas) else ""
        peso = float(q.get("peso", 1))
        if q.get("anulada"):
            estado, ganho = "anulada", peso
        elif not m:
            estado, ganho = "branco", 0.0
        elif len(m) > 1:
            estado, ganho = "dupla", 0.0
        elif m in q["corretas"]:
            estado, ganho = "certa", peso
        else:
            estado, ganho = "errada", 0.0
        pontos += ganho
        saida.append({"numero": i + 1, "marcada": m, "estado": estado, "corretas": q["corretas"],
                      "peso": peso, "pontos": ganho})
    return saida, pontos


def peso_total(questoes):
    return sum(float(q.get("peso", 1)) for q in questoes)


def nota(pontos, total_pesos, valor=10.0):
    return round(valor * pontos / total_pesos, 2) if total_pesos else 0.0


def acertos(avaliacao):
    return sum(q["estado"] in ("certa", "anulada") for q in avaliacao)


def por_conteudo(avaliacao, questoes):
    """{conteudo: [pontos, possivel]} so das questoes que tem conteudo"""
    d = {}
    for a, q in zip(avaliacao, questoes):
        c = (q.get("conteudo") or "").strip()
        if not c:
            continue
        p = d.setdefault(c, [0.0, 0.0])
        p[0] += a["pontos"]
        p[1] += a["peso"]
    return d


# ---------- relatorio da prova

def _media(v):
    return round(statistics.fmean(v), 2) if v else None


def percentual_aprovados(notas, valor=10.0):
    """% (inteiro) das notas que chegam na aprovacao, None sem nota"""
    notas = [x for x in notas if x is not None]
    return round(100 * sum(x >= APROVACAO * valor for x in notas) / len(notas)) if notas else None


def resumo_prova(questoes, letras, lista_respostas, valor=10.0):
    """lista_respostas: respostas (na ordem original) de cada aluno corrigido"""
    n = len(lista_respostas)
    tot = peso_total(questoes)
    avals = [avaliar(r, questoes) for r in lista_respostas]
    notas = [nota(p, tot, valor) for _, p in avals]

    por_questao = []
    for i, q in enumerate(questoes):
        marcas = {a: 0 for a in letras} | {"branco": 0, "dupla": 0}
        certas = 0
        for r, (av, _) in zip(lista_respostas, avals):
            m = r[i] if i < len(r) else ""
            if not m:
                marcas["branco"] += 1
            elif len(m) > 1:
                marcas["dupla"] += 1
            elif m in marcas:
                marcas[m] += 1
            certas += av[i]["estado"] == "certa"
        por_questao.append({"numero": i + 1, "corretas": q["corretas"], "peso": float(q.get("peso", 1)),
                            "anulada": bool(q.get("anulada")), "conteudo": q.get("conteudo") or "",
                            "marcas": marcas, "acerto": round(100 * certas / n) if n else None})

    conteudos = {}
    for av, _ in avals:
        for c, (p, poss) in por_conteudo(av, questoes).items():
            t = conteudos.setdefault(c, [0.0, 0.0])
            t[0] += p
            t[1] += poss
    por_cont = [{"conteudo": c, "aproveitamento": round(100 * p / poss) if poss else None}
                for c, (p, poss) in sorted(conteudos.items())]

    hist = []
    for f in range(FAIXAS):
        a, b = valor * f / FAIXAS, valor * (f + 1) / FAIXAS
        ultimo = f == FAIXAS - 1
        hist.append({"de": round(a, 2), "ate": round(b, 2),
                     "n": sum(1 for x in notas if a <= x < b or (ultimo and x == b))})
    return {
        "corrigidos": n,
        "valor": valor,
        "media": _media(notas),
        "mediana": round(statistics.median(notas), 2) if n else None,
        "maior": max(notas) if n else None,
        "menor": min(notas) if n else None,
        "desvio": round(statistics.pstdev(notas), 2) if n else None,
        "aprovados": percentual_aprovados(notas, valor),
        "histograma": hist,
        "por_questao": por_questao,
        "por_conteudo": por_cont,
    }


# ---------- avisos de preenchimento

_QUANTAS = {2: "duas", 3: "três", 4: "quatro", 5: "cinco", 6: "seis", 7: "sete", 8: "oito", 9: "nove", 10: "dez"}


def _lista_letras(letras):
    letras = list(letras)
    return letras[0] if len(letras) == 1 else ", ".join(letras[:-1]) + " e " + letras[-1]


def avisos(avaliacao, duvidosas=(), tremida=False):
    """avaliacao: saida do avaliar. duvidosas: [{questao (1, 2...), letra}] marcacoes fracas.
    -> [{tipo, questao, letras, texto}] na ordem das questoes; anulada nao gera aviso"""
    fracas = {}
    for d in duvidosas:
        fracas.setdefault(int(d["questao"]), set()).add(d["letra"])
    saida = []
    for a in avaliacao:
        q = a["numero"]
        if a["estado"] == "anulada":
            continue
        if a["estado"] == "dupla":
            m = a["marcada"]
            saida.append({"tipo": "dupla", "questao": q, "letras": m,
                          "texto": f"Questão {q}: {_QUANTAS.get(len(m), len(m))} alternativas marcadas "
                                   f"({_lista_letras(m)}). Vale zero."})
        elif a["estado"] == "branco":
            saida.append({"tipo": "branco", "questao": q, "letras": "", "texto": f"Questão {q}: em branco."})
        if q in fracas:
            le = "".join(sorted(fracas[q]))
            alt = "na alternativa" if len(le) == 1 else "nas alternativas"
            saida.append({"tipo": "duvidosa", "questao": q, "letras": le,
                          "texto": f"Questão {q}: marcação fraca ou incompleta {alt} {_lista_letras(le)}. Confira."})
    if tremida:
        saida.append({"tipo": "tremida", "questao": None, "letras": "",
                      "texto": "Foto tremida ou fora de foco. Confira a leitura."})
    return saida
