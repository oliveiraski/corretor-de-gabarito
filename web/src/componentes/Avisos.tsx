import { TriangleAlert } from 'lucide-react'
import type { Aviso, ContagemAvisos, TipoAviso } from '@/api/tipos'
import { cn } from '@/lib/utils'
import { AVISO, ICONE_AVISO, TIPOS_AVISO } from './cores'
import { totalAvisos } from './contagem'


export function IconeAviso({ tipo, className }: { tipo: TipoAviso; className?: string }) {
  const Icone = ICONE_AVISO[tipo]
  return <Icone className={cn('size-5 shrink-0', AVISO[tipo].texto, className)} aria-hidden />
}

export function ItemAviso({ aviso, className }: { aviso: Aviso; className?: string }) {
  const a = AVISO[aviso.tipo]
  return (
    <div className={cn('flex items-start gap-2.5 rounded-lg px-3 py-2', a.fundo, className)}>
      <IconeAviso tipo={aviso.tipo} className="mt-px" />
      {/* no celular a etiqueta desce pra baixo do texto, senao espreme a frase */}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-start sm:gap-2.5">
        <span className="min-w-0 flex-1 text-[15px] leading-snug">{aviso.texto}</span>
        <span className={cn('shrink-0 text-xs font-semibold uppercase tracking-wide sm:mt-0.5', a.texto)}>{a.rotulo}</span>
      </span>
    </div>
  )
}

// bloco em destaque com todos os avisos de uma correcao
export function BlocoAvisos({ avisos, aoEscolher, className }: {
  avisos: Aviso[]
  aoEscolher?: (a: Aviso) => void
  className?: string
}) {
  if (!avisos.length) return null
  const temDupla = avisos.some((a) => a.tipo === 'dupla')
  return (
    <section
      className={cn('rounded-xl border bg-card sombra-cartao p-3', className)}
      aria-label="Avisos de preenchimento"
      data-teste="avisos"
    >
      <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
        <TriangleAlert className="size-5 text-dupla" />
        {avisos.length === 1 ? '1 aviso de preenchimento' : `${avisos.length} avisos de preenchimento`}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {avisos.map((a, i) => (
          <li key={`${a.tipo}-${a.questao}-${i}`}>
            {aoEscolher && a.questao ? (
              <button type="button" className="block w-full rounded-lg text-left hover:brightness-95" onClick={() => aoEscolher(a)}>
                <ItemAviso aviso={a} />
              </button>
            ) : (
              <ItemAviso aviso={a} />
            )}
          </li>
        ))}
      </ul>
      {temDupla && <p className="mt-2 text-sm text-muted-foreground">Marcação dupla vale zero na questão.</p>}
    </section>
  )
}

// etiquetas com o numero de cada tipo, pra lista e painel
export function ContadorAvisos({ contagem, grande }: { contagem: ContagemAvisos | null | undefined; grande?: boolean }) {
  if (!contagem || totalAvisos(contagem) === 0) {
    return <span className="text-sm text-muted-foreground">{contagem ? 'sem avisos' : ''}</span>
  }
  return (
    <span className="inline-flex flex-wrap gap-1">
      {TIPOS_AVISO.filter((t) => contagem[t] > 0).map((t) => (
        <span
          key={t}
          title={AVISO[t].rotulo}
          className={cn('inline-flex items-center gap-1 rounded-full font-medium numeros',
            grande ? 'px-2.5 py-1 text-sm' : 'px-2 py-0.5 text-xs', AVISO[t].fundo)}
        >
          <IconeAviso tipo={t} className={grande ? 'size-4' : 'size-3.5'} />
          {contagem[t]} {AVISO[t].rotulo.toLowerCase()}
        </span>
      ))}
    </span>
  )
}
