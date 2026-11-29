import type { ProvaNova, QuestaoNova } from '@/api/tipos'

export const LETRAS = 'ABCDEFGHIJ'
// reserva enquanto /api/config nao respondeu (ou se falhar), o certo vem de la
export const MAXIMO: Record<number, number> = { 2: 100, 3: 96, 4: 96, 5: 72, 6: 72, 7: 48, 8: 48, 9: 48, 10: 48 }

export interface DadosProva extends ProvaNova {
  data: string | null
}

export function questaoVazia(): QuestaoNova {
  return { corretas: '', peso: 1, conteudo: '', anulada: false }
}
