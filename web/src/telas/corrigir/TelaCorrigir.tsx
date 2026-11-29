import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AlertCircle, Camera, Check, CheckCheck, ChevronRight, ImageUp, Loader2, RotateCw, Trash2, UserX, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useProva } from '@/api/consultas'
import { ErroApi } from '@/api/cliente'
import type { Correcao } from '@/api/tipos'
import { CameraAoVivo, Captura, cameraPossivel } from '@/captura'
import { BlocoAvisos } from '@/componentes/Avisos'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { Nota, Titulo } from '@/componentes/Pecas'
import {
  AvisoSemRede, LIMITE_FILA, abrirTela, adicionar as adicionarNaFila, aoResolver, descartar, filaCheia, guardada,
  registrarFalha, tentarDeNovo, useFila, type ItemFila,
} from '@/fila'
import { hora, nota } from '@/lib/formatar'
import { IlusCamera } from '@/componentes/Ilustracoes'
import { cn } from '@/lib/utils'

type Modo = 'camera' | 'arquivo'
const CHAVE_MODO = 'corrigir-modo'
const CHAVE_SEGUIDO = 'corrigir-seguido'

// em sequencia: a camera nao para pra mostrar cada resultado, a conferencia fica pra depois
function seguidoGuardado() {
  try { return localStorage.getItem(CHAVE_SEGUIDO) === '1' } catch { return false }
}

function modoGuardado(): Modo | null {
  try {
    const m = localStorage.getItem(CHAVE_MODO)
    return m === 'camera' || m === 'arquivo' ? m : null
  } catch {
    return null
  }
}

export function TelaCorrigir() {
  const idRota = useParams().id
  // sem id na rota: correcao geral, o servidor acha a prova pelo numero do cartao
  const geral = idRota === undefined
  const provaId = Number(idRota)
  const prova = useProva(provaId)
  const fila = useFila()
  // na lista: o que ainda ta guardado mais o que entrou ou terminou depois que a tela abriu
  const [desde] = useState(() => Date.now())
  const minhasRef = useRef(new Set<string>())
  const [minhas, setMinhas] = useState<ReadonlySet<string>>(() => new Set())
  const [aberto, setAberto] = useState<string | null>(null)
  const escolhido = useRef(modoGuardado())
  const [modo, setModo] = useState<Modo>(() => (cameraPossivel() ? modoGuardado() ?? 'camera' : 'arquivo'))
  const [aviso, setAviso] = useState<string | null>(null)
  // resultado da camera na frente, camera pausada atras
  const [naTela, setNaTela] = useState<string | null>(null)
  // apertou terminei com cartoes de mais de uma prova: mostra o resumo no lugar da camera
  const [terminou, setTerminou] = useState(false)
  const navegar = useNavigate()
  const [rearme, setRearme] = useState(0)
  const [seguido, setSeguido] = useState(seguidoGuardado)
  const seguidoRef = useRef(seguido)

  useEffect(() => abrirTela(), [])

  // resultado que chega do enviador global
  useEffect(() => {
    let espera = 0
    const solta = aoResolver((i) => {
      if (!minhasRef.current.has(i.id) || i.estado === 'pendente') return
      setAberto(i.id)
      if (i.origem !== 'camera') return
      if (i.estado === 'ok' && seguidoRef.current && i.correcao) {
        const c = i.correcao
        const n = c.avisos.length
        toast.success(`${c.aluno ? c.aluno.nome : `Cartão ${c.cartao} sem aluno`}: ${nota(c.nota)}`, {
          description: n ? `${n} ${n === 1 ? 'aviso' : 'avisos'} pra conferir depois` : 'Pode passar o próximo cartão',
          duration: 2500,
        })
      } else if (i.estado === 'ok') setNaTela(i.id)
      // camera volta a procurar depois de um tempinho pra pessoa ler o erro
      else {
        window.clearTimeout(espera)
        espera = window.setTimeout(() => setRearme((r) => r + 1), 1500)
      }
    })
    return () => { solta(); window.clearTimeout(espera) }
  }, [])

  // sem escolha guardada e sem camera nenhuma no aparelho: comeca no arquivo
  useEffect(() => {
    if (escolhido.current || !cameraPossivel() || !navigator.mediaDevices.enumerateDevices) return
    navigator.mediaDevices.enumerateDevices().then((ds) => {
      if (!ds.some((d) => d.kind === 'videoinput')) setModo('arquivo')
    }).catch(() => {})
  }, [])

  const p = prova.data

  function escolher(m: Modo) {
    setModo(m)
    setAviso(null)
    setNaTela(null)
    escolhido.current = m
    try { localStorage.setItem(CHAVE_MODO, m) } catch { /* sem storage, tudo bem */ }
  }

  function proximoCartao() {
    setNaTela(null)
    setAberto(null)
    setRearme((r) => r + 1)
    window.scrollTo({ top: 0 })
  }

  function adicionar(foto: Blob, nome: string, origem: Modo = 'arquivo') {
    const id = adicionarNaFila({ foto, nome, origem, provaId: p?.id ?? provaId, provaTitulo: p?.titulo, daTela: true })
    if (!id) {
      toast.error(`A fila chegou a ${LIMITE_FILA} fotos. Espere enviar antes de tirar mais.`)
      return
    }
    minhasRef.current.add(id)
    setMinhas(new Set(minhasRef.current))
  }

  // sem rede e sem os dados da prova: abre a captura igual, o cartao diz de qual prova e
  const provaOffline = !p && prova.isError && prova.error instanceof ErroApi && prova.error.status === 0
  if (!geral && !p && prova.isPending) return <Carregando />
  if (!geral && !p && !provaOffline) return <ErroTela erro={prova.error} tentar={() => prova.refetch()} />

  const lista = fila.itens.filter((i) => guardada(i) || minhas.has(i.id) || (i.resolvidaEm ?? 0) >= desde)
  const semRede = fila.semRede
  const cheia = filaCheia()
  const feitos = lista.filter((i) => i.estado === 'ok' || i.estado === 'erro' || i.estado === 'recusada').length
  const naFila = lista.filter((i) => i.estado === 'pendente').length
  // ja falhou uma vez (rede ou servidor): ta esperando a proxima tentativa, nao lendo
  const esperando = (i: ItemFila) => i.estado === 'pendente' && (semRede || i.tentativas > 0)
  const andando = lista.some((i) => i.estado === 'enviando' || (i.estado === 'pendente' && !esperando(i)))
  const atual = lista.find((i) => i.id === aberto)
  const lendoCamera = lista.some((i) => minhas.has(i.id) && i.origem === 'camera'
    && (i.estado === 'enviando' || (i.estado === 'pendente' && !esperando(i))))
  const mostrando = naTela !== null && modo === 'camera'
  // foto que veio da fila guardada sempre aparece na lista, mesmo sozinha
  const grupos = agrupar(lista)
  const lidos = lista.filter((i) => i.estado === 'ok').length
  const naoLidos = lista.filter((i) => i.estado === 'erro' || i.estado === 'recusada').length

  function terminar() {
    if (grupos.size === 1 && !naFila && !andando) {
      const [id] = grupos.keys()
      navegar(`/provas/${id}?aba=correcoes`)
      return
    }
    setNaTela(null)
    setAberto(null)
    setTerminou(true)
    window.scrollTo({ top: 0 })
  }

  const verLista = lista.length > 1 || lista.some((i) => !minhas.has(i.id) || i.estado === 'recusada' || esperando(i))

  return (
    <div className="mx-auto max-w-3xl">
      {semRede && <AvisoSemRede className="mb-4" />}
      {geral ? (
        <Titulo titulo="Corrigir cartões" sub="Pode misturar provas e turmas: cada cartão vai sozinho para a sua prova." />
      ) : p ? (
        <Titulo voltar={p.titulo} voltarPara={`/provas/${p.id}?aba=correcoes`} titulo="Corrigir cartões" sub={`${p.turma.nome} · ${p.corrigidos} corrigidos até agora`} />
      ) : (
        <Titulo titulo="Corrigir cartões" sub="O cartão diz de qual prova é." />
      )}

      {terminou ? (
        <div className="flex flex-col gap-4" data-teste="resumo-terminei">
          <div className="rounded-xl border bg-card sombra-cartao p-4">
            <div className="text-2xl font-semibold numeros">
              {lidos} {lidos === 1 ? 'cartão corrigido' : 'cartões corrigidos'}
              {grupos.size > 1 && <span className="font-normal text-muted-foreground"> em {grupos.size} provas</span>}
            </div>
            {(naFila > 0 || naoLidos > 0) && (
              <p className="mt-1 text-[15px] text-muted-foreground">
                {[naFila > 0 && `${naFila} ainda na fila, vão sozinhos quando der`, naoLidos > 0 && `${naoLidos} não deram para ler`].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <ProvasLidas grupos={grupos} />
          <Button variant="outline" size="lg" onClick={() => { setTerminou(false); setRearme((r) => r + 1) }} data-teste="corrigir-mais">
            <Camera /> Corrigir mais
          </Button>
        </div>
      ) : (
      <>

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border bg-muted p-1" role="group" aria-label="Como enviar os cartões">
        {([['camera', 'Câmera', Camera], ['arquivo', 'Arquivo', ImageUp]] as const).map(([m, rotulo, Icone]) => (
          <button
            key={m}
            type="button"
            onClick={() => escolher(m)}
            aria-pressed={modo === m}
            data-teste={`modo-${m}`}
            className={cn(
              'flex h-10 items-center justify-center gap-2 rounded-md text-[15px] font-medium text-muted-foreground transition-colors',
              modo === m && 'bg-card text-foreground shadow-sm',
            )}
          >
            <Icone className="size-[18px]" /> {rotulo}
          </button>
        ))}
      </div>

      {aviso && modo === 'arquivo' && (
        <p className="mb-4 flex items-start gap-2 rounded-lg bg-accent px-3 py-2 text-[15px] text-accent-foreground" role="alert" data-teste="camera-aviso">
          <AlertCircle className="mt-0.5 size-[18px] shrink-0" /> {aviso}
        </p>
      )}

      {cheia && (
        <p className="mb-4 flex items-start gap-2 rounded-lg bg-errada-fundo px-3 py-2 text-[15px]" role="alert" data-teste="fila-cheia">
          <AlertCircle className="mt-0.5 size-[18px] shrink-0 text-errada-texto" />
          A fila chegou a {LIMITE_FILA} fotos. Espere enviar antes de tirar mais.
        </p>
      )}

      {modo === 'camera' && (
        <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-lg border bg-card px-3 py-2.5" data-teste="modo-seguido">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-primary"
            checked={seguido}
            onChange={(e) => {
              setSeguido(e.target.checked)
              seguidoRef.current = e.target.checked
              try { localStorage.setItem(CHAVE_SEGUIDO, e.target.checked ? '1' : '0') } catch { /* sem storage */ }
            }}
          />
          <span className="text-[15px]">
            <span className="font-medium">Corrigir em sequência</span>
            <span className="block text-sm text-muted-foreground">A câmera não para a cada cartão. Depois você confere tudo na aba Correções da prova.</span>
          </span>
        </label>
      )}

      {modo === 'camera' ? (
        <CameraAoVivo
          aoObter={(foto, nome) => { setAberto(null); adicionar(foto, nome, 'camera') }}
          aoFalhar={(m) => { setAviso(m); setModo('arquivo') }}
          lendo={lendoCamera}
          pausada={mostrando || cheia}
          rearme={rearme}
        />
      ) : (
        <>
          <Captura
            aoObter={adicionar}
            aoFalhar={(nome, e) => registrarFalha(nome, e.message)}
            desativado={cheia}
          />
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-dashed bg-card p-4">
            <IlusCamera className="h-20 shrink-0" />
            <p className="text-sm text-pretty text-muted-foreground">
              Enquadre a folha inteira, com as 4 marcas dos cantos, de cima e com boa luz. Pode escolher várias fotos de uma vez: elas vão uma por uma.
            </p>
          </div>
        </>
      )}

      {mostrando && (
        <Button size="lg" className="h-14 w-full text-[17px]" onClick={proximoCartao} data-teste="proximo-cartao">
          <Camera className="size-5" /> Próximo cartão
        </Button>
      )}

      {lista.length > 0 && (
        <div className="mt-5" role="status" aria-live="polite">
          <div className="mb-1 flex justify-between text-sm">
            <span className="font-medium" data-teste="progresso">
              {andando ? 'Lendo as fotos...' : naFila ? `${naFila === 1 ? '1 foto' : `${naFila} fotos`} na fila` : 'Pronto'}
            </span>
            <span className="numeros text-muted-foreground">{feitos} de {lista.length}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(feitos / lista.length) * 100}%` }} />
          </div>
        </div>
      )}

      {atual && (
        <div className="mt-5">
          {atual.estado === 'ok' && atual.correcao && <Resultado c={atual.correcao} provaId={geral ? null : p?.id ?? provaId} />}
          {(atual.estado === 'erro' || atual.estado === 'recusada') && (
            <div className="flex flex-col gap-3 rounded-xl border border-errada/40 bg-errada-fundo p-4" role="alert" data-teste="erro-leitura">
              <p className="flex items-start gap-2 text-[17px] font-medium">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-errada-texto" /> {atual.erro}
              </p>
              <div className="flex flex-wrap gap-2">
                {atual.foto.size > 0 && (
                  <Button variant="outline" onClick={() => void tentarDeNovo(atual.id)}>
                    <RotateCw /> Tentar de novo
                  </Button>
                )}
                {atual.estado === 'recusada' && (
                  <Button variant="ghost" onClick={() => { setAberto(null); void descartar(atual.id) }}>
                    <Trash2 /> Descartar
                  </Button>
                )}
                {atual.ler && atual.estado === 'erro' && (
                  <span className="self-center text-sm text-muted-foreground">
                    {atual.origem === 'camera' ? 'A câmera volta a procurar sozinha.' : 'ou tire outra foto lá em cima.'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* depois do ultimo resultado: pra onde foram e o terminei */}
      {lidos > 0 && (
        <div className="mt-4 flex flex-col gap-3">
          {geral && <ProvasLidas grupos={grupos} />}
          <Button size="lg" variant="secondary" className="h-12 w-full text-[16px]" onClick={terminar} data-teste="terminei">
            <CheckCheck className="size-5" /> Terminei
          </Button>
        </div>
      )}

      {verLista && (
        <ul className="mt-5 divide-y rounded-xl border bg-card sombra-cartao" aria-label="Fotos enviadas" data-teste="lista-fotos">
          {lista.map((i) => (
            <li key={i.id} data-teste="item-foto" data-estado={i.estado}>
              <button
                type="button"
                onClick={() => setAberto(i.id)}
                className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60', aberto === i.id && 'bg-accent/60')}
              >
                <EstadoItem item={i} />
                <span className="min-w-0 flex-1 truncate">
                  {i.correcao
                    ? <>
                        {i.correcao.aluno ? i.correcao.aluno.nome : `Cartão ${i.correcao.cartao} sem aluno`}
                        {geral && <span className="text-muted-foreground"> · {i.correcao.prova.titulo}</span>}
                      </>
                    : i.estado === 'erro' || i.estado === 'recusada' ? <span className="text-errada-texto">{i.erro}</span> : i.nome}
                </span>
                {i.correcao?.substituiu && (
                  <span className="shrink-0 rounded-full bg-dupla-fundo px-2 text-xs font-medium text-dupla-texto">corrigido de novo</span>
                )}
                {i.correcao && <span className="font-semibold numeros">{nota(i.correcao.nota)}</span>}
                {i.estado === 'pendente' && <span className="shrink-0 text-sm text-muted-foreground">na fila</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      </>
      )}
    </div>
  )
}

function EstadoItem({ item }: { item: ItemFila }) {
  if (item.estado === 'pendente') return <span className="size-5 shrink-0 rounded-full border-2 border-dashed border-input" aria-label="na fila" />
  if (item.estado === 'enviando') return <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-label="lendo" />
  if (item.estado === 'erro' || item.estado === 'recusada') return <X className="size-5 shrink-0 text-errada" aria-label="não leu" />
  return <Check className="size-5 shrink-0 text-certa" aria-label="lido" />
}

// prova -> quantos cartoes foram pra ela
function agrupar(itens: ItemFila[]) {
  const porProva = new Map<number, { titulo: string; n: number }>()
  for (const i of itens) {
    if (i.estado !== 'ok' || !i.correcao) continue
    const x = porProva.get(i.correcao.prova.id) ?? { titulo: i.correcao.prova.titulo, n: 0 }
    x.n++
    porProva.set(i.correcao.prova.id, x)
  }
  return porProva
}

// pra onde foi cada cartao, com atalho pra conferir
function ProvasLidas({ grupos: porProva }: { grupos: Map<number, { titulo: string; n: number }> }) {
  if (porProva.size === 0) return null
  return (
    <div className="rounded-xl border bg-card sombra-cartao" data-teste="provas-lidas">
      <div className="border-b px-3 py-2 text-sm text-muted-foreground">Foram para estas provas. Toque para conferir.</div>
      <ul className="divide-y">
        {[...porProva].map(([id, x]) => (
          <li key={id}>
            <Link to={`/provas/${id}?aba=correcoes`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/60">
              <span className="min-w-0 flex-1 truncate font-medium">{x.titulo}</span>
              <span className="text-sm text-muted-foreground numeros">{x.n} {x.n === 1 ? 'cartão' : 'cartões'}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Resultado({ c, provaId }: { c: Correcao; provaId: number | null }) {
  const outra = provaId !== null && c.prova.id !== provaId
  return (
    <article className="flex flex-col gap-4 rounded-xl border bg-card sombra-cartao p-4" data-teste="resultado">
      <div>
        <div className="text-sm text-muted-foreground numeros">
          Cartão {c.cartao}{c.versao && ` · versão ${c.versao}`}{(outra || provaId === null) && ` · ${c.prova.titulo}`}
        </div>
        <h2 className="text-2xl font-semibold" data-teste="aluno">
          {c.aluno ? `${c.aluno.numero}. ${c.aluno.nome}` : (
            <span className="inline-flex items-center gap-2 text-dupla-texto"><UserX className="size-6" /> Sem aluno</span>
          )}
        </h2>
      </div>
      {outra && (
        <p className="rounded-lg bg-accent px-3 py-2 text-[15px] text-accent-foreground">
          Este cartão é de outra prova. A correção foi guardada lá:{' '}
          <Link to={`/provas/${c.prova.id}?aba=correcoes`} className="font-medium underline underline-offset-2">{c.prova.titulo}</Link>
        </p>
      )}
      {c.anterior && (
        <p className="flex items-start gap-2 rounded-lg border border-dupla bg-dupla-fundo px-3 py-2 text-[15px]" role="alert" data-teste="ja-corrigido">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-dupla-texto" />
          <span>
            <strong>Este cartão já tinha sido corrigido</strong> ({hora(c.anterior.em)}, nota {nota(c.anterior.nota)}).
            {' '}A nova leitura ficou no lugar da anterior.
          </span>
        </p>
      )}
      {(c.mensagens ?? []).filter((m) => !(c.anterior && m.includes('substituiu a anterior'))).map((m) => (
        <p key={m} className="rounded-lg bg-muted px-3 py-2 text-[15px]">{m}</p>
      ))}
      <BlocoAvisos avisos={c.avisos} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* os cantos fecham em volta da nota, como a camera fecha nas marcas */}
        <div key={c.atualizado_em} className="enquadra -m-1 p-1">
          <span className="canto-nota" /><span className="canto-nota" /><span className="canto-nota" /><span className="canto-nota" />
          <Nota nota={c.nota} valor={c.valor} tamanho="gg" />
        </div>
        <div className="text-muted-foreground numeros">{c.acertos} de {c.total} questões</div>
      </div>
      <Button asChild size="lg" variant={c.falta_aluno || c.avisos.length ? 'default' : 'outline'}>
        <Link to={`/correcoes/${c.id}`}>
          {c.falta_aluno ? 'Escolher o aluno' : c.avisos.length ? 'Conferir e ajustar' : 'Ver detalhes'} <ChevronRight />
        </Link>
      </Button>
      <img
        src={`${c.imagem}?v=${encodeURIComponent(c.atualizado_em)}`}
        alt={`Cartão ${c.cartao} corrigido, com as marcações coloridas`}
        className="w-full rounded-lg border"
      />
    </article>
  )
}
