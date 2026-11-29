import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { MoreHorizontal, Pencil, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useApagarTurma, useRenomearTurma, useTurma } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { Abas, Campo, MensagemErro, Titulo } from '@/componentes/Pecas'
import type { Turma } from '@/api/tipos'
import { AbaAlunos } from './AbaAlunos'
import { AbaProvas } from './AbaProvas'
import { AbaRelatorioTurma } from './AbaRelatorioTurma'
import { Compartilhar } from './Compartilhar'

type Aba = 'alunos' | 'provas' | 'relatorio'

export function TelaTurma() {
  const id = Number(useParams().id)
  const turma = useTurma(id)
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) || 'alunos'

  if (turma.isPending) return <Carregando />
  if (turma.isError) return <ErroTela erro={turma.error} tentar={() => turma.refetch()} />
  const t = turma.data
  const podeAlterar = t.papel !== 'coordenador'

  return (
    <>
      <Titulo
        voltar="Turmas"
        voltarPara="/"
        titulo={t.nome}
        sub={`${t.alunos.length} ${t.alunos.length === 1 ? 'aluno' : 'alunos'} · ${t.provas.length} ${t.provas.length === 1 ? 'prova' : 'provas'}`}
        acoes={<MenuTurma turma={t} podeAlterar={podeAlterar} />}
        semImpressao={aba === 'relatorio'}
      />
      <Abas<Aba>
        abas={[
          { id: 'alunos', rotulo: 'Alunos', contador: t.alunos.length },
          { id: 'provas', rotulo: 'Provas', contador: t.provas.length },
          { id: 'relatorio', rotulo: 'Relatório' },
        ]}
        atual={aba}
        aoMudar={(a) => setBusca({ aba: a }, { replace: true })}
      />
      <div key={aba} className="aparecer">
        {aba === 'alunos' && <AbaAlunos turma={t} podeAlterar={podeAlterar} />}
        {aba === 'provas' && <AbaProvas turma={t} podeAlterar={podeAlterar} />}
        {aba === 'relatorio' && <AbaRelatorioTurma turmaId={t.id} />}
      </div>
    </>
  )
}

function MenuTurma({ turma, podeAlterar }: { turma: Turma; podeAlterar: boolean }) {
  const [compartilhando, setCompartilhando] = useState(false)
  const [renomeando, setRenomeando] = useState(false)
  const [apagando, setApagando] = useState(false)
  const [nome, setNome] = useState(turma.nome)
  const renomear = useRenomearTurma(turma.id)
  const apagar = useApagarTurma(turma.id)
  const navegar = useNavigate()

  function enviar(e: FormEvent) {
    e.preventDefault()
    renomear.mutate(nome.trim(), { onSuccess: () => setRenomeando(false) })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Opções da turma"><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setCompartilhando(true)} data-teste="compartilhar">
            <Users /> Compartilhar
          </DropdownMenuItem>
          {podeAlterar && (
            <DropdownMenuItem onSelect={() => { setNome(turma.nome); renomear.reset(); setRenomeando(true) }}>
              <Pencil /> Renomear turma
            </DropdownMenuItem>
          )}
          {turma.papel === 'dono' && (
            <DropdownMenuItem variant="destructive" onSelect={() => setApagando(true)}>
              <Trash2 /> Apagar turma
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Compartilhar turma={turma} aberto={compartilhando} aoMudar={setCompartilhando} />

      <Dialog open={renomeando} onOpenChange={setRenomeando}>
        <DialogContent>
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <DialogHeader><DialogTitle>Renomear turma</DialogTitle></DialogHeader>
            <Campo rotulo="Nome da turma">
              <Input autoFocus required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
            </Campo>
            <MensagemErro>{renomear.isError && mensagemDe(renomear.error)}</MensagemErro>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenomeando(false)}>Cancelar</Button>
              <Button type="submit" disabled={renomear.isPending || !nome.trim()}>Salvar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={apagando} onOpenChange={setApagando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar a turma {turma.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              Some tudo: alunos, provas, cartões, correções e fotos. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => apagar.mutate(undefined, {
                onSuccess: () => { toast.success('Turma apagada.'); navegar('/', { replace: true }) },
                onError: (e) => toast.error(mensagemDe(e)),
              })}
            >
              Apagar turma
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
