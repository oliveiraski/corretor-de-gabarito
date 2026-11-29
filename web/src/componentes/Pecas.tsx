import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nota as fmtNota } from '@/lib/formatar'

export function Titulo({ voltar, voltarPara, titulo, sub, acoes, semImpressao }: {
  voltar?: string
  voltarPara?: string
  titulo: ReactNode
  sub?: ReactNode
  acoes?: ReactNode
  semImpressao?: boolean
}) {
  return (
    <div className={cn('mb-5', semImpressao && 'nao-imprime')}>
      {voltar && voltarPara && (
        <Link to={voltarPara} className="mb-1 inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" /> {voltar}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{titulo}</h1>
          {sub && <div className="mt-1 text-muted-foreground">{sub}</div>}
        </div>
        {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
      </div>
    </div>
  )
}

export function Nota({ nota, valor, tamanho = 'g', className }: {
  nota: number | null | undefined
  valor: number
  tamanho?: 'm' | 'g' | 'gg'
  className?: string
}) {
  const t = { m: 'text-3xl', g: 'text-5xl', gg: 'text-7xl' }[tamanho]
  return (
    <div className={cn('flex items-baseline gap-1.5 numeros', className)} data-teste="nota">
      <span className={cn('font-bold tracking-tight', t)}>{fmtNota(nota)}</span>
      <span className="text-lg text-muted-foreground">/ {fmtNota(valor)}</span>
    </div>
  )
}

export function Secao({ titulo, acoes, children, className }: {
  titulo?: ReactNode
  acoes?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border bg-card sombra-cartao p-4', className)}>
      {(titulo || acoes) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titulo && <h2 className="text-lg font-semibold">{titulo}</h2>}
          {acoes}
        </div>
      )}
      {children}
    </section>
  )
}

// quadro de um numero so, com o rotulo em cima. vai dentro de um <dl>
export function Quadro({ rotulo, valor, teste, className, children }: {
  rotulo: ReactNode
  valor: ReactNode
  teste?: string
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('rounded-xl border bg-card px-4 py-3 sombra-cartao', className)}>
      <dt className="text-sm text-muted-foreground">{rotulo}</dt>
      <dd className="text-3xl font-semibold tracking-tight numeros" data-teste={teste}>{valor}</dd>
      {children}
    </div>
  )
}

export function Abas<T extends string>({ abas, atual, aoMudar }: {
  abas: { id: T; rotulo: string; contador?: number }[]
  atual: T
  aoMudar: (id: T) => void
}) {
  return (
    <div className="-mx-4 mb-5 overflow-x-auto overflow-y-hidden border-b px-4" role="tablist">
      <div className="flex min-w-max sm:gap-1">
        {abas.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={a.id === atual}
            onClick={() => aoMudar(a.id)}
            // no celular a aba aberta pode ficar fora da faixa, traz pra vista
            ref={a.id === atual ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}
            className={cn(
              '-mb-px flex h-11 items-center gap-1.5 border-b-2 px-2 text-[15px] sm:px-3 font-medium transition-colors',
              a.id === atual ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {a.rotulo}
            {a.contador !== undefined && a.contador > 0 && (
              <span className="rounded-full bg-muted px-1.5 text-xs numeros text-muted-foreground">{a.contador}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{rotulo}</span>
      {children}
      {dica && <span className="text-xs text-muted-foreground">{dica}</span>}
    </label>
  )
}

export function MensagemErro({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  )
}
