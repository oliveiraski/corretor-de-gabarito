import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ExternalLink, FileUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAdicionarAluno, useApagarAluno, useEditarAluno } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Aluno, Turma } from '@/api/tipos'
import { Vazio } from '@/componentes/Estados'
import { Campo, MensagemErro, Secao } from '@/componentes/Pecas'
import { Confirmar } from '@/componentes/Confirmar'
import { ImportarAlunos } from './ImportarAlunos'

export function AbaAlunos({ turma, podeAlterar }: { turma: Turma; podeAlterar: boolean }) {
  const [editando, setEditando] = useState<Aluno | null>(null)
  const [importando, setImportando] = useState(false)
  const apagar = useApagarAluno(turma.id)

  return (
    <div className="flex flex-col gap-4">
      {podeAlterar && <NovoAluno turmaId={turma.id} aoImportar={() => setImportando(true)} />}

      {turma.alunos.length === 0 ? (
        <Vazio frase={podeAlterar ? 'Nenhum aluno ainda. Adicione o primeiro aqui em cima.' : 'Nenhum aluno nesta turma.'} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card sombra-cartao" data-teste="lista-alunos">
          {turma.alunos.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-3 sm:px-4">
              <Link
                to={`/alunos/${a.id}`}
                tabIndex={-1}
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold numeros"
              >
                {a.numero}
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={`/alunos/${a.id}`} className="block truncate py-0.5 font-medium hover:text-primary" data-teste="abrir-aluno">
                  {a.nome}
                </Link>
                <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                  <a
                    href={`/a/${a.codigo}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono tracking-wide hover:text-primary"
                    title="Código do portal do aluno"
                    data-teste="codigo-aluno"
                  >
                    {a.codigo} <ExternalLink className="size-3.5" />
                  </a>
                  {a.matricula && <span>Matr. {a.matricula}</span>}
                </div>
              </div>
              {podeAlterar && (
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" aria-label={`Editar ${a.nome}`} onClick={() => setEditando(a)}>
                    <Pencil />
                  </Button>
                  <Confirmar
                    titulo={`Apagar ${a.nome}?`}
                    texto="Os cartões e as correções deste aluno também são apagados."
                    aoConfirmar={() => apagar.mutate(a.id, { onError: (e) => toast.error(mensagemDe(e)) })}
                  >
                    <Button variant="ghost" size="icon" aria-label={`Apagar ${a.nome}`}><Trash2 /></Button>
                  </Confirmar>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {turma.alunos.length > 0 && (
        <p className="text-sm text-muted-foreground">
          O código de cada aluno vai no QR do cartão e abre o portal dele, onde aparecem as provas publicadas.
        </p>
      )}
      {importando && <ImportarAlunos turmaId={turma.id} aoFechar={() => setImportando(false)} />}
      {editando && <EditarAluno turmaId={turma.id} aluno={editando} aoFechar={() => setEditando(null)} />}
    </div>
  )
}

function NovoAluno({ turmaId, aoImportar }: { turmaId: number; aoImportar: () => void }) {
  const [numero, setNumero] = useState('')
  const [nome, setNome] = useState('')
  const [matricula, setMatricula] = useState('')
  const adicionar = useAdicionarAluno(turmaId)

  function enviar(e: FormEvent) {
    e.preventDefault()
    adicionar.mutate(
      { numero: numero ? Number(numero) : null, nome: nome.trim(), matricula },
      {
        onSuccess: (novos) => {
          toast.success(`${novos[0]?.nome ?? 'Aluno'} adicionado.`)
          setNumero(''); setNome(''); setMatricula('')
        },
      },
    )
  }

  return (
    <Secao
      titulo="Adicionar aluno"
      acoes={<Button type="button" variant="outline" onClick={aoImportar} data-teste="importar-lista"><FileUp /> Importar lista</Button>}
    >
      <form onSubmit={enviar} className="grid grid-cols-[5rem_1fr] gap-3 sm:grid-cols-[5rem_1fr_10rem_auto] sm:items-end">
        <Campo rotulo="Nº">
          <Input inputMode="numeric" pattern="[0-9]*" placeholder="auto" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} />
        </Campo>
        <Campo rotulo="Nome">
          <Input required maxLength={120} placeholder="Nome do aluno" value={nome} onChange={(e) => setNome(e.target.value)} />
        </Campo>
        <div className="col-span-2 sm:col-span-1">
          <Campo rotulo="Matrícula (opcional)">
            <Input value={matricula} onChange={(e) => setMatricula(e.target.value)} />
          </Campo>
        </div>
        <Button type="submit" className="col-span-2 sm:col-span-1" disabled={adicionar.isPending || !nome.trim()}>
          <Plus /> {adicionar.isPending ? 'Adicionando...' : 'Adicionar'}
        </Button>
        {adicionar.isError && <div className="col-span-2 sm:col-span-4"><MensagemErro>{mensagemDe(adicionar.error)}</MensagemErro></div>}
      </form>
    </Secao>
  )
}

function EditarAluno({ turmaId, aluno, aoFechar }: { turmaId: number; aluno: Aluno; aoFechar: () => void }) {
  const [numero, setNumero] = useState(String(aluno.numero))
  const [nome, setNome] = useState(aluno.nome)
  const [matricula, setMatricula] = useState(aluno.matricula ?? '')
  const editar = useEditarAluno(turmaId)

  function enviar(e: FormEvent) {
    e.preventDefault()
    editar.mutate(
      { id: aluno.id, nome: nome.trim(), numero: Number(numero), matricula: matricula.trim() || null },
      { onSuccess: aoFechar },
    )
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v) aoFechar() }}>
      <DialogContent>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <DialogHeader><DialogTitle>Editar aluno</DialogTitle></DialogHeader>
          <div className="grid grid-cols-[5rem_1fr] gap-3">
            <Campo rotulo="Nº">
              <Input required inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} />
            </Campo>
            <Campo rotulo="Nome">
              <Input required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
            </Campo>
          </div>
          <Campo rotulo="Matrícula">
            <Input value={matricula} onChange={(e) => setMatricula(e.target.value)} />
          </Campo>
          <MensagemErro>{editar.isError && mensagemDe(editar.error)}</MensagemErro>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>Cancelar</Button>
            <Button type="submit" disabled={editar.isPending || !nome.trim() || !numero}>Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
