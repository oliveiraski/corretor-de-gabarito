import { Link } from 'react-router'
import { ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Turma } from '@/api/tipos'
import { Vazio } from '@/componentes/Estados'
import { data } from '@/lib/formatar'

export function AbaProvas({ turma, podeAlterar }: { turma: Turma; podeAlterar: boolean }) {
  const nova = podeAlterar && (
    <Button asChild>
      <Link to={`/turmas/${turma.id}/nova-prova`}><Plus /> Criar prova</Link>
    </Button>
  )

  if (turma.provas.length === 0) return <Vazio frase="Nenhuma prova ainda." acao={nova} />

  return (
    <div className="flex flex-col gap-4">
      {nova && <div>{nova}</div>}
      <ul className="divide-y rounded-xl border bg-card sombra-cartao">
        {turma.provas.map((p) => (
          <li key={p.id}>
            <Link to={`/provas/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{p.titulo}</span>
                  {p.publicada && (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">publicada</span>
                  )}
                </div>
                <div className="text-sm text-muted-foreground numeros">
                  {[data(p.data), `${p.n} questões × ${p.k}`, p.versoes > 1 ? `${p.versoes} versões` : null,
                    `${p.corrigidos} ${p.corrigidos === 1 ? 'corrigido' : 'corrigidos'}`].filter(Boolean).join(' · ')}
                </div>
              </div>
              <ChevronRight className="size-5 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
