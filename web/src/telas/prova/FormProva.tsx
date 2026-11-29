import { useState, type FormEvent, type ReactNode } from 'react'
import { Ban, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useConfig } from '@/api/consultas'
import type { QuestaoNova } from '@/api/tipos'
import { LETRAS, MAXIMO, questaoVazia, type DadosProva } from './dados'
import { Campo, MensagemErro, Secao } from '@/componentes/Pecas'
import { cn } from '@/lib/utils'

export function FormProva({ inicial, botao, salvando, erro, aviso, somenteLer, aoSalvar, extra }: {
  inicial: DadosProva
  botao: string
  salvando: boolean
  erro?: ReactNode
  aviso?: ReactNode
  somenteLer?: boolean
  aoSalvar: (d: DadosProva) => void
  extra?: ReactNode
}) {
  const config = useConfig()
  const [d, setD] = useState<DadosProva>(inicial)
  const [detalhes, setDetalhes] = useState(() => inicial.questoes.some((q) => q.peso !== 1 || q.conteudo))
  const n = d.questoes.length
  const letras = LETRAS.slice(0, d.k)
  const maximoDe = (k: number) => config.data?.questoes.max_por_alternativas[String(k)] ?? MAXIMO[k] ?? 48
  const minimo = config.data?.questoes.min ?? 1
  const maximo = maximoDe(d.k)
  const altMin = config.data?.alternativas.min ?? 2
  const altMax = config.data?.alternativas.max ?? 10
  const faltando = d.questoes.filter((q) => !q.anulada && !q.corretas).length

  function mudar(p: Partial<DadosProva>) {
    setD((v) => ({ ...v, ...p }))
  }

  function mudarN(novo: number) {
    const alvo = Math.max(minimo, Math.min(maximo, novo || minimo))
    setD((v) => {
      const qs = v.questoes.slice(0, alvo)
      while (qs.length < alvo) qs.push(questaoVazia())
      return { ...v, questoes: qs }
    })
  }

  function mudarK(k: number) {
    const lt = LETRAS.slice(0, k)
    setD((v) => ({
      ...v,
      k,
      questoes: v.questoes.slice(0, maximoDe(k)).map((q) => ({ ...q, corretas: q.corretas.split('').filter((c) => lt.includes(c)).join('') })),
    }))
  }

  function mudarQuestao(i: number, p: Partial<QuestaoNova>) {
    setD((v) => ({ ...v, questoes: v.questoes.map((q, j) => (j === i ? { ...q, ...p } : q)) }))
  }

  // toque liga/desliga a letra, no maximo 2 certas (a segunda vale tambem)
  function tocar(i: number, letra: string) {
    const atual = d.questoes[i].corretas
    let nova: string
    if (atual.includes(letra)) nova = atual.replace(letra, '')
    else if (atual.length >= 2) nova = atual[1] + letra
    else nova = atual + letra
    mudarQuestao(i, { corretas: nova.split('').sort().join('') })
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    aoSalvar({ ...d, titulo: d.titulo.trim(), data: d.data || null })
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <Secao titulo="Dados da prova">
        <fieldset disabled={somenteLer} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Campo rotulo="Título">
              <Input required maxLength={160} placeholder="Ex.: Prova 1 de Matemática" value={d.titulo} onChange={(e) => mudar({ titulo: e.target.value })} />
            </Campo>
          </div>
          <Campo rotulo="Data (opcional)">
            <Input type="date" value={d.data ?? ''} onChange={(e) => mudar({ data: e.target.value || null })} />
          </Campo>
          <Campo rotulo="Vale (pontos)">
            <Input required type="number" inputMode="decimal" min={0.5} max={1000} step="any" value={d.valor}
              onChange={(e) => mudar({ valor: Number(e.target.value) })} />
          </Campo>
          <Campo rotulo="Questões" dica={`com ${d.k} alternativas cabem até ${maximo}`}>
            <Input required type="number" inputMode="numeric" min={minimo} max={maximo} value={n}
              onChange={(e) => mudarN(Number(e.target.value))} data-teste="n" />
          </Campo>
          <Campo rotulo="Alternativas">
            <select
              className="h-11 rounded-md border border-input bg-card px-3 text-base"
              value={d.k}
              onChange={(e) => mudarK(Number(e.target.value))}
            >
              {Array.from({ length: altMax - altMin + 1 }, (_, i) => altMin + i).map((k) => (
                <option key={k} value={k}>{k} (A a {LETRAS[k - 1]})</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Versões do cartão" dica="cada aluno recebe uma, em rodízio">
            <select
              className="h-11 rounded-md border border-input bg-card px-3 text-base"
              value={d.versoes}
              onChange={(e) => mudar({ versoes: Number(e.target.value), embaralhar: Number(e.target.value) > 1 ? d.embaralhar : false })}
              data-teste="versoes"
            >
              {[1, 2, 3, 4, 5, 6].map((v) => <option key={v} value={v}>{v === 1 ? '1 (sem versões)' : `${v} versões (A a ${LETRAS[v - 1]})`}</option>)}
            </select>
          </Campo>
          <label className={cn('flex items-center gap-2.5 self-end pb-2.5 text-[15px]', d.versoes === 1 && 'opacity-50')}>
            <input
              type="checkbox"
              className="size-5 accent-primary"
              disabled={d.versoes === 1}
              checked={d.embaralhar}
              onChange={(e) => mudar({ embaralhar: e.target.checked })}
            />
            Embaralhar as alternativas
          </label>
        </fieldset>
        {extra}
      </Secao>

      <Secao
        titulo="Gabarito"
        acoes={
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={detalhes} onChange={(e) => setDetalhes(e.target.checked)} />
            Peso e conteúdo
          </label>
        }
      >
        <p className="mb-3 text-sm text-muted-foreground">
          Toque na letra certa. Dá para marcar até 2 quando as duas valem. Anule a questão que não vai contar.
        </p>
        <fieldset disabled={somenteLer}>
          <ol className="grid gap-x-6 lg:grid-cols-2" data-teste="gabarito">
            {d.questoes.map((q, i) => (
              <li key={i} className={cn('border-b py-2.5', faltando > 0 && !q.anulada && !q.corretas && 'bg-dupla-fundo/60 dark:bg-dupla-fundo/35')}>
                <div className="flex items-center gap-2">
                  <span className="w-7 shrink-0 text-right font-semibold numeros text-muted-foreground">{i + 1}</span>
                  <div className={cn('flex min-w-0 flex-1 flex-wrap gap-1.5', q.anulada && 'opacity-40')}>
                    {letras.split('').map((l) => {
                      const ligada = q.corretas.includes(l)
                      return (
                        <button
                          key={l}
                          type="button"
                          aria-pressed={ligada}
                          aria-label={`Questão ${i + 1}, letra ${l}`}
                          onClick={() => tocar(i, l)}
                          className={cn(
                            'size-10 rounded-full border-2 text-[15px] font-semibold transition-colors',
                            ligada ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card text-foreground hover:border-primary/50',
                          )}
                        >
                          {l}
                        </button>
                      )
                    })}
                  </div>
                  <button
                    type="button"
                    aria-pressed={q.anulada}
                    onClick={() => mudarQuestao(i, { anulada: !q.anulada })}
                    className={cn(
                      'flex h-10 shrink-0 items-center gap-1 rounded-md border px-2 text-sm font-medium',
                      q.anulada ? 'border-cinza bg-cinza-fundo text-cinza-texto' : 'border-transparent text-muted-foreground hover:border-input',
                    )}
                    title="Anular questão"
                  >
                    <Ban className="size-4" /> <span className={cn(!q.anulada && 'sr-only sm:not-sr-only')}>{q.anulada ? 'Anulada' : 'Anular'}</span>
                  </button>
                </div>
                {detalhes && (
                  <div className="mt-2 grid grid-cols-[5rem_1fr] gap-2 pl-9">
                    <Input
                      aria-label={`Peso da questão ${i + 1}`}
                      type="number" inputMode="decimal" min={0.1} step="any" className="h-9"
                      value={q.peso}
                      onChange={(e) => mudarQuestao(i, { peso: Number(e.target.value) })}
                    />
                    <Input
                      aria-label={`Conteúdo da questão ${i + 1}`}
                      placeholder="Conteúdo (ex.: Frações)" className="h-9" maxLength={80}
                      value={q.conteudo}
                      onChange={(e) => mudarQuestao(i, { conteudo: e.target.value })}
                    />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </fieldset>
      </Secao>

      {erro && <MensagemErro>{erro}</MensagemErro>}
      {aviso}
      {!somenteLer && (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:flex-row sm:items-center">
          <div className="flex-1 text-sm">
            {faltando > 0
              ? <span className="text-dupla-texto">{faltando === 1 ? '1 questão sem resposta.' : `${faltando} questões sem resposta.`}</span>
              : <span className="text-muted-foreground">{n} questões, todas com resposta.</span>}
          </div>
          <Button type="submit" size="lg" disabled={salvando || !d.titulo.trim()}>
            <Save /> {salvando ? 'Salvando...' : botao}
          </Button>
        </div>
      )}
    </form>
  )
}
