import { useState } from 'react'
import { CloudOff, CloudUpload, Loader2, RotateCw, Send, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Confirmar } from '@/componentes/Confirmar'
import { cn } from '@/lib/utils'
import { descartar, enviarAgora, pendentesDoUsuario, tentarDeNovo, useFila, type ItemFila } from './fila'
import { AvisoSemRede, Miniatura } from './Pecas'
import { haQuanto } from './tempo'

// botao no cabecalho, so aparece quando tem foto guardada
export function IndicadorFila() {
  const fila = useFila()
  const [aberto, setAberto] = useState(false)
  const itens = pendentesDoUsuario(fila)
  if (!itens.length && !aberto) return null

  const recusadas = itens.filter((i) => i.estado === 'recusada').length
  const enviando = itens.some((i) => i.estado === 'enviando')
  const esperando = itens.some((i) => i.estado === 'pendente')
  const Icone = fila.semRede ? CloudOff : CloudUpload

  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn('h-10 gap-1.5 px-2.5', recusadas > 0 && 'text-errada-texto')}
          aria-label={`Fila de fotos: ${itens.length}`}
          data-teste="indicador-fila"
        >
          {enviando ? <Loader2 className="size-4 animate-spin" /> : <Icone className="size-4" />}
          <span className="numeros font-semibold" data-teste="indicador-contagem">{itens.length}</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0" data-teste="painel-fila">
        <SheetHeader className="border-b">
          <SheetTitle>Fotos na fila</SheetTitle>
          <SheetDescription>
            {itens.length === 0
              ? 'Nada na fila.'
              : itens.length === 1 ? '1 foto guardada neste aparelho.' : `${itens.length} fotos guardadas neste aparelho.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {fila.semRede && esperando && <AvisoSemRede />}
          {esperando && (
            <Button onClick={enviarAgora} disabled={enviando} data-teste="enviar-agora">
              {enviando ? <Loader2 className="animate-spin" /> : <Send />} Enviar agora
            </Button>
          )}
          <ul className="divide-y rounded-xl border bg-card sombra-cartao">
            {itens.map((i) => <Linha key={i.id} item={i} />)}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Linha({ item }: { item: ItemFila }) {
  return (
    <li className="flex gap-3 p-3" data-teste="linha-fila" data-estado={item.estado}>
      <Miniatura foto={item.foto} className="h-16 w-12" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{item.provaTitulo ?? 'Cartão'}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{haQuanto(item.criadaEm)}</span>
        </div>
        <Estado item={item} />
        {item.estado !== 'enviando' && (
          <div className="mt-1 flex flex-wrap gap-2">
            {item.estado === 'recusada' && item.foto.size > 0 && (
              <Button size="xs" variant="outline" onClick={() => void tentarDeNovo(item.id)}>
                <RotateCw /> Tentar de novo
              </Button>
            )}
            <Confirmar
              titulo="Descartar esta foto?"
              texto="Ela sai deste aparelho e não vai ser corrigida."
              botao="Descartar"
              aoConfirmar={() => void descartar(item.id)}
            >
              <Button size="xs" variant="ghost" className="text-muted-foreground">
                <Trash2 /> Descartar
              </Button>
            </Confirmar>
          </div>
        )}
      </div>
    </li>
  )
}

function Estado({ item }: { item: ItemFila }) {
  if (item.estado === 'enviando') {
    return <span className="flex items-center gap-1.5 text-sm text-primary"><Loader2 className="size-3.5 animate-spin" /> Enviando...</span>
  }
  if (item.estado === 'recusada') {
    return (
      <span className="text-sm">
        <span className="font-medium text-errada-texto">Recusada.</span>{' '}
        <span className="text-muted-foreground">{item.erro}</span>
      </span>
    )
  }
  return <span className="text-sm text-muted-foreground">Na fila{item.tentativas > 0 ? `, ${item.tentativas} ${item.tentativas === 1 ? 'tentativa' : 'tentativas'}` : ''}</span>
}
