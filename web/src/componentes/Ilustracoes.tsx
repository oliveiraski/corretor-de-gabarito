import { cn } from '@/lib/utils'

// desenhos de linha pros estados vazios. traco na cor do texto apagado, um detalhe na cor de destaque
const traco = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function Folha({ x, y, girar = 0, preenchidas }: { x: number; y: number; girar?: number; preenchidas: number[] }) {
  const linhas = [0, 1, 2, 3]
  return (
    <g transform={`translate(${x} ${y}) rotate(${girar} 32 42)`}>
      <rect {...traco} width="64" height="84" rx="4" fill="var(--card)" />
      {[[5, 5], [53, 5], [53, 73], [5, 73]].map(([a, b]) => (
        <rect key={`${a}-${b}`} x={a} y={b} width="6" height="6" rx="1" fill="currentColor" />
      ))}
      <line {...traco} x1="16" y1="9" x2="40" y2="9" strokeWidth={2.4} />
      {linhas.map((l) => (
        <g key={l}>
          {[0, 1, 2, 3].map((c) => (
            <circle
              key={c}
              cx={17 + c * 10}
              cy={25 + l * 12}
              r="3.4"
              {...traco}
              strokeWidth={1.2}
              fill={preenchidas[l] === c ? 'var(--primary)' : 'var(--card)'}
              stroke={preenchidas[l] === c ? 'var(--primary)' : 'currentColor'}
            />
          ))}
        </g>
      ))}
    </g>
  )
}

export function IlusCartoes({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 112" className={cn('h-24 w-auto text-muted-foreground/70', className)} aria-hidden="true">
      <Folha x={36} y={14} girar={-7} preenchidas={[]} />
      <Folha x={58} y={12} girar={5} preenchidas={[1, 3, 0, 2]} />
    </svg>
  )
}

export function IlusCamera({ className }: { className?: string }) {
  const l = 7
  const cantos: [number, number, number, number][] = [[54, 26, 1, 1], [106, 26, -1, 1], [106, 86, -1, -1], [54, 86, 1, -1]]
  return (
    <svg viewBox="36 0 88 112" className={cn('h-24 w-auto text-muted-foreground/70', className)} aria-hidden="true">
      <rect {...traco} x="44" y="4" width="72" height="104" rx="11" fill="var(--card)" />
      <line {...traco} x1="72" y1="10" x2="88" y2="10" />
      <g transform="translate(57 29) scale(0.72)">
        <rect {...traco} width="64" height="80" rx="3" fill="var(--card)" strokeWidth={2} />
        {[[5, 5], [53, 5], [53, 69], [5, 69]].map(([a, b]) => (
          <rect key={`${a}-${b}`} x={a} y={b} width="6" height="6" rx="1" fill="currentColor" />
        ))}
        {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => (
          <circle key={`${r}-${c}`} cx={17 + c * 10} cy={26 + r * 13} r="3.4" {...traco} strokeWidth={1.6} fill={c === (r + 1) % 4 ? 'currentColor' : 'none'} />
        )))}
      </g>
      <g stroke="var(--primary)" strokeWidth="2.6" fill="none" strokeLinecap="round">
        {cantos.map(([x, y, dx, dy]) => (
          <path key={`${x}-${y}`} d={`M${x} ${y + dy * l}V${y}H${x + dx * l}`} />
        ))}
      </g>
    </svg>
  )
}

export function IlusLupa({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 112" className={cn('h-24 w-auto text-muted-foreground/70', className)} aria-hidden="true">
      <Folha x={40} y={14} preenchidas={[2, 0, 3, 1]} />
      <circle cx="98" cy="62" r="20" fill="var(--card)" fillOpacity="0.85" stroke="var(--primary)" strokeWidth="2.4" />
      <circle cx="98" cy="62" r="7" fill="var(--primary)" />
      <line x1="112.5" y1="76.5" x2="126" y2="90" stroke="var(--primary)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
