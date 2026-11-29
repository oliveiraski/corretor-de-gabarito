"""passa uma pasta de fotos reais de cartoes pelo pipeline e ajuda a calibrar os limiares.
so mede e sugere, nao muda nada em corretor/ nem em app/.

uso (da raiz): python -m ferramentas.avaliar_fotos <pasta> [--gabarito marcado.csv] [--saida pasta]
gabarito: csv com ; e colunas arquivo;marcas  (marcas como A,B,AE,,C - vazio = em branco, # = comentario)
"""
import argparse
import csv
import statistics
import sys
from pathlib import Path

import cv2
import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

from app import config  # noqa: E402
from app.desenho import anotar_cartao  # noqa: E402
from corretor import filtros, leitura, pipeline  # noqa: E402

FORMATOS = {".jpg", ".jpeg", ".png"}
TAUS = [round(0.20 + 0.01 * i, 2) for i in range(51)]
SAIDA_PADRAO = "dados/avaliacao"


class ErroUso(Exception):
    pass


class Parser(argparse.ArgumentParser):
    def error(self, msg):
        raise ErroUso(msg)


# ---------- entrada

def listar_fotos(pasta):
    todos = sorted((p for p in pasta.iterdir() if p.is_file()), key=lambda p: p.name.lower())
    fotos = [p for p in todos if p.suffix.lower() in FORMATOS]
    ignorados = [p for p in todos if p.suffix.lower() not in FORMATOS]
    return fotos, ignorados


def abrir(caminho):
    """rgb uint8 ou None. o imdecode ja aplica a orientacao do exif"""
    dados = np.fromfile(str(caminho), dtype=np.uint8)
    img = cv2.imdecode(dados, cv2.IMREAD_COLOR)
    if img is None:
        return None
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def ler_gabarito(caminho):
    """{arquivo: [marcas por questao]}. levanta ErroUso com a linha do problema"""
    try:
        texto = Path(caminho).read_text(encoding="utf-8-sig")
    except OSError as e:
        raise ErroUso(f"nao consegui abrir o gabarito: {e}")
    saida = {}
    primeira = True
    for num, bruta in enumerate(texto.splitlines(), 1):
        linha = bruta.strip()
        if not linha or linha.startswith("#"):
            continue
        partes = linha.split(";")
        if len(partes) != 2:
            raise ErroUso(f"{caminho}, linha {num}: esperava arquivo;marcas e veio '{linha}'")
        arq, marcas = partes[0].strip(), partes[1].strip()
        if primeira and arq.lower() == "arquivo":
            primeira = False
            continue
        primeira = False
        if not arq:
            raise ErroUso(f"{caminho}, linha {num}: nome do arquivo vazio")
        if arq in saida:
            raise ErroUso(f"{caminho}, linha {num}: '{arq}' aparece duas vezes")
        itens = [m.strip().upper() for m in marcas.split(",")]
        for it in itens:
            if it and not (it.isascii() and it.isalpha()):
                raise ErroUso(f"{caminho}, linha {num}: marca invalida '{it}' (use letras, ex.: A,B,AE,,C)")
        saida[arq] = ["".join(sorted(set(it))) for it in itens]
    return saida


# ---------- leitura de cada foto

def nitidez_da_foto(rgb):
    """mesma conta do pipeline, pra foto que falhou antes de chegar la"""
    try:
        pequena, _ = filtros.reduzir(rgb, pipeline.LADO_MAX)
        return float(filtros.nitidez(filtros.cinza(pequena)))
    except Exception:
        return None


def processar_foto(caminho):
    d = {"arquivo": caminho.name, "caminho": caminho, "larg": 0, "alt": 0, "res": None, "rgb": None,
         "msg": "ok", "nit": None, "tremida": False, "tempo": None, "ident": None, "n": None, "k": None,
         "respostas": None, "dens": None, "duvidas": 0, "folga": None}
    rgb = abrir(caminho)
    if rgb is None:
        d["msg"] = "nao deu pra abrir a imagem"
        return d
    d["rgb"] = rgb
    d["alt"], d["larg"] = rgb.shape[:2]
    try:
        res = pipeline.processar(rgb)
    except pipeline.ErroCartao as e:
        d["msg"] = str(e)
        d["nit"] = nitidez_da_foto(rgb)
        return d
    except Exception as e:      # foto estranha nao pode derrubar o lote
        d["msg"] = f"erro inesperado: {type(e).__name__}: {e}"
        return d
    dens = res.densidades
    d.update(res=res, nit=float(res.nitidez), tremida=bool(res.tremida), tempo=sum(res.tempos.values()),
             ident=res.ident, n=res.layout.n, k=res.layout.k, respostas=res.respostas, dens=dens,
             duvidas=int(((dens >= config.DUVIDA_MIN) & (dens <= config.DUVIDA_MAX)).sum()),
             folga=float(np.abs(dens - leitura.TAU).min()))
    return d


def compactas(respostas):
    return " ".join(r if r else "-" for r in respostas)


# ---------- gabarito

def comparar(d, marcas):
    """liga o gabarito a foto. d['marcado'] = matriz (n, k) bool e d['erros'] = lista de questoes diferentes.
    se o gabarito nao bate com o cartao, d['gab_erro'] diz o motivo e a foto fica fora das contas"""
    d["marcado"], d["erros"], d["gab_erro"] = None, [], None
    if d["res"] is None:
        return
    lay = d["res"].layout
    if len(marcas) != lay.n:
        d["gab_erro"] = f"gabarito tem {len(marcas)} marcas e o cartao lido tem {lay.n} questoes"
        return
    letras = lay.letras
    m = np.zeros((lay.n, lay.k), bool)
    for i, txt in enumerate(marcas):
        for c in txt:
            if c not in letras:
                d["gab_erro"] = f"questao {i + 1}: letra {c} nao existe num cartao com {lay.k} alternativas"
                return
            m[i, letras.index(c)] = True
    d["marcado"] = m
    lidas = d["dens"] >= leitura.TAU
    for i in np.flatnonzero((lidas != m).any(axis=1)):
        marc = "".join(letras[j] for j in np.flatnonzero(m[i]))
        d["erros"].append({"questao": int(i) + 1, "marcado": marc, "lido": d["respostas"][i],
                           "dens": d["dens"][i].tolist()})


def varredura(com_gab):
    """erros por valor de tau, sem reprocessar: refaz dens >= tau"""
    erros = {}
    for tau in TAUS:
        tot = 0
        for d in com_gab:
            tot += int(((d["dens"] >= tau) != d["marcado"]).any(axis=1).sum())
        erros[tau] = tot
    return erros


def faixa_minima(erros):
    """maior sequencia seguida de taus com o menor erro (empate: a que tem o tau atual, depois a primeira)"""
    menor = min(erros.values())
    blocos, atual = [], []
    for t in TAUS:
        if erros[t] == menor:
            atual.append(t)
        elif atual:
            blocos.append(atual)
            atual = []
    if atual:
        blocos.append(atual)
    blocos.sort(key=lambda b: (-len(b), leitura.TAU not in b))
    return menor, blocos[0]


def percentis(v):
    p = np.percentile(v, [1, 5, 50, 95, 99])
    return {"min": float(np.min(v)), "p1": p[0], "p5": p[1], "p50": p[2], "p95": p[3], "p99": p[4],
            "max": float(np.max(v))}


def histograma(v, largura=40):
    cont, _ = np.histogram(v, bins=20, range=(0.0, 1.0))
    topo = max(int(cont.max()), 1)
    linhas = []
    for i, c in enumerate(cont):
        barra = "#" * (max(1, int(round(largura * c / topo))) if c else 0)
        linhas.append(f"  {i * 0.05:.2f}-{(i + 1) * 0.05:.2f} | {barra} {c}")
    return linhas


# ---------- saida

def tabela(linhas, cabecalho):
    cols = list(zip(*([cabecalho] + linhas)))
    larg = [max(len(str(c)) for c in col) for col in cols]
    out = []
    for lin in [cabecalho] + linhas:
        out.append("  ".join(str(c).ljust(w) for c, w in zip(lin, larg)).rstrip())
    out.insert(1, "  ".join("-" * w for w in larg))
    return out


def fmt(v, casas=3):
    return "-" if v is None else f"{v:.{casas}f}"


def linha_tabela(d):
    ok = d["res"] is not None
    msg = d["msg"] if len(d["msg"]) <= 60 else d["msg"][:57] + "..."
    nit = "-" if d["nit"] is None else f"{d['nit']:.0f}" + (" tremida" if d["tremida"] else "")
    return [d["arquivo"], f"{d['larg']}x{d['alt']}" if d["larg"] else "-", msg if not ok else "ok",
            str(d["ident"]) if ok else "-", f"{d['n']}x{d['k']}" if ok else "-", nit,
            fmt(d["tempo"], 2) + "s" if ok else "-", str(d["duvidas"]) if ok else "-",
            fmt(d["folga"], 3) if ok else "-", compactas(d["respostas"]) if ok else ""]


CAB = ["arquivo", "pixels", "resultado", "cartao", "n x k", "nitidez", "tempo", "duvida", "folga", "respostas"]


def resumo_sem_gabarito(dados, p):
    lidas = [d for d in dados if d["res"] is not None]
    falhas = [d for d in dados if d["res"] is None]
    p("")
    p("== resumo ==")
    p(f"fotos: {len(dados)}  lidas: {len(lidas)}  falharam: {len(falhas)}")
    motivos = {}
    for d in falhas:
        motivos.setdefault(d["msg"], []).append(d["arquivo"])
    for m, arqs in motivos.items():
        p(f"  falha ({len(arqs)}): {m}  [{', '.join(arqs)}]")
    nits = [d["nit"] for d in lidas]
    if nits:
        p(f"nitidez das lidas: minima {min(nits):.0f}, mediana {statistics.median(nits):.0f} "
          f"(NITIDEZ_MIN atual {pipeline.NITIDEZ_MIN:.0f}, tremidas: {sum(d['tremida'] for d in lidas)})")
        p(f"folga minima: {min(d['folga'] for d in lidas):.3f}  (distancia de TAU={leitura.TAU})")
        arriscadas = sorted(lidas, key=lambda d: d["folga"])[:5]
        p("")
        p("fotos mais arriscadas (menor folga):")
        for d in arriscadas:
            p(f"  {d['arquivo']:<30} folga {d['folga']:.3f}  duvidas {d['duvidas']}")


def parte_gabarito(dados, gab, p):
    p("")
    p("== gabarito ==")
    for nome in gab:
        if nome not in {d["arquivo"] for d in dados}:
            p(f"aviso: '{nome}' esta no gabarito mas nao tem foto na pasta")
    com = [d for d in dados if d["arquivo"] in gab]
    for d in com:
        comparar(d, gab[d["arquivo"]])
    sem = [d["arquivo"] for d in dados if d["arquivo"] not in gab]
    if sem:
        p(f"sem linha no gabarito (so entram na tabela): {', '.join(sem)}")
    uteis = [d for d in com if d["marcado"] is not None]
    for d in com:
        if d["res"] is None:
            p(f"{d['arquivo']}: nao leu ({d['msg']})")
        elif d["gab_erro"]:
            p(f"{d['arquivo']}: gabarito nao bate, fora das contas ({d['gab_erro']})")
        elif d["erros"]:
            p(f"{d['arquivo']}: {len(d['erros'])} questoes lidas diferente")
            for e in d["erros"]:
                dens = " ".join(f"{x:.2f}" for x in e["dens"])
                p(f"    q{e['questao']}: marcado '{e['marcado'] or '-'}' lido '{e['lido'] or '-'}'  dens [{dens}]")
        else:
            p(f"{d['arquivo']}: sem erro")
    if not uteis:
        p("nenhuma foto com gabarito foi lida, nao da pra calibrar")
        return
    sem_erro = sum(1 for d in uteis if not d["erros"])
    quest = sum(d["n"] for d in uteis)
    erradas = sum(len(d["erros"]) for d in uteis)
    p("")
    p(f"fotos lidas sem nenhum erro: {sem_erro} de {len(com)} com gabarito")
    p(f"questoes certas: {quest - erradas} de {quest}")

    # varredura de tau
    erros = varredura(uteis)
    menor, faixa = faixa_minima(erros)
    sug = round((faixa[0] + faixa[-1]) / 2, 3)
    p("")
    p(f"== varredura de TAU (0.20 a 0.70) ==  atual: {leitura.TAU}")
    cel = [f"{t:.2f}:{erros[t]}" for t in TAUS]
    for i in range(0, len(cel), 10):
        p("  " + "  ".join(cel[i:i + 10]))
    p(f"menor numero de erros: {menor}, com TAU de {faixa[0]:.2f} a {faixa[-1]:.2f}")
    p(f"TAU sugerido (meio da faixa): {sug:.3f}   atual {leitura.TAU}: {erros[round(leitura.TAU, 2)]} erros, "
      f"na faixa? {'sim' if faixa[0] <= leitura.TAU <= faixa[-1] else 'nao'}")

    # grupos
    marc = np.concatenate([d["dens"][d["marcado"]] for d in uteis])
    nao = np.concatenate([d["dens"][~d["marcado"]] for d in uteis])
    p("")
    p("== densidades por grupo (pelo gabarito) ==")
    for nome, v in (("marcadas", marc), ("nao marcadas", nao)):
        if len(v) == 0:
            p(f"{nome}: nenhuma bolinha")
            continue
        s = percentis(v)
        p(f"{nome} ({len(v)}): min {s['min']:.3f}  p1 {s['p1']:.3f}  p5 {s['p5']:.3f}  mediana {s['p50']:.3f}  "
          f"p95 {s['p95']:.3f}  p99 {s['p99']:.3f}  max {s['max']:.3f}")
    for nome, v in (("marcadas", marc), ("nao marcadas", nao)):
        if len(v):
            p(f"histograma, {nome}:")
            for lin in histograma(v):
                p(lin)
    if len(marc) and len(nao):
        if marc.min() <= nao.max():
            qtd = int((nao >= marc.min()).sum()) + int((marc <= nao.max()).sum())
            p(f"os grupos se sobrepoem: marcadas a partir de {marc.min():.3f}, nao marcadas ate {nao.max():.3f} "
              f"({qtd} bolinhas na zona comum)")
        else:
            p(f"os grupos nao se sobrepoem: vao de {nao.max():.3f} (maior nao marcada) a {marc.min():.3f} "
              f"(menor marcada), largura {marc.min() - nao.max():.3f}")

    # faixa de duvida
    if len(nao):
        dmin = round(float(np.percentile(nao, 99)) + 0.02, 2)
        dmax = round(sug + 0.05, 2)
        p("")
        p("== faixa de duvida ==")
        p(f"atual: DUVIDA_MIN={config.DUVIDA_MIN} DUVIDA_MAX={config.DUVIDA_MAX}")
        p(f"sugerida: DUVIDA_MIN={dmin:.2f} (p99 das nao marcadas + 0.02)  DUVIDA_MAX={dmax:.2f} (TAU sugerido + 0.05)")
        for nome, a, b, tau in (("atual", config.DUVIDA_MIN, config.DUVIDA_MAX, leitura.TAU),
                                ("sugerida", dmin, dmax, sug)):
            na_faixa = falsos = 0
            for d in uteis:
                f = (d["dens"] >= a) & (d["dens"] <= b)
                errada = (d["dens"] >= tau) != d["marcado"]
                na_faixa += int(f.sum())
                falsos += int((f & ~errada).sum())
            p(f"  faixa {nome}: {na_faixa} bolinhas, {falsos} alarmes falsos (leitura estava certa), "
              f"{na_faixa - falsos} pegam erro de leitura com TAU {tau}")

    # nitidez
    p("")
    p("== nitidez ==")
    boas = [d["nit"] for d in uteis if not d["erros"] and d["nit"] is not None]
    ruins = [d["nit"] for d in com if d["nit"] is not None and (d["res"] is None or d["erros"])]
    p(f"leram certo ({len(boas)}): {', '.join(f'{v:.0f}' for v in sorted(boas)) or '-'}")
    p(f"erraram ou falharam ({len(ruins)}): {', '.join(f'{v:.0f}' for v in sorted(ruins)) or '-'}")
    p(f"NITIDEZ_MIN atual: {pipeline.NITIDEZ_MIN:.0f}")
    if not boas:
        p("sem foto boa pra comparar, nao sugiro valor")
    elif not ruins:
        p(f"nenhuma foto ruim: so da pra dizer que {min(boas):.0f} (a menor das boas) ainda leu certo, "
          f"entao NITIDEZ_MIN nao deve passar disso. precisa de foto tremida pra calibrar")
    elif max(ruins) < min(boas):
        p(f"separacao clara: ruins ate {max(ruins):.0f}, boas a partir de {min(boas):.0f}. "
          f"sugestao NITIDEZ_MIN = {(max(ruins) + min(boas)) / 2:.0f}")
    else:
        p(f"sem separacao clara: ruins vao ate {max(ruins):.0f} e boas comecam em {min(boas):.0f}. "
          f"nao da pra sugerir um numero so com nitidez (as falhas podem ter outra causa)")


def salvar(dados, saida, p):
    saida.mkdir(parents=True, exist_ok=True)
    for d in dados:
        alvo = saida / (d["arquivo"] + ".jpg")
        if d["res"] is not None:
            res = d["res"]
            duv = [(int(i), res.layout.letras[int(j)]) for i, j in
                   zip(*np.where((d["dens"] >= config.DUVIDA_MIN) & (d["dens"] <= config.DUVIDA_MAX)))]
            img = anotar_cartao(res.retificado, res.layout, res.respostas, duvidosas=duv)
        elif d["rgb"] is not None:
            img = cv2.cvtColor(d["rgb"], cv2.COLOR_RGB2BGR)
            esc = 800 / max(img.shape[:2])
            if esc < 1:
                img = cv2.resize(img, None, fx=esc, fy=esc, interpolation=cv2.INTER_AREA)
        else:
            continue
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if ok:
            alvo.write_bytes(buf.tobytes())
    with open(saida / "resultado.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["arquivo", "largura", "altura", "resultado", "cartao", "n", "k", "nitidez", "tremida",
                    "tempo_s", "respostas", "duvidas", "folga", "erros"])
        for d in dados:
            ok = d["res"] is not None
            erros = ""
            if d.get("marcado") is not None:
                erros = len(d["erros"])
            w.writerow([d["arquivo"], d["larg"], d["alt"], d["msg"], d["ident"] if ok else "",
                        d["n"] if ok else "", d["k"] if ok else "", fmt(d["nit"], 1) if d["nit"] is not None else "",
                        int(d["tremida"]) if ok else "", fmt(d["tempo"], 3) if ok else "",
                        compactas(d["respostas"]) if ok else "", d["duvidas"] if ok else "",
                        fmt(d["folga"], 4) if ok else "", erros])
    p(f"\nimagens e resultado.csv em {saida}")


def principal(argv=None, saida_texto=None):
    p = saida_texto or print
    ap = Parser(prog="python -m ferramentas.avaliar_fotos", add_help=True)
    ap.add_argument("pasta")
    ap.add_argument("--gabarito")
    ap.add_argument("--saida", default=SAIDA_PADRAO)
    try:
        a = ap.parse_args(argv)
        pasta = Path(a.pasta)
        if not pasta.is_dir():
            raise ErroUso(f"a pasta '{pasta}' nao existe")
        gab = ler_gabarito(a.gabarito) if a.gabarito else None
        fotos, ignorados = listar_fotos(pasta)
        if not fotos:
            raise ErroUso(f"nenhuma foto .jpg, .jpeg ou .png em '{pasta}'")
    except ErroUso as e:
        print(f"erro: {e}", file=sys.stderr)
        return 1

    if ignorados:
        p(f"ignorados (formato nao suportado): {', '.join(x.name for x in ignorados)}. "
          f"fotos .heic do iphone precisam ser convertidas para JPEG antes")
    dados = []
    for f in fotos:
        dados.append(processar_foto(f))
    p("")
    for lin in tabela([linha_tabela(d) for d in dados], CAB):
        p(lin)
    resumo_sem_gabarito(dados, p)
    if gab is not None:
        parte_gabarito(dados, gab, p)
    salvar(dados, Path(a.saida), p)
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(principal())
