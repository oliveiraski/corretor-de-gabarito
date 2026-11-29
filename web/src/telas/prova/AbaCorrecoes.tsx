import { useState } from 'react'
import { Link } from 'react-router'
import { Camera, CheckCircle2, ChevronRight, ListChecks, PencilLine, UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCorrecoes } from '@/api/consultas'
import type { Prova } from '@/api/tipos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { ContadorAvisos } from '@/componentes/Avisos'
import { contarAvisos } from '@/componentes/contagem'
import { IlusCamera } from '@/componentes/Ilustracoes'
import { hora, nota } from '@/lib/formatar'

export function AbaCorrecoes({ prova, podeAlterar }: { prova: Prova; podeAlterar: boolean }) {
  const correcoes = useCorrecoes(prova.id)
  const [soFalta, setSoFalta] = useState(false)
  if (correcoes.isPending) return <Carregando />
  if (correcoes.isError) return <ErroTela erro={correcoes.error} tentar={() => correcoes.refetch()} />
  const lista = correcoes.data

  if (lista.length === 0) {
    return (
      <Vazio
        ilustracao={<IlusCamera />}
        frase="Nenhum cartão corrigido ainda."
        acao={podeAlterar && (
          <Button asChild><Link to={`/provas/${prova.id}/corrigir`}><Camera /> Corrigir cartões</Link></Button>
        )}
      />
    )
  }

  const faltam = lista.filter((c) => !c.conferida)
  const mostrar = soFalta ? faltam : lista

  return (
    <>
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-teste="resumo-conferencia">
      <span className="text-[15px]">
        <span className="font-semibold numeros">{lista.length - faltam.length} de {lista.length}</span>
        <span className="text-muted-foreground"> conferidas</span>
      </span>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={soFalta} onChange={(e) => setSoFalta(e.target.checked)} data-teste="so-falta" />
        Só as que faltam
      </label>
      {podeAlterar && faltam.length > 0 && (
        <Button asChild size="sm" className="ml-auto" data-teste="conferir-sequencia">
          <Link to={`/correcoes/${faltam[0].id}?conferir=1`}><ListChecks /> Conferir em sequência</Link>
        </Button>
      )}
    </div>
    {mostrar.length === 0 ? (
      <Vazio frase="Todas as correções já foram conferidas." />
    ) : (
    <ul className="divide-y rounded-xl border bg-card sombra-cartao" data-teste="lista-correcoes">
      {mostrar.map((c) => (
        <li key={c.id}>
          <Link to={`/correcoes/${c.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-muted/60 sm:px-4">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">
                {c.aluno ? `${c.aluno.numero}. ${c.aluno.nome}` : (
                  <span className="inline-flex items-center gap-1.5 text-dupla-texto"><UserX className="size-4" /> Cartão {c.cartao} sem aluno</span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="numeros">{hora(c.atualizado_em)}</span>
                {prova.versoes > 1 && <span>Versão {c.versao}</span>}
                {c.conferida
                  ? <span className="inline-flex items-center gap-1 text-certa-texto" data-teste="conferida"><CheckCircle2 className="size-3.5" /> conferida</span>
                  : <span className="rounded-full bg-muted px-2 text-xs">a conferir</span>}
                {c.editada && <span className="inline-flex items-center gap-1"><PencilLine className="size-3.5" /> corrigida à mão</span>}
                <ContadorAvisos contagem={contarAvisos(c.avisos)} />
              </div>
            </div>
            <div className="text-right numeros">
              <div className="text-2xl font-bold">{nota(c.nota)}</div>
              <div className="text-xs text-muted-foreground">de {nota(c.valor)}</div>
            </div>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
    )}
    </>
  )
}
