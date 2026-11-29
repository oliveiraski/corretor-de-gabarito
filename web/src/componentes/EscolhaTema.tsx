import { Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TEMAS, useTema, type Tema } from '@/tema'
import { cn } from '@/lib/utils'

const ICONE = { sistema: Monitor, claro: Sun, escuro: Moon }

// grupo de opcoes, vai dentro de um menu que ja existe (o da conta)
export function OpcoesTema() {
  const { tema, mudar } = useTema()
  return (
    <>
      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Tema</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={tema} onValueChange={(v) => mudar(v as Tema)}>
        {TEMAS.map((t) => {
          const Icone = ICONE[t.id]
          return (
            <DropdownMenuRadioItem key={t.id} value={t.id} className="min-h-9">
              <Icone /> {t.rotulo}
            </DropdownMenuRadioItem>
          )
        })}
      </DropdownMenuRadioGroup>
    </>
  )
}

// botao sozinho, pras telas sem o menu da conta (entrar, criar conta, portal)
export function BotaoTema({ className }: { className?: string }) {
  const { tema, escuro } = useTema()
  const Icone = tema === 'sistema' ? Monitor : escuro ? Moon : Sun
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={cn('size-10 text-muted-foreground hover:text-foreground', className)} aria-label="Tema" data-teste="botao-tema">
          <Icone className="size-[18px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <OpcoesTema />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
