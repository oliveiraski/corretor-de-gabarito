import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { aposLeitura, lerFoto } from '@/api/consultas'
import { ErroApi, mensagemDe } from '@/api/cliente'
import type { Correcao } from '@/api/tipos'
import { apagarGuardada, bancoDisponivel, gravar, listarGuardadas, pegarGuardada, type FotoGuardada, type Origem } from './banco'

// fila global de fotos: grava no aparelho antes, manda uma por vez, so apaga quando o servidor responde de vez
export const LIMITE_FILA = 200
const INTERVALO = 30_000
const TEMPO_MAXIMO = 90_000
// 5xx seguido na mesma foto: desiste dela pra nao travar a fila
const MAX_ERROS_SERVIDOR = 5

export type EstadoItem = 'pendente' | 'enviando' | 'recusada' | 'ok' | 'erro'

export interface ItemFila extends Omit<FotoGuardada, 'estado'> {
  estado: EstadoItem
  correcao?: Correcao
  // 422, a foto nao deu pra ler
  ler?: boolean
  resolvidaEm?: number
  // nao coube no aparelho, vive so nesta aba
  soMemoria?: boolean
  // tirada agora com a tela de correcao aberta. se ela falhar de cara mostra o erro e pronto
  daTela?: boolean
  // ainda gravando no aparelho
  gravando?: boolean
}

interface Estado {
  itens: ItemFila[]
  semRede: boolean
  semSessao: boolean
}

let estado: Estado = {
  itens: [],
  semRede: typeof navigator !== 'undefined' && navigator.onLine === false,
  semSessao: false,
}
const ouvintes = new Set<() => void>()
const ouvintesResultado = new Set<(i: ItemFila) => void>()

let qc: QueryClient | null = null
let usuarioId: number | null = null
let aoPerderSessao: (() => void) | null = null
let ligados = 0
let rodando = false
let deNovo = false
let telasAbertas = 0
let canal: BroadcastChannel | null = null
let corrigidasFora = 0
let recusadasFora = 0

function publicar(p: Partial<Estado>) {
  estado = { ...estado, ...p }
  ouvintes.forEach((f) => f())
}

function mudar(id: string, p: Partial<ItemFila>) {
  publicar({ itens: estado.itens.map((i) => (i.id === id ? { ...i, ...p } : i)) })
}

// envio parou (rede, 5xx, sessao): tudo que ta na fila agora conta como foto que esperou
function ficouEsperando() {
  if (!estado.itens.some((i) => i.daTela && i.estado === 'pendente')) return
  publicar({ itens: estado.itens.map((i) => (i.daTela && i.estado === 'pendente' ? { ...i, daTela: false } : i)) })
}

function avisarAbas() {
  try { canal?.postMessage('mudou') } catch { /* tudo bem */ }
}

function paraGuardar(i: ItemFila, estadoGuardado: FotoGuardada['estado']): FotoGuardada {
  return {
    id: i.id, nome: i.nome, foto: i.foto, origem: i.origem, criadaEm: i.criadaEm,
    provaId: i.provaId, provaTitulo: i.provaTitulo, usuarioId: i.usuarioId,
    estado: estadoGuardado, erro: i.erro, tentativas: i.tentativas,
  }
}

function doUsuario(i: { usuarioId?: number }) {
  return i.usuarioId == null || usuarioId == null || i.usuarioId === usuarioId
}

export function guardada(i: ItemFila) {
  return i.estado === 'pendente' || i.estado === 'enviando' || i.estado === 'recusada'
}

function novoId() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID()
  } catch { /* sem crypto */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

// le o banco de novo e junta com o que so existe nesta aba
async function carregar() {
  const guardadas = await listarGuardadas()
  const doBanco = new Map(guardadas.map((g) => [g.id, g]))
  const atuais = new Map(estado.itens.map((i) => [i.id, i]))
  const itens: ItemFila[] = []
  for (const i of estado.itens) {
    const g = doBanco.get(i.id)
    if (g) itens.push(i.estado === 'enviando' ? i : { ...i, ...g, foto: g.foto })
    else if (i.soMemoria || i.gravando || i.estado === 'ok' || i.estado === 'erro' || i.estado === 'enviando') itens.push(i)
    // o resto saiu do banco por outra aba
  }
  for (const g of guardadas) if (!atuais.has(g.id)) itens.push({ ...g })
  itens.sort((a, b) => a.criadaEm - b.criadaEm)
  publicar({ itens })
}

// ---------- pra tela usar

function assinar(f: () => void) {
  ouvintes.add(f)
  return () => { ouvintes.delete(f) }
}

export function useFila() {
  return useSyncExternalStore(assinar, () => estado)
}

export function aoResolver(f: (i: ItemFila) => void) {
  ouvintesResultado.add(f)
  return () => { ouvintesResultado.delete(f) }
}

// a tela de correcao conta como "alguem olhando": sem toast quando ela ta aberta
export function abrirTela() {
  telasAbertas++
  return () => { telasAbertas-- }
}

export function pendentesDoUsuario(e: Estado = estado) {
  return e.itens.filter((i) => guardada(i) && doUsuario(i))
}

export function filaCheia() {
  return estado.itens.filter((i) => (i.estado === 'pendente' || i.estado === 'enviando') && doUsuario(i)).length >= LIMITE_FILA
}

export function adicionar(d: { foto: Blob; nome: string; origem: Origem; provaId?: number; provaTitulo?: string; daTela?: boolean }) {
  if (filaCheia()) return null
  const item: ItemFila = {
    id: novoId(), nome: d.nome, foto: d.foto, origem: d.origem, criadaEm: Date.now(),
    provaId: d.provaId, provaTitulo: d.provaTitulo, usuarioId: usuarioId ?? undefined,
    estado: 'pendente', tentativas: 0, daTela: d.daTela, gravando: true,
  }
  publicar({ itens: [...estado.itens, item] })
  void (async () => {
    const ok = await gravar(paraGuardar(item, 'pendente'))
    mudar(item.id, { gravando: false, soMemoria: !ok })
    if (ok) avisarAbas()
    disparar()
  })()
  return item.id
}

// foto que nem chegou a ser preparada, so pra lista da tela
export function registrarFalha(nome: string, erro: string, origem: Origem = 'arquivo') {
  const agora = Date.now()
  const item: ItemFila = {
    id: novoId(), nome, foto: new Blob(), origem, criadaEm: agora, estado: 'erro', erro, tentativas: 0, resolvidaEm: agora,
  }
  publicar({ itens: [...estado.itens, item] })
}

export async function tentarDeNovo(id: string) {
  const i = estado.itens.find((x) => x.id === id)
  if (!i || i.foto.size === 0 || i.estado === 'enviando' || i.estado === 'pendente') return
  const novo: ItemFila = { ...i, estado: 'pendente', erro: undefined, ler: undefined, resolvidaEm: undefined, daTela: i.daTela && telasAbertas > 0 }
  mudar(id, novo)
  if (!i.soMemoria) {
    const ok = await gravar(paraGuardar(novo, 'pendente'))
    if (!ok) mudar(id, { soMemoria: true })
    else avisarAbas()
  }
  publicar({ semRede: navigator.onLine === false })
  disparar()
}

export async function descartar(id: string) {
  publicar({ itens: estado.itens.filter((i) => i.id !== id) })
  await apagarGuardada(id)
  avisarAbas()
}

export function enviarAgora() {
  publicar({ semRede: navigator.onLine === false })
  disparar()
}

// ---------- envio

async function comTrava(f: () => Promise<void>) {
  const travas = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (travas?.request) {
    let pegou = false
    await travas.request('corretor-fila', { ifAvailable: true }, async (t) => {
      if (!t) return
      pegou = true
      await f()
    })
    // outra aba ta mandando. confere de novo daqui a pouco
    if (!pegou) window.setTimeout(disparar, 3000)
    return
  }
  await f()
}

export function disparar() {
  if (!ligados || estado.semSessao) return
  if (rodando) { deNovo = true; return }
  rodando = true
  void comTrava(rodar).finally(() => {
    rodando = false
    avisarFora()
    if (deNovo) { deNovo = false; disparar() }
  })
}

function avisarFora() {
  if (corrigidasFora) {
    const n = corrigidasFora
    toast.success(n === 1 ? '1 foto da fila corrigida' : `${n} fotos da fila corrigidas`)
  }
  if (recusadasFora) {
    const n = recusadasFora
    toast.warning(n === 1 ? '1 foto da fila não foi lida' : `${n} fotos da fila não foram lidas`, {
      description: 'Abra a fila no topo da tela para ver.',
    })
  }
  corrigidasFora = 0
  recusadasFora = 0
}

function emitir(id: string) {
  const i = estado.itens.find((x) => x.id === id)
  if (i) ouvintesResultado.forEach((f) => f(i))
}

async function rodar() {
  const temBanco = await bancoDisponivel()
  for (;;) {
    deNovo = false
    if (!ligados || estado.semSessao) return
    const item = estado.itens.find((i) => i.estado === 'pendente' && !i.gravando && doUsuario(i))
    if (!item) return
    if (temBanco && !item.soMemoria) {
      // outra aba pode ter mandado ou descartado
      const g = await pegarGuardada(item.id)
      if (!g || g.estado !== 'pendente') { await carregar(); continue }
    }
    const tentativas = item.tentativas + 1
    mudar(item.id, { estado: 'enviando', tentativas })
    try {
      const c = await lerFoto(item.foto, item.nome.replace(/\.\w+$/, '') + '.jpg', AbortSignal.timeout?.(TEMPO_MAXIMO))
      await apagarGuardada(item.id)
      avisarAbas()
      // a foto ja foi, nao precisa segurar na memoria
      mudar(item.id, { estado: 'ok', correcao: c, erro: undefined, foto: new Blob(), resolvidaEm: Date.now() })
      publicar({ semRede: false })
      if (qc) aposLeitura(qc, c)
      if (!telasAbertas) corrigidasFora++
      emitir(item.id)
    } catch (e) {
      const status = e instanceof ErroApi ? e.status : 0
      if (status === 401) {
        mudar(item.id, { estado: 'pendente', tentativas: item.tentativas })
        ficouEsperando()
        publicar({ semSessao: true })
        aoPerderSessao?.()
        return
      }
      if (status >= 400 && status < 500) {
        const esperou = !item.daTela || item.tentativas > 0 || !telasAbertas
        const p = { erro: mensagemDe(e), ler: status === 422, resolvidaEm: Date.now() }
        if (esperou) {
          // fica guardada pra pessoa ver e decidir
          const recusada = { ...item, ...p, tentativas, estado: 'recusada' as const }
          if (!item.soMemoria) await gravar(paraGuardar(recusada, 'recusada'))
          mudar(item.id, { ...p, tentativas, estado: 'recusada' })
          if (!telasAbertas) recusadasFora++
        } else {
          await apagarGuardada(item.id)
          mudar(item.id, { ...p, estado: 'erro' })
        }
        avisarAbas()
        emitir(item.id)
        continue
      }
      // rede caiu, demorou demais ou 5xx: continua pendente e tenta depois
      const servidor = status >= 500
      const desiste = servidor && tentativas >= MAX_ERROS_SERVIDOR
      const novo: ItemFila = desiste
        ? { ...item, tentativas, estado: 'recusada', erro: `O servidor deu erro ${MAX_ERROS_SERVIDOR} vezes seguidas. Tente de novo mais tarde.`, resolvidaEm: Date.now() }
        // sem rede a foto nem chegou la, nao conta como tentativa
        : { ...item, tentativas: servidor ? tentativas : item.tentativas, estado: 'pendente' }
      if (!item.soMemoria) await gravar(paraGuardar(novo, desiste ? 'recusada' : 'pendente'))
      mudar(item.id, novo)
      if (!servidor) publicar({ semRede: true })
      if (!desiste) ficouEsperando()
      emitir(item.id)
      if (desiste) continue
      return
    }
  }
}

// ---------- liga quando tem usuario logado

function aoVoltarRede() {
  publicar({ semRede: false })
  disparar()
}
function aoCairRede() {
  publicar({ semRede: true })
}
function aoVerAba() {
  if (document.visibilityState !== 'visible') return
  void carregar().then(disparar)
}

export function ligar(opcoes: { cliente: QueryClient; usuario: number; semSessao: () => void }) {
  qc = opcoes.cliente
  usuarioId = opcoes.usuario
  aoPerderSessao = opcoes.semSessao
  ligados++
  publicar({ semSessao: false })
  if (ligados === 1) {
    window.addEventListener('online', aoVoltarRede)
    window.addEventListener('offline', aoCairRede)
    document.addEventListener('visibilitychange', aoVerAba)
    if (typeof BroadcastChannel !== 'undefined' && !canal) {
      canal = new BroadcastChannel('corretor-fila')
      canal.onmessage = () => { void carregar() }
    }
  }
  const relogio = window.setInterval(() => {
    if (estado.itens.some((i) => i.estado === 'pendente')) disparar()
  }, INTERVALO)
  void carregar().then(disparar)
  return () => {
    window.clearInterval(relogio)
    ligados--
    if (ligados === 0) {
      window.removeEventListener('online', aoVoltarRede)
      window.removeEventListener('offline', aoCairRede)
      document.removeEventListener('visibilitychange', aoVerAba)
      canal?.close()
      canal = null
    }
  }
}
