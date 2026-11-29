import { useState, type FormEvent } from 'react'
import { Check, FileImage, Plus, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCartoes, useCriarBrancos } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Prova } from '@/api/tipos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { Secao } from '@/componentes/Pecas'

export function AbaCartoes({ prova, podeAlterar }: { prova: Prova; podeAlterar: boolean }) {
  const cartoes = useCartoes(prova.id)
  if (cartoes.isPending) return <Carregando texto="Gerando os cartões..." />
  if (cartoes.isError) return <ErroTela erro={cartoes.error} tentar={() => cartoes.refetch()} />
  const lista = cartoes.data

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {lista.length > 0 && (
          <Button asChild size="lg">
            <a href={`/api/provas/${prova.id}/cartoes/imprimir`} target="_blank" rel="noreferrer" data-teste="imprimir">
              <Printer /> Imprimir todos ({lista.length})
            </a>
          </Button>
        )}
        {podeAlterar && <NovosBrancos provaId={prova.id} />}
      </div>

      {lista.length === 0 ? (
        <Vazio frase="Nenhum cartão ainda. Cadastre os alunos da turma ou crie cartões em branco aqui em cima." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card sombra-cartao" data-teste="lista-cartoes">
          {lista.map((c) => (
            <li key={c.numero} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
              <span className="hidden w-14 shrink-0 text-sm text-muted-foreground numeros sm:block">{c.numero}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {c.aluno ? `${c.aluno.numero}. ${c.aluno.nome}` : <span className="text-muted-foreground">Em branco (sem aluno)</span>}
                </div>
                <div className="flex gap-3 text-sm text-muted-foreground">
                  <span className="numeros sm:hidden">nº {c.numero}</span>
                  {prova.versoes > 1 && <span>Versão {c.versao}</span>}
                  {c.corrigido && <span className="inline-flex items-center gap-1 text-certa-texto"><Check className="size-4" /> corrigido</span>}
                </div>
              </div>
              <Button asChild variant="ghost" size="icon" aria-label={`Imprimir só o cartão ${c.numero}`}>
                <a href={`/api/provas/${prova.id}/cartoes/imprimir?numeros=${c.numero}`} target="_blank" rel="noreferrer"><Printer /></a>
              </Button>
              <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
                <a href={c.svg} target="_blank" rel="noreferrer" aria-label={`Cartão ${c.numero} em SVG`}><FileImage /> <span className="hidden sm:inline">SVG</span></a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NovosBrancos({ provaId }: { provaId: number }) {
  const [qtd, setQtd] = useState('5')
  const criar = useCriarBrancos(provaId)

  function enviar(e: FormEvent) {
    e.preventDefault()
    criar.mutate(Number(qtd), {
      onSuccess: (r) => toast.success(r.length === 1 ? '1 cartão em branco criado.' : `${r.length} cartões em branco criados.`),
      onError: (er) => toast.error(mensagemDe(er)),
    })
  }

  return (
    <Secao className="flex-1 p-3 sm:max-w-md">
      <form onSubmit={enviar} className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Cartões em branco</span>
          <span className="text-xs text-muted-foreground">para quem não está na lista</span>
        </label>
        <Input aria-label="Quantos cartões em branco" type="number" min={1} max={200} className="w-20" value={qtd} onChange={(e) => setQtd(e.target.value)} />
        <Button type="submit" variant="outline" disabled={criar.isPending || !(Number(qtd) >= 1 && Number(qtd) <= 200)}>
          <Plus /> Criar
        </Button>
      </form>
    </Secao>
  )
}
