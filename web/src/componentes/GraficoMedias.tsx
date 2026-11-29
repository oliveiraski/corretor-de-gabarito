import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { GraficoResponsivo } from '@/componentes/GraficoResponsivo'
import { data, nota } from '@/lib/formatar'
import type { PontoMedia } from '@/componentes/pontosDeMedia'
import { COR, EIXO } from '@/componentes/grafico'


type Props = { dados: PontoMedia[]; altura?: number; rotulo: string; teste?: string }

// linha da media de 0 a 10 por prova, com a referencia tracejada em 6
export function GraficoMedias({ dados, altura = 256, rotulo, teste }: Props) {
  const pequeno = altura < 200
  return (
    <div style={{ height: altura }} role="img" aria-label={rotulo} data-teste={teste}>
      <GraficoResponsivo>
        <LineChart data={dados} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={COR.grade} />
          <XAxis dataKey="prova" padding={{ left: 24, right: 24 }} tickLine={false} axisLine={false} interval={0} tick={EIXO} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
          <YAxis domain={[0, 10]} ticks={pequeno ? [0, 5, 10] : [0, 2.5, 5, 7.5, 10]} tickLine={false} axisLine={false} tick={EIXO} />
          <Tooltip
            content={({ active, payload }) => {
              const d = active ? payload?.[0]?.payload : null
              if (!d) return null
              return (
                <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground numeros">
                  <div className="font-medium">{d.prova}</div>
                  {d.data && <div className="text-muted-foreground">{data(d.data)}</div>}
                  <div>Média: {nota(d.media)}</div>
                </div>
              )
            }}
          />
          <ReferenceLine y={6} stroke={COR.ref} strokeDasharray="5 4" />
          <Line type="monotone" dataKey="media" name="Média" stroke={COR.barra} strokeWidth={pequeno ? 2 : 3} dot={{ r: pequeno ? 4 : 5, fill: 'var(--card)', stroke: COR.barra, strokeWidth: 2 }} activeDot={{ r: pequeno ? 5 : 6, fill: COR.barra, stroke: 'var(--card)' }} isAnimationActive={false} />
        </LineChart>
      </GraficoResponsivo>
    </div>
  )
}
