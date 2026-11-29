import type { Usuario } from './tipos'

// copia do usuario logado pra abrir o app sem internet
const CHAVE = 'corretor-eu'

export function guardarUsuario(u: Usuario) {
  try { localStorage.setItem(CHAVE, JSON.stringify(u)) } catch { /* sem storage */ }
}

export function usuarioGuardado(): Usuario | null {
  try {
    const t = localStorage.getItem(CHAVE)
    const u = t ? (JSON.parse(t) as Usuario) : null
    return u && typeof u.id === 'number' ? u : null
  } catch {
    return null
  }
}

export function esquecerUsuario() {
  try { localStorage.removeItem(CHAVE) } catch { /* sem storage */ }
}
