const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

export function nota(v: number | null | undefined) {
  return v === null || v === undefined ? '—' : nf.format(v)
}

export function data(iso: string | null | undefined) {
  if (!iso) return ''
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function hora(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hoje = new Date()
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === hoje.toDateString()) return h
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${h}`
}

export function letras(s: string) {
  if (!s) return ''
  return s.split('').join(' e ')
}
