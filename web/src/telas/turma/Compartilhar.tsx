import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { UserMinus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAdicionarProfessor, useEu, useRemoverProfessor } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Turma } from '@/api/tipos'
import { Campo, MensagemErro } from '@/componentes/Pecas'
import { Confirmar } from '@/componentes/Confirmar'

export function Compartilhar({ turma, aberto, aoMudar }: { turma: Turma; aberto: boolean; aoMudar: (v: boolean) => void }) {
  const [email, setEmail] = useState('')
  const eu = useEu()
  const adicionar = useAdicionarProfessor(turma.id)
  const remover = useRemoverProfessor(turma.id)
  const navegar = useNavigate()
  // so o dono convida e tira os outros. o professor pode sair sozinho
  const ehDono = turma.papel === 'dono'
  const meuId = eu.data?.id

  function enviar(e: FormEvent) {
    e.preventDefault()
    adicionar.mutate(email.trim(), {
      onSuccess: () => { toast.success('Turma compartilhada.'); setEmail('') },
    })
  }

  function tirar(id: number, ehEu: boolean) {
    remover.mutate(id, {
      onSuccess: () => {
        if (ehEu) { toast.success('Você saiu da turma.'); navegar('/', { replace: true }) }
      },
      onError: (e) => toast.error(mensagemDe(e)),
    })
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { aoMudar(v); if (!v) adicionar.reset() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Compartilhar turma</DialogTitle>
          <DialogDescription>
            Quem recebe a turma vê os alunos e provas e pode corrigir. Só quem criou a turma convida ou apaga.
          </DialogDescription>
        </DialogHeader>

        <ul className="divide-y rounded-lg border" data-teste="lista-professores">
          <li className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{turma.dono.nome}</div>
            </div>
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">dono</span>
          </li>
          {turma.professores.map((p) => {
            const ehEu = p.id === meuId
            return (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.nome}{ehEu && ' (você)'}</div>
                  <div className="truncate text-sm text-muted-foreground">{p.email}</div>
                </div>
                {(ehDono || ehEu) && (
                  <Confirmar
                    titulo={ehEu ? 'Sair desta turma?' : `Tirar ${p.nome}?`}
                    texto={ehEu ? 'A turma some da sua lista. O dono continua com ela.' : 'Essa pessoa deixa de ver a turma. Nada é apagado.'}
                    botao={ehEu ? 'Sair da turma' : 'Tirar'}
                    aoConfirmar={() => tirar(p.id, ehEu)}
                  >
                    <Button variant="ghost" size="icon" aria-label={ehEu ? 'Sair da turma' : `Tirar ${p.nome}`}>
                      <UserMinus />
                    </Button>
                  </Confirmar>
                )}
              </li>
            )
          })}
        </ul>
        {turma.professores.length === 0 && (
          <p className="text-sm text-muted-foreground">Ninguém mais tem esta turma por enquanto.</p>
        )}

        {ehDono && (
          <form onSubmit={enviar} className="flex flex-col gap-3">
            <Campo rotulo="E-mail do professor" dica="A pessoa precisa já ter conta no Corretor.">
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colega@escola.br" />
            </Campo>
            <MensagemErro>{adicionar.isError && mensagemDe(adicionar.error)}</MensagemErro>
            <Button type="submit" disabled={adicionar.isPending || !email.trim()}>
              <UserPlus /> {adicionar.isPending ? 'Adicionando...' : 'Adicionar'}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
