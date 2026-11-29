import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Camera, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog'
import { useCriarTurma, useTurmas } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Campo, MensagemErro, Titulo } from '@/componentes/Pecas'

export function TelaTurmas() {
  const turmas = useTurmas()
  const [criando, setCriando] = useState(false)

  return (
    <>
      <Titulo
        titulo="Suas turmas"
        acoes={turmas.data && turmas.data.length > 0 && (
          <>
            <Button asChild data-teste="corrigir-geral"><Link to="/corrigir"><Camera /> Corrigir cartões</Link></Button>
            <Button variant="outline" onClick={() => setCriando(true)}><Plus /> Criar turma</Button>
          </>
        )}
      />
      {turmas.isPending && <Carregando />}
      {turmas.isError && <ErroTela erro={turmas.error} tentar={() => turmas.refetch()} />}
      {turmas.data && turmas.data.length === 0 && (
        <Vazio frase="Nenhuma turma ainda." acao={<Button onClick={() => setCriando(true)}><Plus /> Criar turma</Button>} />
      )}
      {turmas.data && turmas.data.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {turmas.data.map((t) => (
            <li key={t.id}>
              <Link
                to={`/turmas/${t.id}`}
                className="flex items-center gap-3 rounded-xl border bg-card sombra-cartao p-4 transition-colors hover:border-primary/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{t.nome}</div>
                  <div className="text-sm text-muted-foreground numeros">
                    {t.alunos} {t.alunos === 1 ? 'aluno' : 'alunos'} · {t.provas} {t.provas === 1 ? 'prova' : 'provas'}
                    {t.papel !== 'dono' && ` · de ${t.dono.nome}`}
                  </div>
                </div>
                <ChevronRight className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NovaTurma aberto={criando} aoFechar={() => setCriando(false)} />
    </>
  )
}

function NovaTurma({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const [nome, setNome] = useState('')
  const criar = useCriarTurma()
  const navegar = useNavigate()

  function enviar(e: FormEvent) {
    e.preventDefault()
    criar.mutate(nome.trim(), {
      onSuccess: (t) => {
        setNome('')
        aoFechar()
        navegar(`/turmas/${t.id}`)
      },
    })
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) { aoFechar(); criar.reset() } }}>
      <DialogContent>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Nova turma</DialogTitle>
            <DialogDescription>Depois você cadastra os alunos e as provas.</DialogDescription>
          </DialogHeader>
          <Campo rotulo="Nome da turma">
            <Input autoFocus required maxLength={120} placeholder="Ex.: 9º ano B" value={nome} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <MensagemErro>{criar.isError && mensagemDe(criar.error)}</MensagemErro>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>Cancelar</Button>
            <Button type="submit" disabled={criar.isPending || !nome.trim()}>
              {criar.isPending ? 'Criando...' : 'Criar turma'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
