import { Link, useParams } from 'react-router'
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { GraficoResponsivo } from '@/componentes/GraficoResponsivo'
import { ChevronRight } from 'lucide-react'
import { useConfig, usePainelEscola } from '@/api/consultas'
import type { PainelEscola } from '@/api/tipos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Quadro, Secao, Titulo } from '@/componentes/Pecas'
import { gradeQuadros } from '@/componentes/quadros'
import { BotaoImprimir, CabecalhoImpressao } from '@/componentes/Impressao'
import { GraficoMedias } from '@/componentes/GraficoMedias'
import { pontosDeMedia } from '@/componentes/pontosDeMedia'
import { data, nota } from '@/lib/formatar'
import { COR, DICA, EIXO } from '@/componentes/grafico'

// numero da barra dentro dela, no alto. em cima ficava encostado na linha tracejada do 6
function RotuloBarra({ x, y, width, height, value }: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) {
  const [bx, by, larg, alt] = [x, y, width, height].map(Number)
  if (![bx, by, larg, alt].every(Number.isFinite)) return null
  const v = Number(value)
  // altura da linha tracejada do 6 na mesma escala da barra
  const linha = v > 0 ? by + alt - (alt * 6) / v : NaN
  const bate = (base: number) => linha >= base - 15 && linha <= base + 5
  let dentro = alt >= 28
  if (bate(dentro ? by + 20 : by - 6)) dentro = !dentro && alt >= 28
  return (
    <text
      x={bx + larg / 2}
      y={dentro ? by + 20 : by - 6}
      textAnchor="middle"
      fill={dentro ? COR.dentro : COR.rotulo}
      style={{ fontSize: 14, fontWeight: 600 }}
    >
      {nota(v)}
    </text>
  )
}

export function TelaEscola() {
  const id = Number(useParams().id)
  const painel = usePainelEscola(id)
  const config = useConfig()
  if (painel.isPending) return <Carregando />
  if (painel.isError) return <ErroTela erro={painel.error} tentar={() => painel.refetch()} />
  const p = painel.data
  const corte = Math.round((config.data?.aprovacao ?? 0.6) * 100)
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`)

  return (
    <div className="flex flex-col gap-4" data-teste="painel-escola">
      <CabecalhoImpressao titulo={p.escola.nome} sub="Painel da escola" />
      <Titulo
        semImpressao
        acoes={<BotaoImprimir />}
        voltar="Escolas"
        voltarPara="/escolas"
        titulo={p.escola.nome}
        sub={<span>Código de convite <span className="font-mono tracking-wider text-foreground" data-teste="codigo-escola">{p.escola.codigo}</span></span>}
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(12rem,auto)_1fr]">
        <div className="rounded-xl border bg-card sombra-cartao p-4">
          <div className="text-sm font-medium text-muted-foreground">Média da escola (0 a 10)</div>
          <div className="text-6xl font-bold tracking-tight numeros lg:text-7xl">{nota(p.media_10)}</div>
        </div>
        <dl className={gradeQuadros(4)}>
          <Quadro rotulo="Aprovação" valor={pct(p.aprovados)} teste="aprovacao-escola" />
          <Quadro rotulo="Turmas" valor={p.turmas.length} />
          <Quadro rotulo="Abaixo de 6" valor={p.abaixo_da_media} />
          <Quadro rotulo="Membros" valor={p.membros.length} />
        </dl>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">Aprovação: nota de {corte}% do valor ou mais.</p>

      {p.turmas.length === 0 ? (
        <Vazio frase="Nenhuma turma está ligada a esta escola ainda." />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          {p.turmas.filter((t) => t.media_10 !== null).length >= 2 && <MediaPorTurma turmas={p.turmas} />}
          <Secao titulo="Turmas" className="quebra-livre">
            <ul className="-mx-4 divide-y border-t">
              {p.turmas.map((t) => (
                <li key={t.id} data-teste="turma-escola">
                  <Link to={`/turmas/${t.id}`} className="flex items-start gap-3 px-4 py-2.5 hover:bg-muted/60">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{t.nome}</div>
                      <div className="text-sm text-muted-foreground">
                        {t.dono.nome} · {t.alunos} {t.alunos === 1 ? 'aluno' : 'alunos'} · aprovação <span data-teste="aprovacao-turma">{pct(t.aprovados)}</span>
                      </div>
                      {t.provas.length > 0 && (
                        <ul className="mt-1 text-sm numeros">
                          {t.provas.map((x) => (
                            <li key={x.id} className="flex justify-between gap-2" data-teste="prova-escola">
                              <span className="truncate text-muted-foreground">{x.titulo}{x.data ? ` (${data(x.data)})` : ''}</span>
                              <span className="shrink-0">{nota(x.media_10)} <span className="inline-block w-12 text-right text-muted-foreground" data-teste="aprovacao-prova">{pct(x.aprovados)}</span></span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <span className="text-2xl font-semibold numeros" data-teste="media-turma">{nota(t.media_10)}</span>
                    <ChevronRight className="mt-1.5 size-4 shrink-0 text-muted-foreground" />
                  </Link>
                  <EvolucaoTurma provas={t.provas} nome={t.nome} />
                </li>
              ))}
            </ul>
          </Secao>
        </div>
      )}

      <Secao titulo="Membros">
        <ul className="divide-y" data-teste="membros">
          {p.membros.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.nome}</div>
                <div className="truncate text-sm text-muted-foreground">{m.email}</div>
              </div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{m.papel}</span>
            </li>
          ))}
        </ul>
      </Secao>
    </div>
  )
}

function EvolucaoTurma({ provas, nome }: { provas: PainelEscola['turmas'][number]['provas']; nome: string }) {
  const dados = pontosDeMedia(provas)
  if (dados.length < 2) return null
  return (
    <div className="px-4 pb-3">
      <div className="mb-1 text-sm text-muted-foreground">Média de cada prova</div>
      <GraficoMedias dados={dados} altura={130} rotulo={`Média de cada prova da turma ${nome}, na ordem da data`} teste="grafico-turma-escola" />
    </div>
  )
}

function MediaPorTurma({ turmas }: { turmas: PainelEscola['turmas'] }) {
  const dados = turmas.filter((t) => t.media_10 !== null).map((t) => ({ turma: t.nome, media: t.media_10 as number }))
  return (
    <Secao titulo="Média por turma">
      <div className="h-64" role="img" aria-label="Média de cada turma, de 0 a 10" data-teste="grafico-escola">
        <GraficoResponsivo>
          <BarChart data={dados} margin={{ top: 20, right: 4, left: -24, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={COR.grade} />
            <XAxis dataKey="turma" tickLine={false} axisLine={false} interval={0} tick={EIXO} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
            <YAxis domain={[0, 10]} ticks={[0, 2.5, 5, 7.5, 10]} tickLine={false} axisLine={false} tick={EIXO} />
            <Tooltip {...DICA} formatter={(v) => [nota(Number(v)), 'média']} />
            <ReferenceLine y={6} stroke={COR.ref} strokeDasharray="5 4" />
            <Bar dataKey="media" fill={COR.barra} radius={[4, 4, 0, 0]} minPointSize={2} isAnimationActive={false}>
              <LabelList dataKey="media" content={RotuloBarra} />
            </Bar>
          </BarChart>
        </GraficoResponsivo>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Linha tracejada: média 6, a aprovação.</p>
    </Secao>
  )
}
