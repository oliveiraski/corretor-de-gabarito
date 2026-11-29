import { useState } from 'react'
import { Check, Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Correcao, MudancaCorrecao, Prova, QuestaoCorrigida } from '@/api/tipos'
import { ESTADO } from '@/componentes/cores'
import { cn } from '@/lib/utils'
import { impressaDe, respostasCom } from './respostas'

export function EditarQuestao({ c, prova, questao, fraca, salvando, aoFechar, aoSalvar }: {
  c: Correcao
  prova: Prova
  questao: QuestaoCorrigida
  fraca: boolean
  salvando: boolean
  aoFechar: () => void
  aoSalvar: (d: MudancaCorrecao) => void
}) {
  const [marcada, setMarcada] = useState(questao.marcada)
  const letras = prova.letras.split('')
  const e = ESTADO[questao.estado]
  const mudou = marcada !== questao.marcada

  function tocar(l: string) {
    setMarcada((m) => (m.includes(l) ? m.replace(l, '') : (m + l).split('').sort().join('')))
  }

  function salvar() {
    if (!mudou) {
      // sem mudanca: so confirma a marcacao fraca
      if (fraca) aoSalvar({ conferidas: [questao.numero] })
      else aoFechar()
      return
    }
    aoSalvar({ respostas: respostasCom(c, prova, questao.numero, marcada) })
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v) aoFechar() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Questão {questao.numero}</DialogTitle>
          <DialogDescription>
            Lido: <b className={e.texto}>{questao.marcada ? questao.marcada.split('').join(' e ') : 'em branco'}</b>{questao.estado !== 'branco' && <>, {e.rotulo.toLowerCase()}</>}.
            Certa: <b>{questao.estado === 'anulada' ? 'anulada' : questao.corretas.split('').join(' ou ')}</b>.
          </DialogDescription>
        </DialogHeader>

        <div>
          <p className="mb-2 text-sm font-medium">O que o aluno marcou?</p>
          <div className="flex flex-wrap gap-2" data-teste="letras-edicao">
            {letras.map((l) => {
              const ligada = marcada.includes(l)
              const impressa = impressaDe(c, prova, questao.numero, l)
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={ligada}
                  onClick={() => tocar(l)}
                  className={cn(
                    'flex size-14 flex-col items-center justify-center rounded-full border-2 text-xl font-bold transition-colors',
                    ligada ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card hover:border-primary/50',
                  )}
                >
                  {l}
                  {impressa !== l && <span className={cn('text-[10px] font-medium leading-none', ligada ? 'text-primary-foreground/80' : 'text-muted-foreground')}>cartão {impressa}</span>}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {marcada.length > 1 ? 'Duas ou mais marcadas: marcação dupla vale zero.' : 'Toque de novo para desmarcar.'}
            {letras.some((l) => impressaDe(c, prova, questao.numero, l) !== l) && ' Letras da prova original; embaixo, a letra impressa neste cartão.'}
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => setMarcada('')} disabled={!marcada}>
            <Eraser /> Em branco
          </Button>
          <Button type="button" onClick={salvar} disabled={salvando} data-teste="salvar-questao">
            <Check /> {mudou ? 'Salvar' : fraca ? 'Está certo assim' : 'Fechar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
