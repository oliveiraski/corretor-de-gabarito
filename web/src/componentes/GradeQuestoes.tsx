import type { Aviso, QuestaoCorrigida } from '@/api/tipos'
import { cn } from '@/lib/utils'
import { ESTADO } from './cores'
import { IconeAviso } from './Avisos'

// uma celula por questao, na ordem original, com a cor do estado
export function GradeQuestoes({ questoes, avisos = [], aoTocar, destaque }: {
  questoes: QuestaoCorrigida[]
  avisos?: Aviso[]
  aoTocar?: (q: QuestaoCorrigida) => void
  destaque?: number | null
}) {
  const fracas = new Set(avisos.filter((a) => a.tipo === 'duvidosa').map((a) => a.questao))
  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2" data-teste="grade">
      {questoes.map((q) => {
        const e = ESTADO[q.estado]
        const fraca = fracas.has(q.numero)
        const corpo = (
          <>
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground numeros">
              <span>{q.numero}</span>
              {fraca && <IconeAviso tipo="duvidosa" className="size-4" />}
            </div>
            <div className={cn('mt-0.5 text-2xl leading-none font-bold', e.texto)}>
              {q.estado === 'branco' ? '–' : q.marcada.split('').join('+') || '–'}
            </div>
            <div className={cn('mt-1 truncate text-[11px] font-medium', e.texto)}>
              {q.estado === 'certa' ? 'certa'
                : q.estado === 'anulada' ? 'anulada'
                : q.estado === 'dupla' ? 'dupla · zero'
                : q.estado === 'branco' ? `branco · ${q.corretas}`
                : `certa: ${q.corretas.split('').join('/')}`}
            </div>
          </>
        )
        const classe = cn(
          'block w-full rounded-lg border px-2 py-1.5 text-left',
          e.fundo, e.borda,
          fraca && 'ring-2 ring-duvidosa ring-offset-1',
          destaque === q.numero && 'ring-2 ring-primary ring-offset-2',
        )
        return (
          <li key={q.numero} data-estado={q.estado} data-questao={q.numero}>
            {aoTocar ? (
              <button
                type="button"
                className={cn(classe, 'transition hover:brightness-95')}
                onClick={() => aoTocar(q)}
                aria-label={`Questão ${q.numero}: ${e.rotulo}${q.marcada ? `, marcada ${q.marcada}` : ''}. Tocar para mudar`}
              >
                {corpo}
              </button>
            ) : (
              <div className={classe} title={e.rotulo}>{corpo}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function LegendaEstados() {
  const itens: [keyof typeof ESTADO, string][] = [
    ['certa', 'certa'], ['errada', 'errada'], ['dupla', 'marcação dupla (vale zero)'], ['branco', 'em branco ou anulada'],
  ]
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      {itens.map(([k, t]) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className={cn('size-3 rounded-sm', ESTADO[k].ponto)} /> {t}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5"><IconeAviso tipo="duvidosa" className="size-4" /> marcação fraca ou incompleta</span>
    </div>
  )
}
