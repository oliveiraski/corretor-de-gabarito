import { useRef, useState, type ReactNode } from 'react'
import { ImageUp, Loader2 } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { diagnosticar } from '@/api/consultas'
import { ErroApi, mensagemDe } from '@/api/cliente'
import type { Diagnostico, EtapaDiagnostico, FalhaDiagnostico } from '@/api/tipos'
import { Secao, Titulo } from '@/componentes/Pecas'
import { reduzirFoto } from '@/captura/reduzirFoto'
import { IlusLupa } from '@/componentes/Ilustracoes'
import { cn } from '@/lib/utils'

const ms = (v: number | undefined) => (v === undefined ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ms`)

// as imagens vem da api pelo nome da etapa. o texto de cada bloco e daqui
interface Bloco {
  id: string
  imagem?: string
  titulo: string
  frase: string | ((d: Diagnostico) => string)
  // quando a leitura parou antes de escolher os cantos
  fraseParcial?: string
  tempos: { rotulo: string; chave: string }[]
}

const BLOCOS: Bloco[] = [
  {
    id: 'cinza', imagem: 'cinza', titulo: 'Tons de cinza',
    frase: 'A foto colorida vira uma imagem de um canal só, a luminância. Para achar marcas pretas a cor não ajuda.',
    tempos: [{ rotulo: 'Conversão', chave: 'cinza' }],
  },
  {
    id: 'suave', imagem: 'suave', titulo: 'Suavização',
    frase: 'Um filtro gaussiano mistura cada pixel com os vizinhos e apaga o ruído do sensor, para o limiar não tomar granulado por tinta.',
    tempos: [{ rotulo: 'Filtros', chave: 'filtros' }],
  },
  {
    id: 'binaria', imagem: 'binaria', titulo: 'Limiar adaptativo',
    frase: 'Cada pixel vira preto ou branco comparado com a média da vizinhança dele, não com um valor único. Sombra e luz irregular na folha não estragam a leitura.',
    tempos: [{ rotulo: 'Limiar', chave: 'limiar' }],
  },
  {
    id: 'marcas', imagem: 'marcas', titulo: 'Componentes e marcas dos cantos',
    frase: 'Pixels pretos encostados formam componentes. Os retângulos azuis são os candidatos; os círculos vermelhos numerados são as 4 marcas escolhidas, uma em cada canto do cartão.',
    fraseParcial: 'Pixels pretos encostados formam componentes. Os retângulos azuis são os candidatos a marca de canto. Nenhum grupo de 4 serviu, e a leitura parou aqui.',
    tempos: [{ rotulo: 'Componentes', chave: 'componentes' }],
  },
  {
    id: 'retificado', imagem: 'retificado', titulo: 'Homografia e retificação',
    frase: () => 'Com os 4 cantos, calcula-se a homografia, uma matriz 3 por 3 que leva o quadrilátero da foto a um retângulo. O cartão sai de frente, sem perspectiva, e as bolinhas ficam em posição conhecida.',
    tempos: [{ rotulo: 'Homografia', chave: 'homografia' }, { rotulo: 'Retificação', chave: 'retificar' }],
  },
  {
    id: 'codigo', titulo: 'Leitura do código',
    frase: (d) => `O código de barras do alto da folha tem ${d.densidades_codigo.length} posições. Cada uma é lida como tinta ou papel, e o conjunto dá o número do cartão.`,
    tempos: [],
  },
  {
    id: 'leitura', imagem: 'leitura', titulo: 'Densidade das bolinhas',
    frase: (d) => `Para cada bolinha mede-se a fração de pixels com tinta. Acima de ${d.limiar_marcada} conta como marcada; entre ${d.faixa_duvida[0]} e ${d.faixa_duvida[1]} é marcação fraca ou incompleta e vira aviso.`,
    tempos: [{ rotulo: 'Leitura', chave: 'leitura' }],
  },
]

export function TelaDiagnostico() {
  const entrada = useRef<HTMLInputElement>(null)
  const [nome, setNome] = useState('')
  const diag = useMutation({
    mutationFn: async (arquivo: File) => diagnosticar(await reduzirFoto(arquivo)),
  })

  function escolher(arquivo: File | undefined) {
    if (!arquivo) return
    setNome(arquivo.name)
    diag.mutate(arquivo)
  }

  // o 422 de falha na leitura traz as etapas que deram certo, o de arquivo ruim so a mensagem
  const falha = diag.error instanceof ErroApi ? (diag.error.dados as FalhaDiagnostico | null) : null

  return (
    <div className="flex flex-col gap-4">
      <Titulo
        titulo="Diagnóstico da leitura"
        sub="Escolha a foto de um cartão e veja cada etapa que o programa faz até chegar nas respostas. Nada é guardado."
      />

      <Secao>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={entrada}
            type="file"
            accept="image/*"
            className="sr-only"
            data-teste="foto-diagnostico"
            onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = '' }}
          />
          <Button size="lg" onClick={() => entrada.current?.click()} disabled={diag.isPending}>
            <ImageUp /> {diag.data || diag.isError ? 'Escolher outra foto' : 'Escolher foto'}
          </Button>
          {nome && <span className="min-w-0 truncate text-muted-foreground">{nome}</span>}
        </div>
      </Secao>

      {!nome && !diag.isPending && (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-4 py-10 text-center text-muted-foreground" data-teste="diagnostico-vazio">
          <IlusLupa />
          <p className="max-w-md text-pretty">Nenhuma foto escolhida ainda. As etapas aparecem aqui embaixo, uma por bloco.</p>
        </div>
      )}

      {diag.isPending && (
        <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground" role="status">
          <Loader2 className="size-5 animate-spin" /> <span>Processando a foto...</span>
        </div>
      )}

      {diag.isError && (
        <div data-teste="diagnostico-erro" className="flex flex-col gap-4">
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-base text-destructive">
            {mensagemDe(diag.error)}
          </p>
          {falha?.etapas && falha.etapas.length > 0 && <Parciais f={falha} />}
        </div>
      )}

      {diag.data && <Resultado d={diag.data} />}
    </div>
  )
}

function Parciais({ f }: { f: FalhaDiagnostico }) {
  const etapas = f.etapas ?? []
  const porNome = new Map(etapas.map((e) => [e.nome, e]))
  const tempos = f.tempos_ms ?? {}
  const blocos = BLOCOS.filter((b) => b.imagem && porNome.has(b.imagem))
  return (
    <div className="flex flex-col gap-4" data-teste="diagnostico-parcial">
      <p className="text-base">O processamento parou depois de procurar as marcas. Estas são as etapas que deram para fazer.</p>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {f.nitidez !== undefined && (
          <Resumo
            rotulo="Nitidez"
            valor={f.nitidez.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
            nota={f.tremida ? 'foto tremida' : 'foto nítida'}
            alerta={f.tremida}
          />
        )}
        {f.candidatas && <Resumo rotulo="Candidatas a marca" valor={f.candidatas.length} teste="diag-candidatas" />}
        {f.tamanho && <Resumo rotulo="Imagem de trabalho" valor={`${f.tamanho[0]} × ${f.tamanho[1]}`} />}
      </dl>
      {blocos.map((b, i) => (
        <Passo key={b.id} b={b} numero={i + 1} frase={b.fraseParcial ?? (typeof b.frase === 'string' ? b.frase : '')} tempos={tempos}>
          <Imagem etapa={porNome.get(b.imagem as string)} />
        </Passo>
      ))}
    </div>
  )
}

// um bloco do passo a passo, o mesmo no sucesso e na falha
function Passo({ b, numero, frase, tempos, children }: {
  b: Bloco
  numero: number
  frase: string
  tempos: Record<string, number>
  children: ReactNode
}) {
  return (
    <section
      data-teste="etapa"
      data-etapa={b.id}
      className="grid gap-4 rounded-xl border bg-card sombra-cartao p-4 lg:grid-cols-[19rem_1fr] lg:gap-6 lg:p-5"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground numeros">
            {numero}
          </span>
          <h2 className="text-xl font-semibold leading-tight lg:text-2xl">{b.titulo}</h2>
        </div>
        <p className="text-base leading-snug lg:text-lg">{frase}</p>
        {b.tempos.length > 0 && (
          <dl className="mt-auto flex flex-col gap-1 border-t pt-3 numeros">
            {b.tempos.map((t) => (
              <div key={t.chave} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t.rotulo}</dt>
                <dd className="text-lg font-semibold">{ms(tempos[t.chave])}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

function Resultado({ d }: { d: Diagnostico }) {
  const porNome = new Map(d.etapas.map((e) => [e.nome, e]))
  return (
    <div className="flex flex-col gap-4" data-teste="diagnostico">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Resumo rotulo="Cartão" valor={d.cartao === null ? 'sem código' : `#${d.cartao}`} teste="diag-cartao" />
        <Resumo rotulo="Tamanho" valor={`${d.n} questões × ${d.k}`} />
        <Resumo rotulo="Tempo total" valor={ms(d.tempo_total_ms)} />
        <Resumo
          rotulo="Nitidez"
          valor={d.nitidez.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
          nota={d.tremida ? 'foto tremida' : 'foto nítida'}
          alerta={d.tremida}
        />
      </dl>

      {BLOCOS.map((b, i) => {
        const etapa = b.imagem ? porNome.get(b.imagem) : undefined
        return (
          <Passo key={b.id} b={b} numero={i + 1} frase={typeof b.frase === 'string' ? b.frase : b.frase(d)} tempos={d.tempos_ms}>
            {b.id === 'codigo' ? (
              <Codigo d={d} />
            ) : b.id === 'leitura' ? (
              <>
                <Imagem etapa={etapa} />
                <Densidades d={d} />
              </>
            ) : b.id === 'marcas' ? (
              <>
                <Imagem etapa={etapa} />
                <DadosMarcas candidatas={d.candidatas} cantos={d.cantos} tamanho={d.tamanho} />
              </>
            ) : (
              <Imagem etapa={etapa} />
            )}
          </Passo>
        )
      })}
    </div>
  )
}

function DadosMarcas({ candidatas, cantos, tamanho }: {
  candidatas?: number[][]
  cantos?: [number, number][]
  tamanho?: [number, number]
}) {
  if (!candidatas && !cantos) return null
  const px = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 text-base numeros lg:text-lg sm:grid-cols-[auto_1fr] sm:gap-x-6" data-teste="dados-marcas">
      {candidatas && (
        <>
          <dt className="text-muted-foreground">Candidatas achadas</dt>
          <dd className="font-semibold" data-teste="diag-candidatas">{candidatas.length}</dd>
        </>
      )}
      {tamanho && (
        <>
          <dt className="text-muted-foreground">Imagem</dt>
          <dd className="font-semibold">{px(tamanho[0])} × {px(tamanho[1])} px</dd>
        </>
      )}
      {cantos?.map(([x, y], i) => (
        <div key={i} className="col-span-2 grid grid-cols-subgrid sm:col-span-2">
          <dt className="text-muted-foreground">Canto {i + 1}</dt>
          <dd className="font-semibold">({px(x)}, {px(y)})</dd>
        </div>
      ))}
    </dl>
  )
}

function Resumo({ rotulo, valor, nota, alerta, teste }: { rotulo: string; valor: ReactNode; nota?: string; alerta?: boolean; teste?: string }) {
  return (
    <div className="rounded-xl border bg-card sombra-cartao px-4 py-3">
      <dt className="text-sm text-muted-foreground">{rotulo}</dt>
      <dd className="text-2xl font-semibold numeros lg:text-3xl" data-teste={teste}>{valor}</dd>
      {nota && <div className={cn('text-sm', alerta ? 'text-dupla-texto' : 'text-muted-foreground')}>{nota}</div>}
    </div>
  )
}

function Imagem({ etapa }: { etapa: EtapaDiagnostico | undefined }) {
  if (!etapa) return <p className="rounded-lg bg-muted px-4 py-8 text-center text-muted-foreground">Esta etapa não veio na resposta.</p>
  return (
    <img
      src={etapa.imagem}
      alt={etapa.titulo}
      className="mx-auto max-h-[68dvh] w-auto max-w-full rounded-lg border bg-muted object-contain"
    />
  )
}

function Codigo({ d }: { d: Diagnostico }) {
  const bits = d.densidades_codigo
  return (
    <div className="flex h-full flex-col justify-center gap-4 py-2">
      <div className="text-center">
        <div className="text-sm text-muted-foreground">Número do cartão lido</div>
        <div className="text-6xl font-bold numeros lg:text-7xl">{d.cartao === null ? '—' : d.cartao}</div>
      </div>
      <ol className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(1.4rem, 1fr))' }} aria-label="Densidade de cada posição do código">
        {bits.map((v, i) => (
          <li
            key={i}
            title={`posição ${i + 1}: ${v}`}
            className={cn(
              'flex h-9 items-center justify-center rounded text-xs numeros',
              v >= 0.5 ? 'bg-foreground text-background' : 'border bg-muted/50 text-muted-foreground',
            )}
          >
            {v >= 0.5 ? 1 : 0}
          </li>
        ))}
      </ol>
      <p className="text-center text-sm text-muted-foreground">Preto: posição com tinta (densidade de 0,5 ou mais).</p>
    </div>
  )
}

function Densidades({ d }: { d: Diagnostico }) {
  const [de, ate] = d.faixa_duvida
  const letras = 'ABCDEFGHIJ'.slice(0, d.k).split('')
  return (
    <div className="mt-4" data-teste="densidades">
      <h3 className="mb-2 text-base font-semibold">Densidade de tinta de cada bolinha</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-center numeros">
          <thead>
            <tr className="text-sm text-muted-foreground">
              <th className="px-2 py-1 text-right font-medium">Questão</th>
              {letras.map((l) => <th key={l} className="px-1 py-1 font-medium">{l}</th>)}
              <th className="px-2 py-1 font-medium">Lida</th>
            </tr>
          </thead>
          <tbody>
            {d.densidades.map((linha, q) => (
              <tr key={q}>
                <td className="px-2 py-0.5 text-right text-muted-foreground">{q + 1}</td>
                {linha.map((v, j) => (
                  <td key={j} className="p-0.5">
                    <div
                      className={cn(
                        'rounded px-1 py-0.5 text-sm lg:text-base',
                        v >= d.limiar_marcada ? 'bg-primary font-semibold text-primary-foreground'
                          : v >= de && v <= ate ? 'bg-duvidosa-fundo font-medium text-duvidosa-texto'
                            : 'bg-muted/60 text-muted-foreground',
                      )}
                    >
                      {v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </td>
                ))}
                <td className="px-2 py-0.5 font-semibold">{d.respostas[q] || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-primary" /> marcada (acima de {d.limiar_marcada})</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-duvidosa-fundo ring-1 ring-duvidosa" /> fraca ({de} a {ate})</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-muted" /> vazia</span>
      </div>
    </div>
  )
}
