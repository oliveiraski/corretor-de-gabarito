import { openDB, type IDBPDatabase } from 'idb'

// fotos guardadas no aparelho ate o servidor responder de vez
export type Origem = 'camera' | 'arquivo'

export interface FotoGuardada {
  id: string
  nome: string
  foto: Blob
  origem: Origem
  criadaEm: number
  provaId?: number
  provaTitulo?: string
  usuarioId?: number
  estado: 'pendente' | 'recusada'
  erro?: string
  tentativas: number
}

const NOME = 'corretor-fila'
const LOJA = 'fotos'

let aberto: Promise<IDBPDatabase | null> | null = null

function abrir() {
  if (!aberto) {
    aberto = (async () => {
      if (typeof indexedDB === 'undefined') return null
      try {
        return await openDB(NOME, 1, {
          upgrade(db) {
            db.createObjectStore(LOJA, { keyPath: 'id' })
          },
        })
      } catch {
        // aba privada de alguns navegadores nao deixa abrir. segue so na memoria
        return null
      }
    })()
  }
  return aberto
}

export async function bancoDisponivel() {
  return (await abrir()) !== null
}

export async function listarGuardadas(): Promise<FotoGuardada[]> {
  const db = await abrir()
  if (!db) return []
  try {
    const todas = (await db.getAll(LOJA)) as FotoGuardada[]
    return todas.sort((a, b) => a.criadaEm - b.criadaEm)
  } catch {
    return []
  }
}

export async function pegarGuardada(id: string): Promise<FotoGuardada | undefined> {
  const db = await abrir()
  if (!db) return undefined
  try {
    return (await db.get(LOJA, id)) as FotoGuardada | undefined
  } catch {
    return undefined
  }
}

// devolve false se nao conseguiu gravar (sem espaco, banco fechado...)
export async function gravar(f: FotoGuardada) {
  const db = await abrir()
  if (!db) return false
  try {
    await db.put(LOJA, f)
    return true
  } catch {
    return false
  }
}

export async function apagarGuardada(id: string) {
  const db = await abrir()
  if (!db) return
  try {
    await db.delete(LOJA, id)
  } catch { /* fica pra proxima */ }
}
