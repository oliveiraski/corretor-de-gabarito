import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, UserRound } from 'lucide-react'
import { Marca } from './Marca'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { chaves, useEu, useSair } from '@/api/consultas'
import { ErroApi, mensagemDe } from '@/api/cliente'
import { IndicadorFila, ligar, pendentesDoUsuario, useFila } from '@/fila'
import { Carregando, ErroTela } from './Estados'
import { OpcoesTema } from './EscolhaTema'
import { MENU } from './navegacao'
import { cn } from '@/lib/utils'

// turma, prova, aluno e correcao ficam todos debaixo de turmas
function menuAtivo(para: string, caminho: string) {
  if (para === '/') return caminho === '/' || /^\/(turmas|provas|alunos|correcoes)\//.test(caminho)
  return caminho === para || caminho.startsWith(para + '/')
}

export function Moldura() {
  const eu = useEu()
  const sair = useSair()
  const navegar = useNavigate()
  const local = useLocation()
  const qc = useQueryClient()
  const fila = useFila()
  const [perguntarSair, setPerguntarSair] = useState(false)
  const usuario = eu.data?.id

  // fila de fotos anda enquanto tem alguem logado, em qualquer tela
  useEffect(() => {
    if (usuario == null) return
    return ligar({
      cliente: qc,
      usuario,
      semSessao: () => {
        toast.error('Sua sessão acabou. Entre de novo para enviar as fotos da fila.')
        qc.removeQueries({ queryKey: chaves.eu })
        const aqui = window.location.pathname + window.location.search
        navegar(`/entrar?volta=${encodeURIComponent(aqui)}`, { replace: true })
      },
    })
  }, [usuario, qc, navegar])

  function sairDeVez() {
    sair.mutate(undefined, {
      onSuccess: () => navegar('/entrar', { replace: true }),
      // sem rede o servidor nao fica sabendo e a sessao continuaria valendo, entao nao sai
      onError: (e) => toast.error(e instanceof ErroApi && e.status === 0
        ? 'Sem internet. Para sair da conta é preciso estar conectado.'
        : mensagemDe(e)),
    })
  }

  if (eu.isPending) return <Carregando />
  if (eu.isError) {
    if (eu.error instanceof ErroApi && eu.error.status === 401) {
      return <Navigate to={`/entrar?volta=${encodeURIComponent(local.pathname + local.search)}`} replace />
    }
    return <ErroTela erro={eu.error} tentar={() => eu.refetch()} />
  }

  return (
    <div className="min-h-dvh">
      <header className="nao-imprime sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          <Link to="/" className="-ml-1 flex h-10 items-center gap-2 rounded-md px-1 font-semibold tracking-tight">
            <Marca animar className="size-8" />
            <span className="text-[17px]">Corretor</span>
          </Link>
          <nav className="ml-4 hidden items-center gap-1 sm:flex">
            {MENU.map((m) => (
              <Link
                key={m.para}
                to={m.para}
                aria-current={menuAtivo(m.para, local.pathname) ? 'page' : undefined}
                className={cn('flex h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground',
                  menuAtivo(m.para, local.pathname) && 'bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground')}
              >
                {m.rotulo}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <IndicadorFila />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="max-w-[55vw] gap-2 px-2" aria-label="Conta">
                  <UserRound />
                  <span className="truncate">{eu.data.nome.split(' ')[0]}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <div className="truncate font-medium text-foreground">{eu.data.nome}</div>
                  <div className="truncate text-xs text-muted-foreground">{eu.data.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {MENU.map((m) => (
                  <DropdownMenuItem key={m.para} onSelect={() => navegar(m.para)} className="sm:hidden">
                    <m.icone /> {m.rotulo}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator className="sm:hidden" />
                <OpcoesTema />
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => (pendentesDoUsuario(fila).length ? setPerguntarSair(true) : sairDeVez())}
                >
                  <LogOut /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <AlertDialog open={perguntarSair} onOpenChange={setPerguntarSair}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendentesDoUsuario(fila).length === 1 ? 'Há 1 foto na fila. Sair mesmo assim?' : `Há ${pendentesDoUsuario(fila).length} fotos na fila. Sair mesmo assim?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              As fotos continuam guardadas neste aparelho e são enviadas quando você entrar de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={sairDeVez}>Sair</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <main key={local.pathname} className="surgir mx-auto w-full max-w-6xl px-4 pt-5 pb-24">
        <Outlet />
      </main>
    </div>
  )
}
