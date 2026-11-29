import type { Aviso, ContagemAvisos } from '@/api/tipos'
import { TIPOS_AVISO } from './cores'

export function contarAvisos(avisos: Aviso[]): ContagemAvisos {
  const c: ContagemAvisos = { dupla: 0, branco: 0, duvidosa: 0, tremida: 0 }
  for (const a of avisos) c[a.tipo] = (c[a.tipo] ?? 0) + 1
  return c
}

export function totalAvisos(c: ContagemAvisos | null | undefined) {
  if (!c) return 0
  return TIPOS_AVISO.reduce((s, t) => s + (c[t] ?? 0), 0)
}
