import { Link, useParams } from 'react-router'
import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { GraficoResponsivo } from '@/componentes/GraficoResponsivo'
import { ChevronRight, ExternalLink } from 'lucide-react'
import { useBoletim } from '@/api/consultas'
import type { Boletim } from '@/api/tipos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Secao, Titulo } from '@/componentes/Pecas'
import { BotaoImprimir, CabecalhoImpressao } from '@/componentes/Impressao'
import { data, nota } from '@/lib/formatar'
import { cn } from '@/lib/utils'
import { COR, DICA, EIXO } from '@/componentes/grafico'


export function TelaAluno() {
  const id = Number(useParams().id)
  const b = useBoletim(id)
  if (b.isPending) return <Carregando />
  if (b.isError) return <ErroTela erro={b.error} tentar={() => b.refetch()} />
  const r = b.data
  const corrigidas = r.provas.filter((p) => p.nota !== null)

  return (
    <div className="flex flex-col gap-4" data-teste="boletim">
      <CabecalhoImpressao titulo={`Boletim de ${r.aluno.nome}`} sub={`${r.turma.nome}${r.aluno.matricula ? ` · Matr. ${r.aluno.matricula}` : ''}`} />
      <Titulo
        semImpressao
        acoes={<BotaoImprimir />}
        voltar={r.turma.nome}
        voltarPara={`/turmas/${r.turma.id}`}
        titulo={`${r.aluno.numero}. ${r.aluno.nome}`}
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{r.turma.nome}</span>
            {r.aluno.matricula && <span>Matr. {r.aluno.matricula}</span>}
            <a
              href={`/a/${r.aluno.codigo}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono tracking-wide hover:text-primary"
              title="Código do portal do aluno"
              data-teste="codigo-portal"
            >
              {r.aluno.codigo} <ExternalLink className="size-3.5" />
            </a>
          </span>
        }
      />

      {r.provas.length === 0 ? (
        <Vazio frase="Esta turma ainda não tem provas. O boletim aparece quando houver a primeira." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-[minmax(12rem,auto)_1fr]">
            <div className="rounded-xl border bg-card sombra-cartao p-4">
              <div className="text-sm font-medium text-muted-foreground">Média (0 a 10)</div>
              <div className="text-6xl font-bold tracking-tight numeros" data-teste="media-aluno">{nota(r.media_10)}</div>
            </div>
            <div className="rounded-xl border bg-card sombra-cartao p-4">
              <div className="text-sm font-medium text-muted-foreground">Provas corrigidas</div>
              <div className="text-3xl font-semibold numeros">
                {corrigidas.length} <span className="text-lg font-normal text-muted-foreground">de {r.provas.length}</span>
              </div>
            </div>
          </div>

          <Secao titulo="Notas por prova">
            <ul className="-mx-4 divide-y border-t" data-teste="provas-aluno">
              {r.provas.map((p) => {
                const miolo = (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{p.titulo}</div>
                      <div className="text-sm text-muted-foreground numeros">
                        {[data(p.data), p.acertos !== null ? `${p.acertos} de ${p.total} acertos` : null,
                          p.media_turma !== null ? `turma ${nota(p.media_turma)}` : null].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {p.nota === null ? (
                      <span className="text-sm text-dupla-texto">falta corrigir</span>
                    ) : (
                      <div className="flex items-baseline gap-1 numeros" data-teste="nota-prova">
                        <span className="text-2xl font-semibold">{nota(p.nota)}</span>
                        <span className="text-sm text-muted-foreground">/ {nota(p.valor)}</span>
                      </div>
                    )}
                    {p.correcao_id && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
                  </>
                )
                return (
                  <li key={p.id}>
                    {p.correcao_id ? (
                      <Link to={`/correcoes/${p.correcao_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">{miolo}</Link>
                    ) : (
                      <div className="flex items-center gap-3 px-4 py-3">{miolo}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </Secao>

          <div className="grid gap-4 lg:grid-cols-2">
            <Evolucao r={r} />
            <PorConteudo r={r} />
          </div>
        </>
      )}
    </div>
  )
}

function Evolucao({ r }: { r: Boletim }) {
  const dados = r.provas
    .filter((p) => p.nota_10 !== null)
    .map((p) => ({ prova: p.titulo, aluno: p.nota_10, turma: p.media_turma_10 }))
  return (
    <Secao titulo="Evolução (nota de 0 a 10)">
      {dados.length === 0 ? (
        <p className="text-muted-foreground">O gráfico aparece quando houver uma prova corrigida.</p>
      ) : (
        <div className="h-64" role="img" aria-label="Nota do aluno em cada prova, comparada com a média da turma" data-teste="grafico-evolucao">
          <GraficoResponsivo>
            <LineChart data={dados} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="prova" padding={{ left: 24, right: 24 }} tickLine={false} axisLine={false} interval={0} tick={EIXO} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
              <YAxis domain={[0, 10]} ticks={[0, 2.5, 5, 7.5, 10]} tickLine={false} axisLine={false} tick={EIXO} />
              <Tooltip {...DICA} formatter={(v) => nota(Number(v))} />
              <Legend verticalAlign="bottom" height={28} formatter={(v) => <span style={{ color: COR.rotulo }}>{v}</span>} />
              <Line type="monotone" dataKey="turma" name="Média da turma" stroke={COR.ref} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3, fill: COR.ref, stroke: COR.ref }} isAnimationActive={false} />
              <Line type="monotone" dataKey="aluno" name="Aluno" stroke={COR.barra} strokeWidth={3} dot={{ r: 5, fill: 'var(--card)', stroke: COR.barra, strokeWidth: 2 }} isAnimationActive={false} />
            </LineChart>
          </GraficoResponsivo>
        </div>
      )}
    </Secao>
  )
}

function PorConteudo({ r }: { r: Boletim }) {
  const itens = r.por_conteudo
  return (
    <Secao titulo="Aproveitamento por conteúdo">
      {itens.length === 0 ? (
        <p className="text-muted-foreground">Sem conteúdo nas questões, então não há o que mostrar aqui.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-teste="por-conteudo">
          {itens.map((c) => (
            <li key={c.conteudo}>
              <div className="mb-1 flex justify-between gap-2 text-[15px]">
                <span className="truncate font-medium">{c.conteudo}</span>
                <span className={cn('font-semibold numeros', c.aproveitamento === null && 'text-muted-foreground')}>
                  {c.aproveitamento === null ? '—' : `${c.aproveitamento}%`}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${c.aproveitamento ?? 0}%` }} />
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground numeros">{nota(c.pontos)} de {nota(c.possivel)} pontos</div>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  )
}
