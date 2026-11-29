import { cn } from '@/lib/utils'

// o simbolo do app e o proprio cartao: os 4 quadrados dos cantos e uma fileira de bolinhas.
// animar: os cantos fecham em cima do cartao, igual a camera quando acha as marcas
export function Marca({ className, animar = false, girando = false }: {
  className?: string
  animar?: boolean
  girando?: boolean
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn('marca shrink-0', animar && 'marca-fecha', girando && 'marca-procura', className)}
    >
      <rect width="32" height="32" rx="7" fill="var(--primary)" />
      <g fill="var(--primary-foreground)">
        <rect className="canto canto-1" x="6" y="6" width="4.5" height="4.5" rx="0.8" />
        <rect className="canto canto-2" x="21.5" y="6" width="4.5" height="4.5" rx="0.8" />
        <rect className="canto canto-3" x="21.5" y="21.5" width="4.5" height="4.5" rx="0.8" />
        <rect className="canto canto-4" x="6" y="21.5" width="4.5" height="4.5" rx="0.8" />
        <circle cx="16" cy="16" r="2.6" />
      </g>
      <g fill="none" stroke="var(--primary-foreground)" strokeWidth="1.3">
        <circle cx="9.6" cy="16" r="2.1" />
        <circle cx="22.4" cy="16" r="2.1" />
      </g>
    </svg>
  )
}
