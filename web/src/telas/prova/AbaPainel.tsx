import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Tooltip, XAxis, YAxis } from 'recharts'
import { GraficoResponsivo } from '@/componentes/GraficoResponsivo'
import { ChevronRight, PencilLine, TriangleAlert, UserX } from 'lucide-react'
import { useRelatorioProva } from '@/api/consultas'
import type { Prova, RelatorioProva } from '@/api/tipos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Quadro, Secao } from '@/componentes/Pecas'
import { celulaQuadro, gradeQuadros } from '@/componentes/quadros'
import { BotaoPlanilha } from '@/componentes/BotaoPlanilha'
import { BotaoImprimir, CabecalhoImpressao } from '@/componentes/Impressao'
import { ContadorAvisos, IconeAviso } from '@/componentes/Avisos'
import { AVISO, ICONE_AVISO, TIPOS_AVISO } from '@/componentes/cores'
import { nota } from '@/lib/formatar'
import { cn } from '@/lib/utils'
import { COR, DICA, EIXO } from '@/componentes/grafico'


export function AbaPainel({ prova }: { prova: Prova }) {
  const rel = useRelatorioProva(prova.id)
  if (rel.isPending) return <Carregando />
  if (rel.isError) return <ErroTela erro={rel.error} tentar={() => rel.refetch()} />
  const r = rel.data
  const total = r.alunos.length

  if (r.resumo.corrigidos === 0 && r.sem_aluno.length === 0) {
    return <Vazio frase="O painel aparece depois do primeiro cartão corrigido." />
  }

  return (
    <div className="flex flex-col gap-4" data-teste="painel">
      <CabecalhoImpressao titulo={prova.titulo} sub={`Painel da prova · turma ${prova.turma.nome}`} />
      <div className="flex flex-wrap justify-end gap-2">
        <BotaoImprimir />
        <BotaoPlanilha caminho={`/provas/${prova.id}/notas.xlsx`} />
      </div>
      <Numeros r={r} total={total} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Histograma r={r} />
        <PorQuestao r={r} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <BlocoAvisosProva r={r} />
        <PorConteudo r={r} />
      </div>
      {r.sem_aluno.length > 0 && <SemAluno r={r} />}
      <Alunos r={r} />
    </div>
  )
}

function Numeros({ r, total }: { r: RelatorioProva; total: number }) {
  const s = r.resumo
  const itens = [
    { rotulo: 'Maior', valor: nota(s.maior) },
    { rotulo: 'Menor', valor: nota(s.menor) },
    { rotulo: 'Mediana', valor: nota(s.mediana) },
    { rotulo: 'Acima de 60%', valor: s.aprovados === null ? '—' : `${s.aprovados}%` },
    { rotulo: 'Corrigidos', valor: `${s.corrigidos}${total ? ` de ${total}` : ''}` },
  ]
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(12rem,auto)_1fr]">
      <div className="rounded-xl border bg-card sombra-cartao p-4" data-teste="media">
        <div className="text-sm font-medium text-muted-foreground">Média da prova</div>
        <div className="flex items-baseline gap-2 numeros">
          <span className="text-6xl font-bold tracking-tight lg:text-7xl">{nota(s.media)}</span>
          <span className="text-xl text-muted-foreground">/ {nota(s.valor)}</span>
        </div>
      </div>
      <dl className={gradeQuadros(itens.length)}>
        {itens.map((i, n) => <Quadro key={i.rotulo} rotulo={i.rotulo} valor={i.valor} className={celulaQuadro(n, itens.length)} />)}
      </dl>
    </div>
  )
}

function Histograma({ r }: { r: RelatorioProva }) {
  const dados = r.resumo.histograma.map((f) => ({ faixa: `${nota(f.de)} a ${nota(f.ate)}`, n: f.n }))
  return (
    <Secao titulo="Distribuição das notas">
      <div className="h-64" role="img" aria-label="Quantos alunos em cada faixa de nota">
        <GraficoResponsivo>
          <BarChart data={dados} margin={{ top: 20, right: 4, left: -24, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={COR.grade} />
            <XAxis dataKey="faixa" tickLine={false} axisLine={false} interval={0} tick={EIXO} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={EIXO} />
            <Tooltip {...DICA} formatter={(v) => [v, 'alunos']} labelFormatter={(l) => `Nota de ${l}`} />
            <Bar dataKey="n" fill={COR.barra} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="n" position="top" fill={COR.rotulo} style={{ fontSize: 14, fontWeight: 600 }} />
            </Bar>
          </BarChart>
        </GraficoResponsivo>
      </div>
    </Secao>
  )
}

function PorQuestao({ r }: { r: RelatorioProva }) {
  const validas = r.resumo.por_questao.filter((q) => !q.anulada && q.acerto !== null)
  const pior = validas.length ? Math.min(...validas.map((q) => q.acerto as number)) : null
  const piores = validas.filter((q) => q.acerto === pior)
  const dados = r.resumo.por_questao.map((q) => ({
    q: String(q.numero),
    acerto: q.anulada ? 0 : (q.acerto ?? 0),
    anulada: q.anulada,
    pior: !q.anulada && q.acerto === pior,
  }))
  return (
    <Secao titulo="Acerto por questão">
      {pior !== null && (
        <p className="mb-2 text-[15px]">
          <span className="font-semibold text-errada-texto">
            {piores.length === 1 ? `Questão ${piores[0].numero}` : `Questões ${piores.map((q) => q.numero).join(', ')}`}
          </span>{' '}
          {piores.length === 1 ? 'teve' : 'tiveram'} menos acerto: {pior}%.
        </p>
      )}
      <div className="h-64" role="img" aria-label="Porcentagem de acerto de cada questão">
        <GraficoResponsivo>
          <BarChart data={dados} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={COR.grade} />
            <XAxis dataKey="q" tickLine={false} axisLine={false} interval={0} tick={EIXO} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tickLine={false} axisLine={false} tick={EIXO} />
            <Tooltip
              {...DICA}
              formatter={(v, _n, item) => [item.payload.anulada ? 'anulada' : `${v}%`, 'acerto']}
              labelFormatter={(l) => `Questão ${l}`}
            />
            <Bar dataKey="acerto" minPointSize={3} radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {dados.map((d) => <Cell key={d.q} fill={d.anulada ? COR.anulada : d.pior ? COR.pior : COR.barra} />)}
            </Bar>
          </BarChart>
        </GraficoResponsivo>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: COR.barra }} /> acerto</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: COR.pior }} /> menor acerto</span>
        {dados.some((d) => d.anulada) && <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: COR.anulada }} /> anulada</span>}
      </div>
    </Secao>
  )
}

function PorConteudo({ r }: { r: RelatorioProva }) {
  const itens = r.resumo.por_conteudo
  return (
    <Secao titulo="Aproveitamento por conteúdo">
      {itens.length === 0 ? (
        <p className="text-muted-foreground">Sem conteúdo nas questões. Dá para preencher no gabarito, em “Peso e conteúdo”.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {itens.map((c) => (
            <li key={c.conteudo}>
              <div className="mb-1 flex justify-between gap-2 text-[15px]">
                <span className="truncate font-medium">{c.conteudo}</span>
                <span className="font-semibold numeros">{c.aproveitamento === null ? '—' : `${c.aproveitamento}%`}</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${c.aproveitamento ?? 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  )
}

function BlocoAvisosProva({ r }: { r: RelatorioProva }) {
  const a = r.avisos
  const lista = a.lista
  return (
    <Secao
      titulo={<span className="flex items-center gap-2"><TriangleAlert className="size-5 text-dupla" /> Avisos de preenchimento</span>}
    >
      <div data-teste="avisos-prova">
        <dl className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIPOS_AVISO.map((t) => {
            const Icone = ICONE_AVISO[t]
            return (
              <div key={t} className={cn('rounded-lg px-3 py-2', a[t] > 0 ? AVISO[t].fundo : 'bg-muted/60')}>
                <dt className={cn('flex items-center gap-1.5 text-sm font-medium', a[t] > 0 ? AVISO[t].texto : 'text-muted-foreground')}>
                  <Icone className="size-4" /> {AVISO[t].plural}
                </dt>
                <dd className="text-3xl font-semibold numeros" data-teste={`total-${t}`}>{a[t]}</dd>
              </div>
            )
          })}
        </dl>
        {a.dupla > 0 && <p className="mb-2 text-sm text-muted-foreground">Marcação dupla vale zero na questão.</p>}
        {lista.length === 0 ? (
          <p className="text-muted-foreground">Nenhum aviso nesta prova.</p>
        ) : (
          <ul className="-mx-4 max-h-96 divide-y overflow-y-auto border-t">
            {lista.map((x, i) => (
              <li key={`${x.correcao_id}-${x.tipo}-${x.questao}-${i}`}>
                <Link to={`/correcoes/${x.correcao_id}`} className="flex items-start gap-2.5 px-4 py-2 hover:bg-muted/60">
                  <IconeAviso tipo={x.tipo} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {x.aluno ? `${x.aluno.numero}. ${x.aluno.nome}` : 'Cartão sem aluno'}
                    </div>
                    <div className="text-[15px] leading-snug">{x.texto}</div>
                  </div>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Secao>
  )
}

function SemAluno({ r }: { r: RelatorioProva }) {
  return (
    <Secao titulo={<span className="flex items-center gap-2"><UserX className="size-5 text-dupla" /> Cartões sem aluno</span>}>
      <p className="mb-2 text-sm text-muted-foreground">Estas notas só entram no resumo depois de escolher o aluno.</p>
      <ul className="-mx-4 divide-y border-t">
        {r.sem_aluno.map((s) => (
          <li key={s.correcao_id}>
            <Link to={`/correcoes/${s.correcao_id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-muted/60">
              <span className="flex-1">Cartão <span className="font-mono">{s.cartao}</span></span>
              <ContadorAvisos contagem={s.avisos} />
              <span className="text-xl font-semibold numeros">{nota(s.nota)}</span>
              <span className="text-sm font-medium text-primary">Escolher aluno</span>
            </Link>
          </li>
        ))}
      </ul>
    </Secao>
  )
}

function Alunos({ r }: { r: RelatorioProva }) {
  return (
    <Secao titulo="Alunos">
      <ul className="grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
        {r.alunos.map((a) => {
          const conteudo = (
            <>
              <span className="w-7 shrink-0 text-right text-muted-foreground numeros">{a.numero}</span>
              <div className="min-w-0 flex-1">
                <Link to={`/alunos/${a.id}`} className="block truncate hover:text-primary" data-teste="abrir-aluno">{a.nome}</Link>
                {a.situacao === 'corrigido' ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <ContadorAvisos contagem={a.avisos} />
                    {a.editada && <span className="inline-flex items-center gap-1"><PencilLine className="size-3.5" /> à mão</span>}
                  </div>
                ) : (
                  <div className="text-sm text-dupla-texto">falta corrigir</div>
                )}
              </div>
              <span className={cn('text-2xl font-semibold numeros', a.nota === null && 'text-muted-foreground')}>{nota(a.nota)}</span>
            </>
          )
          return (
            <li key={a.id} className="flex items-center gap-3 border-b py-2.5">
              {conteudo}
              {a.correcao_id && (
                <Link to={`/correcoes/${a.correcao_id}`} aria-label={`Abrir o cartão de ${a.nome}`} className="-mr-1 rounded-md p-1 text-muted-foreground hover:bg-muted">
                  <ChevronRight className="size-5" />
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </Secao>
  )
}
