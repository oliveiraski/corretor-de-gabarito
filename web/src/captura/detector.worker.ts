// roda o detector fora da thread da tela
import { detectar } from './detectar'

export interface PedidoQuadro { id: number; w: number; h: number; px: ArrayBuffer }

self.onmessage = (e: MessageEvent<PedidoQuadro>) => {
  const { id, w, h, px } = e.data
  const d = detectar(new Uint8ClampedArray(px), w, h)
  self.postMessage({ id, w, h, ...d })
}
