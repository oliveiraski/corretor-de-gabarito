// cliente unico da api. todo erro vira ErroApi com a frase que o backend mandou

export class ErroApi extends Error {
  status: number
  // corpo inteiro da resposta de erro, o diagnostico manda as etapas junto as vezes
  dados: unknown
  constructor(status: number, mensagem: string, dados: unknown = null) {
    super(mensagem)
    this.status = status
    this.dados = dados
    this.name = 'ErroApi'
  }
}

type Corpo = unknown

interface Opcoes {
  metodo?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  corpo?: Corpo
  form?: FormData
  sinal?: AbortSignal
}

export async function pedir<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = 'GET', corpo, form, sinal } = opcoes
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (form) {
    body = form
  } else if (corpo !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(corpo)
  }

  let resp: Response
  try {
    resp = await fetch(`/api${caminho}`, { method: metodo, headers, body, credentials: 'same-origin', signal: sinal })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ErroApi(0, 'Sem conexão com o servidor. Confira a internet e tente de novo.')
  }

  if (resp.status === 204) return undefined as T
  const texto = await resp.text()
  let dados: unknown = null
  if (texto) {
    try {
      dados = JSON.parse(texto)
    } catch {
      dados = null
    }
  }
  if (!resp.ok) {
    const detalhe = (dados as { detail?: unknown } | null)?.detail
    const msg = typeof detalhe === 'string' ? detalhe : `Erro ${resp.status} no servidor. Tente de novo.`
    throw new ErroApi(resp.status, msg, dados)
  }
  return dados as T
}

export function mensagemDe(erro: unknown): string {
  if (erro instanceof ErroApi) return erro.message
  if (erro instanceof Error && erro.message) return erro.message
  return 'Algo deu errado. Tente de novo.'
}
