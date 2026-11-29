import { Link } from 'react-router'
import { useRelatorioTurma } from '@/api/consultas'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Secao } from '@/componentes/Pecas'
import { BotaoPlanilha } from '@/componentes/BotaoPlanilha'
import { BotaoImprimir, CabecalhoImpressao } from '@/componentes/Impressao'
import type { RelatorioTurma } from '@/api/tipos'
import { GraficoMedias } from '@/componentes/GraficoMedias'
import { pontosDeMedia } from '@/componentes/pontosDeMedia'
import { nota } from '@/lib/formatar'
import { cn } from '@/lib/utils'

export function AbaRelatorioTurma({ turmaId }: { turmaId: number }) {
  const rel = useRelatorioTurma(turmaId)
  if (rel.isPending) return <Carregando />
  if (rel.isError) return <ErroTela erro={rel.error} tentar={() => rel.refetch()} />
  const r = rel.data
  if (r.provas.length === 0) return <Vazio frase="Sem provas ainda, então não há relatório." />

  return (
    <div className="flex flex-col gap-4">
      <CabecalhoImpressao titulo={`Relatório da turma ${r.turma.nome}`} sub={`${r.provas.length} ${r.provas.length === 1 ? 'prova' : 'provas'}`} />
      <div className="flex flex-wrap justify-end gap-2">
        <BotaoImprimir />
        <BotaoPlanilha caminho={`/turmas/${turmaId}/notas.xlsx`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="rounded-xl border bg-card sombra-cartao p-4">
          <div className="text-sm text-muted-foreground">Média da turma (0 a 10)</div>
          <div className="mt-1 text-5xl font-semibold tracking-tight numeros">{nota(r.media_10)}</div>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {r.provas.map((p) => (
            <li key={p.id} className="flex">
              <Link to={`/provas/${p.id}?aba=painel`} className="flex w-full flex-col justify-center rounded-xl border bg-card sombra-cartao p-4 transition-colors duration-150 hover:border-primary/40">
                <div className="truncate font-medium">{p.titulo}</div>
                <div className="mt-1 flex items-baseline gap-3 numeros">
                  <span className="text-2xl font-semibold">{nota(p.media)}</span>
                  <span className="text-sm text-muted-foreground">
                    de {nota(p.valor)} · {p.corrigidos} corrigidos{p.aprovados !== null && ` · ${p.aprovados}% acima de 60%`}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <Evolucao r={r} />

      <Secao titulo="Notas por aluno">
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full text-left numeros">
            <thead>
              <tr className="border-b text-sm text-muted-foreground">
                <th className="hidden py-2 pr-3 align-bottom font-medium sm:table-cell">Nº</th>
                {/* o nome fica parado quando as notas rolam pro lado no celular */}
                <th className="sticky left-0 z-10 bg-card py-2 pr-3 align-bottom font-medium">Aluno</th>
                {r.provas.map((p) => (
                  <th key={p.id} className="w-24 min-w-24 py-2 pr-3 text-right align-bottom font-medium leading-tight text-balance" title={p.titulo}>{p.titulo}</th>
                ))}
                <th className="py-2 text-right align-bottom font-medium" title="média de 0 a 10">Média</th>
              </tr>
            </thead>
            <tbody>
              {r.alunos.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="hidden py-2 pr-3 text-muted-foreground sm:table-cell">{a.numero}</td>
                  <td className="sticky left-0 z-10 max-w-40 truncate bg-card py-2 pr-3 sm:max-w-none sm:whitespace-normal">
                    <Link to={`/alunos/${a.id}`} className="hover:text-primary hover:underline" data-teste="abrir-aluno">{a.nome}</Link>
                  </td>
                  {r.provas.map((p) => {
                    const v = a.notas[String(p.id)]
                    return (
                      <td key={p.id} className={cn('py-2 pr-3 text-right', v === null && 'text-muted-foreground')}>
                        {v === null || v === undefined ? 'falta' : nota(v)}
                      </td>
                    )
                  })}
                  <td className="py-2 text-right font-semibold">{nota(a.media_10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>
    </div>
  )
}

function Evolucao({ r }: { r: RelatorioTurma }) {
  const dados = pontosDeMedia(r.provas)
  if (dados.length < 2) return null
  return (
    <Secao titulo="Média de cada prova (nota de 0 a 10)">
      <GraficoMedias dados={dados} rotulo="Média da turma em cada prova, na ordem da data" teste="grafico-turma" />
      <p className="mt-2 text-sm text-muted-foreground">Linha tracejada: média 6, a aprovação.</p>
    </Secao>
  )
}
