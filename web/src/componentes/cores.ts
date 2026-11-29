import { Camera, CircleDashed, CircleHelp, Layers, type LucideIcon } from 'lucide-react'
import type { EstadoQuestao, TipoAviso } from '@/api/tipos'

// mesmas cores do cartao anotado: certa verde, errada vermelha, dupla laranja, duvidosa amarelo, branco/anulada cinza
export const ESTADO: Record<EstadoQuestao, { rotulo: string; texto: string; fundo: string; borda: string; ponto: string }> = {
  certa: { rotulo: 'Certa', texto: 'text-certa-texto', fundo: 'bg-certa-fundo', borda: 'border-certa', ponto: 'bg-certa' },
  errada: { rotulo: 'Errada', texto: 'text-errada-texto', fundo: 'bg-errada-fundo', borda: 'border-errada', ponto: 'bg-errada' },
  dupla: { rotulo: 'Dupla (vale zero)', texto: 'text-dupla-texto', fundo: 'bg-dupla-fundo', borda: 'border-dupla', ponto: 'bg-dupla' },
  branco: { rotulo: 'Em branco', texto: 'text-cinza-texto', fundo: 'bg-cinza-fundo', borda: 'border-cinza', ponto: 'bg-cinza' },
  anulada: { rotulo: 'Anulada', texto: 'text-cinza-texto', fundo: 'bg-cinza-fundo', borda: 'border-cinza', ponto: 'bg-cinza' },
}

export const AVISO: Record<TipoAviso, { rotulo: string; plural: string; texto: string; fundo: string; borda: string; ponto: string }> = {
  dupla: { rotulo: 'Marcação dupla', plural: 'Duplas (vale zero)', texto: 'text-dupla-texto', fundo: 'bg-dupla-fundo', borda: 'border-dupla', ponto: 'bg-dupla' },
  branco: { rotulo: 'Em branco', plural: 'Em branco', texto: 'text-cinza-texto', fundo: 'bg-cinza-fundo', borda: 'border-cinza', ponto: 'bg-cinza' },
  duvidosa: { rotulo: 'Marcação fraca', plural: 'Marcação fraca', texto: 'text-duvidosa-texto', fundo: 'bg-duvidosa-fundo', borda: 'border-duvidosa', ponto: 'bg-duvidosa' },
  tremida: { rotulo: 'Foto tremida', plural: 'Foto tremida', texto: 'text-duvidosa-texto', fundo: 'bg-duvidosa-fundo', borda: 'border-duvidosa', ponto: 'bg-duvidosa' },
}

export const TIPOS_AVISO: TipoAviso[] = ['dupla', 'branco', 'duvidosa', 'tremida']

export const ICONE_AVISO: Record<TipoAviso, LucideIcon> = {
  dupla: Layers,
  branco: CircleDashed,
  duvidosa: CircleHelp,
  tremida: Camera,
}
