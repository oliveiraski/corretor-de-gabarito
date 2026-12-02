import { useEffect, useRef, useState } from 'react'
import { Flashlight, FlashlightOff, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Deteccao, Ponto } from './detectar'
import { LADO_MAXIMO } from './reduzirFoto'
import { CAMERA, cameraPossivel } from './camera'

type Fase = 'abrindo' | 'procurando' | 'longe' | 'firme' | 'lendo' | 'esperando'

const FRASES: Record<Fase, string> = {
  abrindo: 'Abrindo a câmera...',
  procurando: 'Enquadre as 4 marcas dos cantos',
  longe: 'Chegue mais perto',
  firme: 'Segure firme',
  lendo: 'Lendo...',
  esperando: 'Pronto. Tire este cartão e mostre o próximo',
}

interface Resposta extends Deteccao { id: number; w: number; h: number }

// recurso de lanterna nao esta no lib.dom ainda
type CapacidadesLanterna = MediaTrackCapabilities & { torch?: boolean }

function mensagemErro(e: unknown): string {
  const nome = e instanceof DOMException || e instanceof Error ? e.name : ''
  if (nome === 'NotAllowedError' || nome === 'SecurityError') return 'Sem permissão para usar a câmera, então use o envio por arquivo.'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Não achei câmera neste aparelho, então use o envio por arquivo.'
  if (nome === 'NotReadableError' || nome === 'AbortError') return 'A câmera está ocupada por outro aplicativo, então use o envio por arquivo.'
  return 'Não deu para abrir a câmera, então use o envio por arquivo.'
}

// foto da camera em resolucao cheia (reduz se passar de 2000px, igual o reduzirFoto)
async function fotografar(video: HTMLVideoElement): Promise<Blob> {
  const vw = video.videoWidth, vh = video.videoHeight
  const e = Math.min(1, LADO_MAXIMO / Math.max(vw, vh))
  const tela = document.createElement('canvas')
  tela.width = Math.round(vw * e)
  tela.height = Math.round(vh * e)
  const ctx = tela.getContext('2d')
  if (!ctx) throw new Error('O navegador não conseguiu preparar a foto.')
  ctx.drawImage(video, 0, 0, tela.width, tela.height)
  const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/jpeg', 0.9))
  if (!blob) throw new Error('O navegador não conseguiu preparar a foto.')
  return blob
}

// quanto o cartao mexeu entre o quadro mais novo e os anteriores (fracao da diagonal)
function mexida(hist: Ponto[][], w: number, h: number): number {
  const ult = hist[hist.length - 1]
  const diag = Math.hypot(w, h)
  let m = 0
  for (const q of hist) {
    for (let i = 0; i < 4; i++) m = Math.max(m, Math.hypot((q[i].x - ult[i].x) * w, (q[i].y - ult[i].y) * h) / diag)
  }
  return m
}

function tamanho(c: Ponto[]): number {
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y)
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
}

export function CameraAoVivo({ aoObter, aoFalhar, lendo = false, pausada = false, rearme = 0 }: {
  aoObter: (foto: Blob, nome: string) => void
  aoFalhar: (mensagem: string) => void
  // a tela ainda esta mandando a ultima foto
  lendo?: boolean
  // escondida atras do resultado: para de detectar mas segura a camera aberta
  pausada?: boolean
  // muda de valor pra armar de novo (botao proximo cartao, erro de leitura)
  rearme?: number
}) {
  const video = useRef<HTMLVideoElement>(null)
  const sobre = useRef<HTMLCanvasElement>(null)
  const [fase, setFase] = useState<Fase>('abrindo')
  const [proporcao, setProporcao] = useState(3 / 4)
  const [temLanterna, setTemLanterna] = useState(false)
  const [lanterna, setLanterna] = useState(false)
  const [clarao, setClarao] = useState(0)
  const [tirando, setTirando] = useState(false)

  // o que o laco precisa ler sem re-renderizar
  const vivo = useRef({
    stream: null as MediaStream | null,
    armado: true,
    hist: [] as Ponto[][],
    fora: 0,
    firmes: 0,
    disparando: false,
    lendo,
    pausada,
    aoObter,
    aoFalhar,
  })
  useEffect(() => {
    Object.assign(vivo.current, { lendo, pausada, aoObter, aoFalhar })
  })

  // clarao rapido quando tira a foto, some sozinho
  useEffect(() => {
    if (!clarao) return
    const t = window.setTimeout(() => setClarao(0), 350)
    return () => window.clearTimeout(t)
  }, [clarao])

  useEffect(() => {
    if (!rearme) return
    const v = vivo.current
    v.armado = true
    v.hist = []
    v.fora = 0
  }, [rearme])

  useEffect(() => {
    const v = vivo.current
    const el = video.current as HTMLVideoElement
    let ativo = true
    let abrindo = false
    let worker: Worker | null = null
    let ocupado = false
    let id = 0
    let ultimoEnvio = 0
    const peq = document.createElement('canvas')
    const ctxPeq = peq.getContext('2d', { willReadFrequently: true })

    function desenhar(cantos: Ponto[] | null, pronto: boolean) {
      const c = sobre.current
      if (!c) return
      const dpr = window.devicePixelRatio || 1
      const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr)
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, w, h)
      if (!cantos) return
      const pts = cantos.map((p) => [p.x * w, p.y * h])
      const cor = pronto ? 'rgb(0 170 60)' : 'rgb(255 255 255)'
      ctx.lineJoin = 'round'
      // contorno escuro por baixo pra aparecer em fundo claro
      for (const [larg, estilo] of [[5 * dpr, 'rgb(0 0 0 / 0.35)'], [2.5 * dpr, cor]] as const) {
        ctx.beginPath()
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.closePath()
        ctx.lineWidth = larg
        ctx.strokeStyle = estilo
        ctx.stroke()
      }
      for (const [x, y] of pts) {
        ctx.beginPath()
        ctx.arc(x, y, 7 * dpr, 0, 2 * Math.PI)
        ctx.fillStyle = cor
        ctx.fill()
        ctx.lineWidth = 2 * dpr
        ctx.strokeStyle = 'rgb(0 0 0 / 0.45)'
        ctx.stroke()
      }
    }

    function parar() {
      v.stream?.getTracks().forEach((t) => t.stop())
      v.stream = null
      el.srcObject = null
      setLanterna(false)
    }

    async function abrir() {
      if (v.stream || abrindo) return
      if (!cameraPossivel()) {
        v.aoFalhar('A câmera ao vivo só funciona em https ou no próprio computador, então use o envio por arquivo.')
        return
      }
      abrindo = true
      setFase('abrindo')
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        // saiu da tela enquanto esperava a permissao
        if (!ativo || document.hidden) { s.getTracks().forEach((t) => t.stop()); return }
        v.stream = s
        el.srcObject = s
        await el.play().catch(() => {})
        const trilha = s.getVideoTracks()[0]
        const cap = (trilha?.getCapabilities?.() ?? {}) as CapacidadesLanterna
        setTemLanterna(!!cap.torch)
        v.hist = []
        setFase(v.armado ? 'procurando' : 'esperando')
      } catch (e) {
        if (ativo) v.aoFalhar(mensagemErro(e))
      } finally {
        abrindo = false
      }
    }

    async function disparar() {
      if (v.disparando) return
      v.disparando = true
      v.armado = false
      v.hist = []
      try {
        const foto = await fotografar(el)
        navigator.vibrate?.(60)
        setClarao((n) => n + 1)
        v.aoObter(foto, `camera-${Date.now()}.jpg`)
      } catch {
        v.armado = true
      } finally {
        v.disparando = false
      }
    }

    function receber(r: Resposta) {
      ocupado = false
      if (v.pausada) { desenhar(null, false); return }
      if (!r.cantos) {
        v.hist = []
        v.fora++
        // o cartao saiu do quadro: pode armar pro proximo
        // (enquanto a ultima ainda esta indo pro servidor nao arma, senao dispara duas vezes)
        if (!v.armado && !v.lendo && v.fora >= CAMERA.quadrosFora) v.armado = true
        desenhar(null, false)
        setFase(v.armado ? 'procurando' : v.lendo ? 'lendo' : 'esperando')
        return
      }
      v.fora = 0
      if (!v.armado) {
        desenhar(r.cantos, true)
        setFase(v.lendo ? 'lendo' : 'esperando')
        return
      }
      if (tamanho(r.cantos) < CAMERA.pertoMin) {
        v.hist = []
        desenhar(r.cantos, false)
        setFase('longe')
        return
      }
      v.hist.push(r.cantos)
      if (v.hist.length > CAMERA.quadrosEstaveis) v.hist.shift()
      const nitido = r.nitidez >= CAMERA.nitidezMin
      const parado = v.hist.length >= CAMERA.quadrosEstaveis && mexida(v.hist, r.w, r.h) <= CAMERA.mexidaMax
      // tremidinha no meio nao zera tudo, so desconta
      v.firmes = parado ? v.firmes + 1 : Math.max(0, v.firmes - 2)
      const paciencia = v.firmes >= CAMERA.quadrosPaciencia && r.nitidez >= CAMERA.nitidezMinParado
      desenhar(r.cantos, nitido)
      setFase('firme')
      if (parado && (nitido || paciencia)) {
        setFase('lendo')
        void disparar()
      }
    }

    function quadro() {
      if (ocupado || v.pausada || !v.stream || v.disparando || !worker || !ctxPeq) return
      if (el.readyState < 2 || !el.videoWidth) return
      const agora = performance.now()
      if (agora - ultimoEnvio < CAMERA.intervalo) return
      ultimoEnvio = agora
      const e = CAMERA.ladoQuadro / Math.max(el.videoWidth, el.videoHeight)
      const w = Math.round(el.videoWidth * e), h = Math.round(el.videoHeight * e)
      if (peq.width !== w || peq.height !== h) { peq.width = w; peq.height = h }
      ctxPeq.imageSmoothingQuality = 'high'
      ctxPeq.drawImage(el, 0, 0, w, h)
      const px = ctxPeq.getImageData(0, 0, w, h).data.buffer
      ocupado = true
      worker.postMessage({ id: ++id, w, h, px }, [px])
    }

    worker = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<Resposta>) => receber(e.data)
    worker.onerror = () => { ocupado = false }
    const relogio = window.setInterval(quadro, 30)

    function aoMudarVisibilidade() {
      if (document.hidden) parar()
      else void abrir()
    }
    function aoMudarTamanho() {
      if (el.videoWidth) setProporcao(el.videoWidth / el.videoHeight)
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    el.addEventListener('loadedmetadata', aoMudarTamanho)
    el.addEventListener('resize', aoMudarTamanho)
    void abrir()

    return () => {
      ativo = false
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
      el.removeEventListener('loadedmetadata', aoMudarTamanho)
      el.removeEventListener('resize', aoMudarTamanho)
      worker?.terminate()
      parar()
    }
  }, [])

  async function mudarLanterna() {
    const trilha = vivo.current.stream?.getVideoTracks()[0]
    if (!trilha) return
    try {
      await trilha.applyConstraints({ advanced: [{ torch: !lanterna } as MediaTrackConstraintSet] })
      setLanterna(!lanterna)
    } catch {
      setTemLanterna(false)
    }
  }

  async function tirarAgora() {
    const el = video.current
    if (!el || !el.videoWidth || tirando) return
    setTirando(true)
    const v = vivo.current
    v.armado = false
    v.hist = []
    try {
      const foto = await fotografar(el)
      navigator.vibrate?.(60)
      setClarao((n) => n + 1)
      aoObter(foto, `camera-${Date.now()}.jpg`)
    } catch (e) {
      aoFalhar(e instanceof Error ? e.message : 'Não deu para tirar a foto.')
    } finally {
      setTirando(false)
    }
  }

  const fraseAtual = lendo && fase !== 'procurando' && fase !== 'longe' && fase !== 'firme' ? FRASES.lendo : FRASES[fase]
  const pronta = fase !== 'abrindo'

  return (
    <div className={cn('flex flex-col gap-3', pausada && 'hidden')} data-teste="camera" data-fase={fase}>
      {/* altura limitada pra sobrar o botao na tela, a largura acompanha a proporcao do video */}
      <div className="-mx-4 flex justify-center overflow-hidden bg-neutral-900 sm:mx-0 sm:rounded-md">
      <div className="relative" style={{ aspectRatio: proporcao, width: `min(100%, calc(56svh * ${proporcao.toFixed(4)}))` }}>
        <video
          ref={video}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 size-full object-fill"
          data-teste="camera-video"
        />
        <canvas ref={sobre} className="pointer-events-none absolute inset-0 size-full" aria-hidden />
        {clarao > 0 && <div key={clarao} className="pointer-events-none absolute inset-0 animate-out bg-white fade-out duration-300 fill-mode-forwards" />}
        {!pronta && (
          <div className="absolute inset-0 flex items-center justify-center text-white/80">
            <Loader2 className="size-7 animate-spin" />
          </div>
        )}
      </div>
      </div>
      <p
        className={cn('flex min-h-7 items-center justify-center gap-2 text-center text-[17px] font-medium', fase === 'firme' && 'text-primary')}
        role="status"
        aria-live="polite"
        data-teste="camera-orientacao"
      >
        {fraseAtual}
        {fraseAtual === FRASES.lendo && <Loader2 className="size-4 animate-spin" />}
      </p>

      <div className="grid grid-cols-[3rem_1fr_3rem] items-center">
        {temLanterna ? (
          <Button
            type="button"
            variant={lanterna ? 'default' : 'outline'}
            size="icon-lg"
            className="rounded-full"
            aria-pressed={lanterna}
            aria-label={lanterna ? 'Desligar a lanterna' : 'Ligar a lanterna'}
            onClick={mudarLanterna}
          >
            {lanterna ? <Flashlight className="size-5" /> : <FlashlightOff className="size-5" />}
          </Button>
        ) : <span />}
        <button
          type="button"
          onClick={tirarAgora}
          disabled={!pronta || tirando}
          aria-label="Tirar a foto agora"
          data-teste="disparar"
          className="mx-auto flex size-[4.5rem] items-center justify-center rounded-full border-4 border-primary/25 bg-white transition-transform active:scale-95 disabled:opacity-50"
        >
          <span className="size-14 rounded-full bg-primary" />
        </button>
        <span />
      </div>
      <p className="text-center text-sm text-muted-foreground">
        A foto sai sozinha quando as 4 marcas ficam firmes. Se não sair, toque no botão.
      </p>
    </div>
  )
}
