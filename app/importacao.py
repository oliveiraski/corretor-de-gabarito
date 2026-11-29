"""lista de alunos colada como texto, ou em planilha csv/xlsx -> linhas interpretadas e problemas.
nao sabe de banco: recebe os numeros ja usados na turma"""
import csv
import io
import re
import unicodedata

MAX_ALUNOS = 500
MAX_NUMERO = 9999

CAB_NUMERO = {"numero", "n", "no", "num", "chamada", "numero da chamada", "#"}
CAB_NOME = {"nome", "aluno", "nome do aluno", "aluna", "estudante", "nome completo"}
CAB_MATRICULA = {"matricula", "ra", "registro", "codigo"}


def _norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    return re.sub(r"[º°.:]", "", s).strip().lower()


def _cel(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def linhas_texto(texto):
    """um aluno por linha: '12 Maria Silva', '12 - Maria', 'Maria Silva' ou colunas separadas por tab ou ;"""
    saida = []
    for i, linha in enumerate(texto.splitlines(), 1):
        if not linha.strip():
            continue
        if "\t" in linha or ";" in linha:
            saida.append((i, [c.strip() for c in re.split(r"[\t;]", linha)]))
            continue
        m = re.match(r"\s*(\d{1,6})\s*[-.,)|:]?\s+(.+)$", linha)
        saida.append((i, [m.group(1), m.group(2).strip()] if m else [linha.strip()]))
    return saida


def linhas_csv(dados):
    try:
        texto = dados.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = dados.decode("latin-1")
    amostra = texto[:2000]
    sep = ";" if amostra.count(";") >= amostra.count(",") else ","
    saida = []
    for i, row in enumerate(csv.reader(io.StringIO(texto), delimiter=sep), 1):
        cels = [_cel(c) for c in row]
        if any(cels):
            saida.append((i, cels))
    return saida


def linhas_xlsx(dados):
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(dados), read_only=True, data_only=True)
    try:
        ws = wb.worksheets[0]
        saida = []
        for i, row in enumerate(ws.iter_rows(values_only=True), 1):
            cels = [_cel(c) for c in row]
            if any(cels):
                saida.append((i, cels))
            if len(saida) > MAX_ALUNOS + 1:
                break
        return saida
    finally:
        wb.close()


def _cabecalho(cels):
    nomes = [_norm(c) for c in cels]
    if not any(n in CAB_NOME for n in nomes):
        return None
    col = {}
    for j, n in enumerate(nomes):
        if n in CAB_NOME and "nome" not in col:
            col["nome"] = j
        elif n in CAB_NUMERO and "numero" not in col:
            col["numero"] = j
        elif n in CAB_MATRICULA and "matricula" not in col:
            col["matricula"] = j
    return col


def _inteiro(s):
    return int(s) if re.fullmatch(r"\d{1,6}", s or "") else None


def _chave_nome(s):
    return re.sub(r"\s+", " ", _norm(s))


def interpretar(linhas, usados=None):
    """linhas: [(numero da linha, [celulas])]. usados: {numero: nome} dos alunos que ja estao na turma.
    -> (alunos, problemas, avisos). alunos: {linha, numero, nome, matricula}; problemas e avisos: {linha, mensagem}.
    problema impede a importacao, aviso nao (nome repetido pode ser homonimo)"""
    usados = dict(usados or {})
    alunos, problemas, avisos = [], [], []

    def prob(linha, msg):
        problemas.append({"linha": linha, "mensagem": msg})

    col = None
    if linhas:
        col = _cabecalho(linhas[0][1])
        if col is not None:
            linhas = linhas[1:]
    if not linhas:
        prob(None, "A lista está vazia.")
        return [], problemas, avisos
    if len(linhas) > MAX_ALUNOS:
        prob(None, f"São no máximo {MAX_ALUNOS} alunos por vez.")
        return [], problemas, avisos

    vistos = {}
    nomes_vistos = {}
    nomes_turma = {}
    for n, nm in usados.items():
        nomes_turma.setdefault(_chave_nome(nm), n)
    for linha, cels in linhas:
        def pega(chave):
            j = col.get(chave) if col else None
            return cels[j].strip() if j is not None and j < len(cels) else ""
        if col is not None:
            num_txt, nome, matr = pega("numero"), pega("nome"), pega("matricula")
        else:
            cels = [c for c in cels]
            while cels and not cels[-1]:
                cels.pop()
            if len(cels) >= 2 and _inteiro(cels[0]) is not None:
                num_txt, nome, matr = cels[0], cels[1], cels[2] if len(cels) > 2 else ""
            elif len(cels) == 1 and _inteiro(cels[0]) is not None:
                num_txt, nome, matr = cels[0], "", ""
            else:
                num_txt, nome, matr = "", cels[0] if cels else "", cels[1] if len(cels) > 1 else ""
        nome = re.sub(r"\s+", " ", nome).strip()
        ok = True
        if not nome:
            prob(linha, "Falta o nome do aluno.")
            ok = False
        elif len(nome) > 120:
            prob(linha, "Nome comprido demais (máximo de 120 caracteres).")
            ok = False
        if len(matr) > 40:
            prob(linha, "Matrícula comprida demais (máximo de 40 caracteres).")
            ok = False
        numero = None
        if num_txt:
            numero = _inteiro(num_txt)
            if numero is None or not 1 <= numero <= MAX_NUMERO:
                prob(linha, f"Número da chamada inválido: use de 1 a {MAX_NUMERO}.")
                ok = False
                numero = None
            elif numero in vistos:
                prob(linha, f"O número {numero} aparece duas vezes na lista (linha {vistos[numero]}).")
                ok = False
            elif numero in usados:
                prob(linha, f"O número {numero} já é de outro aluno da turma ({usados[numero]}).")
                ok = False
            else:
                vistos[numero] = linha
        if ok:
            ch = _chave_nome(nome)
            if ch in nomes_vistos:
                avisos.append({"linha": linha, "mensagem": f"Mesmo nome da linha {nomes_vistos[ch]}."})
            else:
                nomes_vistos[ch] = linha
                if ch in nomes_turma:
                    avisos.append({"linha": linha, "mensagem": f"Já existe na turma com o número {nomes_turma[ch]}."})
            alunos.append({"linha": linha, "numero": numero, "nome": nome, "matricula": matr or None})

    # quem veio sem numero pega o menor livre
    ocupados = set(usados) | set(vistos)
    livre = 1
    for a in alunos:
        if a["numero"] is None:
            while livre in ocupados:
                livre += 1
            if livre > MAX_NUMERO:
                prob(a["linha"], "Não há mais números da chamada livres nesta turma.")
                continue
            a["numero"] = livre
            ocupados.add(livre)
    return [a for a in alunos if a["numero"] is not None], problemas, avisos
