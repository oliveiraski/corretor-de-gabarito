import type { CSSProperties } from 'react'

// cores dos graficos vem das variaveis do index.css, assim trocam com o tema e saem claras na impressao
export const COR = {
  barra: 'var(--grafico-barra)',
  pior: 'var(--grafico-pior)',
  anulada: 'var(--grafico-anulada)',
  ref: 'var(--grafico-ref)',
  grade: 'var(--grafico-grade)',
  eixo: 'var(--grafico-eixo)',
  rotulo: 'var(--grafico-rotulo)',
  dentro: 'var(--grafico-dentro)',
  cursor: 'var(--grafico-cursor)',
}

export const EIXO = { fontSize: 12, fill: COR.eixo }

// caixinha do tooltip padrao do recharts, que vem branca fixa
export const DICA = {
  contentStyle: {
    background: 'var(--popover)',
    border: '1px solid var(--border)',
    borderRadius: 8,
    color: 'var(--popover-foreground)',
    fontSize: 14,
  } satisfies CSSProperties,
  labelStyle: { color: 'var(--popover-foreground)', fontWeight: 500 } satisfies CSSProperties,
  itemStyle: { color: 'var(--popover-foreground)' } satisfies CSSProperties,
  cursor: { fill: COR.cursor },
}
