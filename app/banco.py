import datetime
import os
import pathlib

from sqlalchemy import (JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint,
                        create_engine, event, inspect, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

URL = os.environ.get("DATABASE_URL", "sqlite:///./dados/corretor.db")
if URL.startswith("postgresql://"):
    URL = "postgresql+psycopg://" + URL[len("postgresql://"):]

# sqlite so pra rodar no pc e nos testes, em producao e postgres
if URL.startswith("sqlite"):
    caminho = URL.split("///", 1)[-1]
    if caminho and caminho != ":memory:":
        pathlib.Path(caminho).parent.mkdir(parents=True, exist_ok=True)
    motor = create_engine(URL, connect_args={"check_same_thread": False})

    @event.listens_for(motor, "connect")
    def _chaves(con, _):
        # sem isso o sqlite ignora chave estrangeira e cascata
        cur = con.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()
else:
    motor = create_engine(URL, pool_pre_ping=True)

Sessao = sessionmaker(motor, expire_on_commit=False)


def agora():
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Escola(Base):
    __tablename__ = "escola"
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(120))
    codigo: Mapped[str] = mapped_column(String(8), unique=True)      # convite
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    membros: Mapped[list["Membro"]] = relationship(back_populates="escola", cascade="all, delete-orphan")


class Usuario(Base):
    __tablename__ = "usuario"
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    senha_hash: Mapped[str] = mapped_column(String(200))
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    membros: Mapped[list["Membro"]] = relationship(back_populates="usuario", cascade="all, delete-orphan")
    logins: Mapped[list["Login"]] = relationship(cascade="all, delete-orphan")


class Membro(Base):
    __tablename__ = "membro"
    __table_args__ = (UniqueConstraint("usuario_id", "escola_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    escola_id: Mapped[int] = mapped_column(ForeignKey("escola.id", ondelete="CASCADE"), index=True)
    papel: Mapped[str] = mapped_column(String(20))      # coordenador ou professor
    usuario: Mapped[Usuario] = relationship(back_populates="membros")
    escola: Mapped[Escola] = relationship(back_populates="membros")


class Login(Base):
    """sessao aberta num navegador. guarda so o hash do token do cookie"""
    __tablename__ = "login"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    expira_em: Mapped[datetime.datetime] = mapped_column(DateTime)


class Turma(Base):
    __tablename__ = "turma"
    id: Mapped[int] = mapped_column(primary_key=True)
    dono_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    escola_id: Mapped[int | None] = mapped_column(ForeignKey("escola.id", ondelete="SET NULL"), index=True)
    nome: Mapped[str] = mapped_column(String(120))
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    dono: Mapped[Usuario] = relationship()
    escola: Mapped[Escola | None] = relationship()
    professores: Mapped[list["TurmaProfessor"]] = relationship(back_populates="turma", cascade="all, delete-orphan")
    alunos: Mapped[list["Aluno"]] = relationship(back_populates="turma", cascade="all, delete-orphan",
                                                 order_by="Aluno.numero")
    provas: Mapped[list["Prova"]] = relationship(back_populates="turma", cascade="all, delete-orphan",
                                                 order_by="Prova.data, Prova.id")


class TurmaProfessor(Base):
    """turma compartilhada com outro professor"""
    __tablename__ = "turma_professor"
    turma_id: Mapped[int] = mapped_column(ForeignKey("turma.id", ondelete="CASCADE"), primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), primary_key=True, index=True)
    turma: Mapped[Turma] = relationship(back_populates="professores")
    usuario: Mapped[Usuario] = relationship()


class Aluno(Base):
    __tablename__ = "aluno"
    __table_args__ = (UniqueConstraint("turma_id", "numero"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    turma_id: Mapped[int] = mapped_column(ForeignKey("turma.id", ondelete="CASCADE"), index=True)
    numero: Mapped[int] = mapped_column(Integer)          # numero da chamada
    nome: Mapped[str] = mapped_column(String(120))
    matricula: Mapped[str | None] = mapped_column(String(40))
    codigo: Mapped[str] = mapped_column(String(8), unique=True)      # portal do aluno
    turma: Mapped[Turma] = relationship(back_populates="alunos")
    cartoes: Mapped[list["Cartao"]] = relationship(back_populates="aluno", cascade="all")
    correcoes: Mapped[list["Correcao"]] = relationship(back_populates="aluno", cascade="all")


class Prova(Base):
    __tablename__ = "prova"
    id: Mapped[int] = mapped_column(primary_key=True)
    turma_id: Mapped[int] = mapped_column(ForeignKey("turma.id", ondelete="CASCADE"), index=True)
    titulo: Mapped[str] = mapped_column(String(120))
    data: Mapped[datetime.date] = mapped_column(Date)
    valor: Mapped[float] = mapped_column(Float, default=10.0)
    k: Mapped[int] = mapped_column(Integer)                 # alternativas por questao
    n_versoes: Mapped[int] = mapped_column(Integer, default=1)
    embaralhar: Mapped[bool] = mapped_column(Boolean, default=False)
    publicada: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    turma: Mapped[Turma] = relationship(back_populates="provas")
    questoes: Mapped[list["Questao"]] = relationship(back_populates="prova", cascade="all, delete-orphan",
                                                     order_by="Questao.ordem")
    versoes: Mapped[list["Versao"]] = relationship(back_populates="prova", cascade="all, delete-orphan",
                                                   order_by="Versao.letra")
    cartoes: Mapped[list["Cartao"]] = relationship(back_populates="prova", cascade="all, delete-orphan",
                                                   order_by="Cartao.numero")
    correcoes: Mapped[list["Correcao"]] = relationship(back_populates="prova", cascade="all, delete-orphan")


class Questao(Base):
    __tablename__ = "questao"
    __table_args__ = (UniqueConstraint("prova_id", "ordem"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    prova_id: Mapped[int] = mapped_column(ForeignKey("prova.id", ondelete="CASCADE"), index=True)
    ordem: Mapped[int] = mapped_column(Integer)             # 0, 1, 2... na prova original
    corretas: Mapped[str] = mapped_column(String(10))       # 'A', ou 'AC' se as duas valem
    peso: Mapped[float] = mapped_column(Float, default=1.0)
    conteudo: Mapped[str] = mapped_column(String(80), default="")
    anulada: Mapped[bool] = mapped_column(Boolean, default=False)
    prova: Mapped[Prova] = relationship(back_populates="questoes")


class Versao(Base):
    """ordem e alternativas no formato do analise.gerar_versoes"""
    __tablename__ = "versao"
    __table_args__ = (UniqueConstraint("prova_id", "letra"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    prova_id: Mapped[int] = mapped_column(ForeignKey("prova.id", ondelete="CASCADE"), index=True)
    letra: Mapped[str] = mapped_column(String(1))
    ordem: Mapped[list] = mapped_column(JSON)
    alternativas: Mapped[list | None] = mapped_column(JSON)
    prova: Mapped[Prova] = relationship(back_populates="versoes")


class Cartao(Base):
    """o numero e o mesmo impresso no codigo do cartao"""
    __tablename__ = "cartao"
    __table_args__ = (UniqueConstraint("prova_id", "aluno_id"),)
    numero: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    prova_id: Mapped[int] = mapped_column(ForeignKey("prova.id", ondelete="CASCADE"), index=True)
    versao_id: Mapped[int] = mapped_column(ForeignKey("versao.id", ondelete="CASCADE"), index=True)
    aluno_id: Mapped[int | None] = mapped_column(ForeignKey("aluno.id", ondelete="CASCADE"), index=True)
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    prova: Mapped[Prova] = relationship(back_populates="cartoes")
    versao: Mapped[Versao] = relationship()
    aluno: Mapped[Aluno | None] = relationship(back_populates="cartoes")
    correcoes: Mapped[list["Correcao"]] = relationship(back_populates="cartao", cascade="all")


class Correcao(Base):
    """uma por aluno em cada prova. cartao em branco ainda sem aluno fica com aluno_id nulo"""
    __tablename__ = "correcao"
    __table_args__ = (UniqueConstraint("prova_id", "aluno_id"), UniqueConstraint("cartao_numero"))
    id: Mapped[int] = mapped_column(primary_key=True)
    prova_id: Mapped[int] = mapped_column(ForeignKey("prova.id", ondelete="CASCADE"), index=True)
    aluno_id: Mapped[int | None] = mapped_column(ForeignKey("aluno.id", ondelete="CASCADE"), index=True)
    cartao_numero: Mapped[int] = mapped_column(ForeignKey("cartao.numero", ondelete="CASCADE"))
    impressas: Mapped[list] = mapped_column(JSON)       # como o cartao foi lido: 'A', '' (branco), 'BD' (dupla)
    respostas: Mapped[list] = mapped_column(JSON)       # mesma coisa na ordem da prova original
    # marcacoes fracas: {questao, letra (ordem original), posicao, letra_impressa, densidade}
    duvidas: Mapped[list] = mapped_column(JSON, default=list)
    pontos: Mapped[float] = mapped_column(Float)
    nota: Mapped[float] = mapped_column(Float)
    tremida: Mapped[bool] = mapped_column(Boolean, default=False)
    nitidez: Mapped[float | None] = mapped_column(Float)
    foto: Mapped[str | None] = mapped_column(String(80))         # nomes dos arquivos na PASTA_FOTOS
    retificado: Mapped[str | None] = mapped_column(String(80))
    editada: Mapped[bool] = mapped_column(Boolean, default=False)
    # o professor olhou e confirmou. leitura nova volta pra False
    conferida: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    criado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora)
    atualizado_em: Mapped[datetime.datetime] = mapped_column(DateTime, default=agora, onupdate=agora)
    prova: Mapped[Prova] = relationship(back_populates="correcoes")
    aluno: Mapped[Aluno | None] = relationship(back_populates="correcoes")
    cartao: Mapped[Cartao] = relationship(back_populates="correcoes")


class Contador(Base):
    """ultimo numero de cartao entregue. numero apagado nao volta, pra um cartao velho nunca cair em outra prova"""
    __tablename__ = "contador"
    nome: Mapped[str] = mapped_column(String(20), primary_key=True)
    valor: Mapped[int] = mapped_column(Integer)


def criar_tabelas():
    from .config import PRIMEIRO_CARTAO
    Base.metadata.create_all(motor)
    # coluna que entrou depois do banco ja existir
    if "conferida" not in {c["name"] for c in inspect(motor).get_columns("correcao")}:
        with motor.begin() as cx:
            cx.execute(text("ALTER TABLE correcao ADD COLUMN conferida BOOLEAN NOT NULL DEFAULT false"))
    with Sessao() as db:
        if db.get(Contador, "cartao") is None:
            db.add(Contador(nome="cartao", valor=PRIMEIRO_CARTAO - 1))
            try:
                db.commit()
            except Exception:
                db.rollback()       # outro processo criou junto


def sessao_db():
    with Sessao() as db:
        yield db
