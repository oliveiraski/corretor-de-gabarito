import { useState } from 'react'
import { Info } from 'lucide-react'
import { toast } from 'sonner'
import { useSalvarProva } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Prova } from '@/api/tipos'

import { FormProva } from './FormProva'

export function AbaGabarito({ prova, podeAlterar }: { prova: Prova; podeAlterar: boolean }) {
  const salvar = useSalvarProva(prova.id)
  const [aviso, setAviso] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <FormProva
        inicial={{
          titulo: prova.titulo, data: prova.data, valor: prova.valor, k: prova.k, versoes: prova.versoes,
          embaralhar: prova.embaralhar,
          questoes: prova.questoes.map((q) => ({ corretas: q.corretas, peso: q.peso, conteudo: q.conteudo, anulada: q.anulada })),
        }}
        botao="Salvar gabarito"
        somenteLer={!podeAlterar}
        salvando={salvar.isPending}
        erro={salvar.isError && mensagemDe(salvar.error)}
        extra={prova.corrigidos > 0 && (
          <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" />
            Já há {prova.corrigidos} {prova.corrigidos === 1 ? 'cartão corrigido' : 'cartões corrigidos'}. Mudar o gabarito, o peso ou o valor
            recalcula as notas; o número de questões, alternativas e versões não muda mais.
          </p>
        )}
        aviso={aviso && (
          <p role="status" className="rounded-md border bg-accent px-3 py-2 text-[15px] text-accent-foreground" data-teste="aviso-prova">{aviso}</p>
        )}
        aoSalvar={(d) => {
          setAviso(null)
          salvar.mutate(d, {
            onSuccess: (r) => {
              const partes = [r.aviso, r.recalculadas > 0 ? `${r.recalculadas} ${r.recalculadas === 1 ? 'correção recalculada' : 'correções recalculadas'}.` : null]
              setAviso(partes.filter(Boolean).join(' ') || null)
              toast.success('Gabarito salvo.')
            },
          })
        }}
      />
      {prova.versoes > 1 && <Versoes prova={prova} />}
    </div>
  )
}

// como cada versao saiu impressa: posicao no cartao, questao original e a letra certa no cartao
function Versoes({ prova }: { prova: Prova }) {
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Gabarito de cada versão</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {prova.embaralhar ? 'Questões e alternativas embaralhadas.' : 'Só a ordem das questões muda.'} Use para conferir um cartão à mão. Se mudar o número de questões, de alternativas ou de versões, o sorteio é refeito.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {prova.gabaritos.map((g) => (
          <div key={g.letra} className="overflow-hidden rounded-xl border bg-card sombra-cartao">
            <div className="border-b bg-muted/60 px-3 py-2 font-semibold">Versão {g.letra}</div>
            <table className="w-full text-[15px] numeros">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-1.5 font-medium">No cartão</th>
                  <th className="px-3 py-1.5 font-medium">Questão</th>
                  <th className="px-3 py-1.5 font-medium">Certa</th>
                </tr>
              </thead>
              <tbody>
                {g.questoes.map((l) => {
                  const anulada = prova.questoes[l.questao - 1]?.anulada
                  return (
                    <tr key={l.posicao} className="border-t">
                      <td className="px-3 py-1">{l.posicao}</td>
                      <td className="px-3 py-1 text-muted-foreground">{l.questao}</td>
                      <td className="px-3 py-1 font-semibold">{anulada ? <span className="font-normal text-cinza-texto">anulada</span> : l.corretas.split('').join(' ou ')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  )
}
