import { useSyncExternalStore } from 'react'

// sistema segue o aparelho. o script no index.html faz a mesma conta antes do react, pra nao piscar branco
export type Tema = 'sistema' | 'claro' | 'escuro'

export const TEMAS: { id: Tema; rotulo: string }[] = [
  { id: 'sistema', rotulo: 'Sistema' },
  { id: 'claro', rotulo: 'Claro' },
  { id: 'escuro', rotulo: 'Escuro' },
]

const CHAVE = 'tema'
// mesma cor do fundo do cabecalho em cada tema
const COR_BARRA = { claro: '#ffffff', escuro: '#181c22' }

function lerGuardado(): Tema {
  try {
    const v = localStorage.getItem(CHAVE)
    if (v === 'claro' || v === 'escuro') return v
  } catch { /* sem storage, fica no sistema */ }
  return 'sistema'
}

const sistema = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
let atual: Tema = typeof window !== 'undefined' ? lerGuardado() : 'sistema'
const ouvintes = new Set<() => void>()

function escuroCom(t: Tema) {
  return t === 'escuro' || (t === 'sistema' && !!sistema?.matches)
}

function aplicar() {
  const escuro = escuroCom(atual)
  document.documentElement.classList.toggle('dark', escuro)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? COR_BARRA.escuro : COR_BARRA.claro)
  ouvintes.forEach((f) => f())
}

export function mudarTema(t: Tema) {
  atual = t
  try {
    if (t === 'sistema') localStorage.removeItem(CHAVE)
    else localStorage.setItem(CHAVE, t)
  } catch { /* nao guardou, vale so ate fechar */ }
  aplicar()
}

if (typeof window !== 'undefined') {
  sistema?.addEventListener('change', () => { if (atual === 'sistema') aplicar() })
  // outra aba trocou
  window.addEventListener('storage', (e) => {
    if (e.key !== CHAVE && e.key !== null) return
    atual = lerGuardado()
    aplicar()
  })
  aplicar()
}

function assinar(f: () => void) {
  ouvintes.add(f)
  return () => { ouvintes.delete(f) }
}

export function useTema() {
  const tema = useSyncExternalStore(assinar, () => atual)
  const escuro = useSyncExternalStore(assinar, () => escuroCom(atual))
  return { tema, escuro, mudar: mudarTema }
}
