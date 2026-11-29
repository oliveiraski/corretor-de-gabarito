import { FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// link direto, a sessao e por cookie entao o navegador baixa sozinho
export function BotaoPlanilha({ caminho, className }: { caminho: string; className?: string }) {
  return (
    <Button asChild variant="outline" className={cn('nao-imprime', className)}>
      <a href={`/api${caminho}`} download data-teste="baixar-planilha">
        <FileSpreadsheet /> Baixar planilha (.xlsx)
      </a>
    </Button>
  )
}
