import { useState, type ReactNode } from 'react'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'

// o pdf sai do proprio navegador, a folha de estilo de impressao esta no index.css
export function BotaoImprimir() {
  return (
    <Button variant="outline" className="nao-imprime" onClick={() => window.print()} data-teste="imprimir">
      <Printer />
      <span className="hidden sm:inline">Imprimir ou salvar em PDF</span>
      <span className="sm:hidden">Imprimir</span>
    </Button>
  )
}

// aparece so no papel, diz do que se trata a folha
export function CabecalhoImpressao({ titulo, sub }: { titulo: ReactNode; sub?: ReactNode }) {
  const [hoje] = useState(() => new Date().toLocaleDateString('pt-BR'))
  return (
    <div className="so-imprime mb-4 border-b pb-2" data-teste="cabecalho-impressao">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">{titulo}</h1>
        <span className="shrink-0 numeros">{hoje}</span>
      </div>
      {sub && <div className="text-sm">{sub}</div>}
    </div>
  )
}
