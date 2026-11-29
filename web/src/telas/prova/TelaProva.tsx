import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Camera, Eye, EyeOff, MoreHorizontal, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { lazy, Suspense, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useApagarProva, useProva, usePublicar } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Prova } from '@/api/tipos'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { Abas, Titulo } from '@/componentes/Pecas'
import { data } from '@/lib/formatar'
import { AbaGabarito } from './AbaGabarito'
import { AbaCartoes } from './AbaCartoes'
import { AbaCorrecoes } from './AbaCorrecoes'

// o painel leva os graficos, carrega so quando abre
import { importar } from '@/lib/carregar'

const AbaPainel = lazy(() => importar(() => import('./AbaPainel')).then((m) => ({ default: m.AbaPainel })))

type Aba = 'gabarito' | 'cartoes' | 'correcoes' | 'painel'

export function TelaProva() {
  const id = Number(useParams().id)
  const prova = useProva(id)
  const [busca, setBusca] = useSearchParams()

  if (prova.isPending) return <Carregando />
  if (prova.isError) return <ErroTela erro={prova.error} tentar={() => prova.refetch()} />
  const p = prova.data
  const podeAlterar = p.papel !== 'coordenador'
  const aba = (busca.get('aba') as Aba) || (p.corrigidos > 0 ? 'painel' : 'gabarito')

  return (
    <>
      <Titulo
        voltar={p.turma.nome}
        voltarPara={`/turmas/${p.turma.id}?aba=provas`}
        titulo={p.titulo}
        sub={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {p.publicada
              ? <span className="rounded-full bg-accent px-2 py-0.5 text-sm font-medium text-accent-foreground">publicada no portal</span>
              : <span className="rounded-full bg-muted px-2 py-0.5 text-sm">não publicada</span>}
            <span className="numeros">
              {[data(p.data), `${p.n} questões`, p.versoes > 1 ? `${p.versoes} versões` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        }
        semImpressao={aba === 'painel'}
        acoes={podeAlterar && (
          <>
            <Button asChild size="lg">
              <Link to={`/provas/${p.id}/corrigir`}><Camera /> Corrigir</Link>
            </Button>
            <BotaoPublicar prova={p} />
            <MenuProva prova={p} />
          </>
        )}
      />
      <Abas<Aba>
        abas={[
          { id: 'gabarito', rotulo: 'Gabarito' },
          { id: 'cartoes', rotulo: 'Cartões', contador: p.cartoes },
          { id: 'correcoes', rotulo: 'Correções', contador: p.corrigidos },
          { id: 'painel', rotulo: 'Painel' },
        ]}
        atual={aba}
        aoMudar={(a) => setBusca({ aba: a }, { replace: true })}
      />
      <div key={aba} className="aparecer">
        {aba === 'gabarito' && <AbaGabarito key={p.id} prova={p} podeAlterar={podeAlterar} />}
        {aba === 'cartoes' && <AbaCartoes prova={p} podeAlterar={podeAlterar} />}
        {aba === 'correcoes' && <AbaCorrecoes prova={p} podeAlterar={podeAlterar} />}
        {aba === 'painel' && <Suspense fallback={<Carregando />}><AbaPainel prova={p} /></Suspense>}
      </div>
    </>
  )
}

function BotaoPublicar({ prova }: { prova: Prova }) {
  const publicar = usePublicar(prova.id)
  return (
    <Button
      variant="outline"
      size="lg"
      disabled={publicar.isPending}
      data-teste="publicar"
      onClick={() =>
        publicar.mutate(!prova.publicada, {
          onSuccess: (r) => toast.success(r.publicada ? 'Prova publicada: os alunos já veem a nota no portal.' : 'Prova tirada do portal.'),
          onError: (e) => toast.error(mensagemDe(e)),
        })
      }
    >
      {prova.publicada ? <><EyeOff /> Despublicar</> : <><Eye /> Publicar</>}
    </Button>
  )
}

function MenuProva({ prova }: { prova: Prova }) {
  const [apagando, setApagando] = useState(false)
  const apagar = useApagarProva(prova.id, prova.turma.id)
  const navegar = useNavigate()
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-lg" aria-label="Opções da prova"><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onSelect={() => setApagando(true)}>
            <Trash2 /> Apagar prova
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={apagando} onOpenChange={setApagando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar a prova {prova.titulo}?</AlertDialogTitle>
            <AlertDialogDescription>
              Some a prova com os cartões, as {prova.corrigidos} correções e as fotos. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => apagar.mutate(undefined, {
                onSuccess: () => { toast.success('Prova apagada.'); navegar(`/turmas/${prova.turma.id}?aba=provas`, { replace: true }) },
                onError: (e) => toast.error(mensagemDe(e)),
              })}
            >
              Apagar prova
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
