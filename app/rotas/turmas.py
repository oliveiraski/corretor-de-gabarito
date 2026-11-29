from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import acesso, fotos, importacao, seguranca, servico
from ..banco import Aluno, Membro, Turma, TurmaProfessor, Usuario, sessao_db

rota = APIRouter(prefix="/api")
Db = Depends(sessao_db)
Eu = Depends(seguranca.usuario_atual)

MAX_PLANILHA = 2 * 1024 * 1024


class DadosTurma(BaseModel):
    nome: str = Field(min_length=1, max_length=120)
    escola_id: int | None = None


class MudarTurma(BaseModel):
    nome: str | None = Field(None, min_length=1, max_length=120)
    escola_id: int | None = None


class MudarAluno(BaseModel):
    nome: str | None = Field(None, min_length=1, max_length=120)
    numero: int | None = Field(None, ge=1, le=importacao.MAX_NUMERO)
    matricula: str | None = Field(None, max_length=40)


class Compartilhar(BaseModel):
    email: str = Field(max_length=200)


def prova_curta(p):
    return {"id": p.id, "titulo": p.titulo, "data": p.data.isoformat(), "valor": p.valor, "n": len(p.questoes),
            "k": p.k, "versoes": p.n_versoes, "publicada": p.publicada, "corrigidos": len(p.correcoes)}


def turma_curta(db, u, t):
    return {"id": t.id, "nome": t.nome, "escola": {"id": t.escola.id, "nome": t.escola.nome} if t.escola else None,
            "dono": {"id": t.dono.id, "nome": t.dono.nome}, "papel": acesso.papel_na_turma(db, u, t),
            "alunos": len(t.alunos), "provas": len(t.provas)}


def turma_json(db, u, t):
    return turma_curta(db, u, t) | {
        "professores": [servico.usuario_curto(tp.usuario) for tp in t.professores],
        "alunos": [servico.aluno_json(a) for a in t.alunos],
        "provas": [prova_curta(p) for p in t.provas],
    }


def conferir_escola(db, u, escola_id):
    if escola_id is None:
        return
    if db.scalar(select(Membro.id).where(Membro.usuario_id == u.id, Membro.escola_id == escola_id)) is None:
        raise HTTPException(403, "Você não faz parte dessa escola.")


@rota.get("/turmas")
def listar_turmas(u: Usuario = Eu, db: Session = Db):
    coord = select(Membro.escola_id).where(Membro.usuario_id == u.id, Membro.papel == "coordenador")
    compart = select(TurmaProfessor.turma_id).where(TurmaProfessor.usuario_id == u.id)
    turmas = db.scalars(select(Turma).where(or_(Turma.dono_id == u.id, Turma.id.in_(compart),
                                                Turma.escola_id.in_(coord))).order_by(Turma.nome, Turma.id)).all()
    return [turma_curta(db, u, t) for t in turmas]


@rota.post("/turmas", status_code=201)
def criar_turma(d: DadosTurma, u: Usuario = Eu, db: Session = Db):
    conferir_escola(db, u, d.escola_id)
    t = Turma(dono_id=u.id, nome=d.nome.strip(), escola_id=d.escola_id)
    db.add(t)
    db.commit()
    return turma_json(db, u, t)


@rota.get("/turmas/{turma_id}")
def ver_turma(turma_id: int, u: Usuario = Eu, db: Session = Db):
    return turma_json(db, u, acesso.turma(db, u, turma_id))


@rota.patch("/turmas/{turma_id}")
def mudar_turma(turma_id: int, d: MudarTurma, u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id, acesso.ESCREVER)
    if "escola_id" in d.model_fields_set and d.escola_id != t.escola_id:
        if t.dono_id != u.id:
            raise HTTPException(403, "Só quem criou a turma pode mudar a escola dela.")
        conferir_escola(db, u, d.escola_id)
        t.escola_id = d.escola_id
    if d.nome is not None:
        t.nome = d.nome.strip()
    db.commit()
    db.refresh(t)
    return turma_json(db, u, t)


@rota.delete("/turmas/{turma_id}", status_code=204)
def apagar_turma(turma_id: int, u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id, acesso.DONO)
    nomes = fotos.nomes([c for p in t.provas for c in p.correcoes])
    db.delete(t)
    db.commit()
    fotos.apagar(nomes)


# ---------- compartilhar

@rota.post("/turmas/{turma_id}/professores")
def compartilhar(turma_id: int, d: Compartilhar, u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id, acesso.DONO)
    outro = db.scalar(select(Usuario).where(Usuario.email == d.email.strip().lower()))
    if outro is None:
        raise HTTPException(404, "Não existe conta com esse e-mail. Peça para o professor criar a conta primeiro.")
    if outro.id == t.dono_id:
        raise HTTPException(422, "Você já é o dono desta turma.")
    if db.get(TurmaProfessor, (t.id, outro.id)) is None:
        db.add(TurmaProfessor(turma_id=t.id, usuario_id=outro.id))
        db.commit()
        db.refresh(t)
    return [servico.usuario_curto(tp.usuario) for tp in t.professores]


@rota.delete("/turmas/{turma_id}/professores/{usuario_id}", status_code=204)
def descompartilhar(turma_id: int, usuario_id: int, u: Usuario = Eu, db: Session = Db):
    # o dono tira qualquer um; o professor pode sair sozinho
    t = acesso.turma(db, u, turma_id, acesso.LER if usuario_id == u.id else acesso.DONO)
    tp = db.get(TurmaProfessor, (t.id, usuario_id))
    if tp is None:
        raise HTTPException(404, "Esse professor não está nesta turma.")
    db.delete(tp)
    db.commit()


# ---------- alunos

async def _linhas_do_pedido(request):
    tipo = request.headers.get("content-type", "")
    if tipo.startswith("multipart/form-data"):
        form = await request.form()
        arq = form.get("arquivo")
        if arq is None or not hasattr(arq, "read"):
            raise HTTPException(422, "Envie a planilha no campo 'arquivo'.")
        dados = await arq.read(MAX_PLANILHA + 1)
        if len(dados) > MAX_PLANILHA:
            raise HTTPException(422, "Planilha grande demais (máximo de 2 MB).")
        nome = (arq.filename or "").lower()
        if nome.endswith(".xlsx") or dados[:2] == b"PK":
            try:
                return importacao.linhas_xlsx(dados)
            except Exception:
                raise HTTPException(422, "Não consegui abrir a planilha. Salve como .xlsx ou .csv e envie de novo.")
        if nome.endswith(".xls"):
            raise HTTPException(422, "Formato .xls antigo não é aceito. Salve como .xlsx ou .csv.")
        return importacao.linhas_csv(dados)
    try:
        corpo = await request.json()
    except Exception:
        raise HTTPException(422, "Envie {\"texto\": \"...\"} em JSON ou a planilha no campo 'arquivo'.")
    texto = corpo.get("texto") if isinstance(corpo, dict) else None
    if not isinstance(texto, str):
        raise HTTPException(422, "Envie {\"texto\": \"...\"} em JSON ou a planilha no campo 'arquivo'.")
    if len(texto) > 50000:
        raise HTTPException(422, "Texto grande demais.")
    return importacao.linhas_texto(texto)


@rota.post("/turmas/{turma_id}/alunos", status_code=201)
async def adicionar_alunos(turma_id: int, request: Request, resposta: Response, previa: bool = False,
                           u: Usuario = Eu, db: Session = Db):
    t = acesso.turma(db, u, turma_id, acesso.ESCREVER)
    linhas = await _linhas_do_pedido(request)
    alunos, problemas, avisos = importacao.interpretar(linhas, {a.numero: a.nome for a in t.alunos})
    if previa:
        resposta.status_code = 200
        return {"alunos": alunos, "problemas": problemas, "avisos": avisos}
    if problemas:
        p = problemas[0]
        msg = (f"Linha {p['linha']}: " if p["linha"] else "") + p["mensagem"]
        if len(problemas) > 1:
            msg += f" (e mais {len(problemas) - 1} problema{'s' if len(problemas) > 2 else ''})"
        raise HTTPException(422, msg + " Nada foi gravado.")
    novos = []
    for a in alunos:
        al = Aluno(turma_id=t.id, numero=a["numero"], nome=a["nome"], matricula=a["matricula"],
                   codigo=servico.codigo_livre(db, Aluno))
        db.add(al)
        db.flush()
        novos.append(al)
    db.commit()
    return [servico.aluno_json(a) for a in novos]


@rota.patch("/alunos/{aluno_id}")
def mudar_aluno(aluno_id: int, d: MudarAluno, u: Usuario = Eu, db: Session = Db):
    a = acesso.aluno(db, u, aluno_id, acesso.ESCREVER)
    if d.numero is not None and d.numero != a.numero:
        if any(o.numero == d.numero for o in a.turma.alunos if o.id != a.id):
            raise HTTPException(409, f"O número {d.numero} já é de outro aluno da turma.")
        a.numero = d.numero
    if d.nome is not None:
        a.nome = " ".join(d.nome.split())
    if "matricula" in d.model_fields_set:
        a.matricula = (d.matricula or "").strip() or None
    db.commit()
    return servico.aluno_json(a)


@rota.delete("/alunos/{aluno_id}", status_code=204)
def apagar_aluno(aluno_id: int, u: Usuario = Eu, db: Session = Db):
    a = acesso.aluno(db, u, aluno_id, acesso.ESCREVER)
    nomes = fotos.nomes(set(a.correcoes) | {c for ct in a.cartoes for c in ct.correcoes})
    db.delete(a)
    db.commit()
    fotos.apagar(nomes)
