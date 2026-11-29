// baixa um pedaco do app sob demanda. no celular a rede oscila e o import falha de vez em quando,
// entao tenta de novo. se ainda falhar quase sempre e versao velha (teve deploy com a aba aberta):
// limpa o cache do app instalado e recarrega uma vez so
const CHAVE = 'recarregou-por-import'

export function ehVersaoVelha(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically|Unable to preload/i.test(m)
}

// tira o service worker e o cache dele, senao a recarga abre a versao velha guardada no aparelho
export async function recarregarLimpo() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
  } catch { /* sem service worker */ }
  try {
    const nomes = (await caches?.keys()) ?? []
    await Promise.all(nomes.map((n) => caches.delete(n)))
  } catch { /* sem cache */ }
  location.reload()
}

// recarga automatica no maximo uma por minuto, senao com o arquivo faltando de verdade ficaria em laco
export function recarregarUmaVez() {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0)
    if (Date.now() - ultima < 60_000) return false
    sessionStorage.setItem(CHAVE, String(Date.now()))
  } catch { return false }
  void recarregarLimpo()
  return true
}

export async function importar<T>(carregar: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await carregar()
    } catch (e) {
      if (i < 2) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)))
        continue
      }
      if (navigator.onLine && recarregarUmaVez()) return new Promise<T>(() => {})
      throw e
    }
  }
}
