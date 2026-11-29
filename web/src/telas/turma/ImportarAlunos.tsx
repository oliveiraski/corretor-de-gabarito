import { useRef, useState } from 'react'
import { FileUp, Info, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useImportarAlunos, usePreviaImportacao } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { PreviaImportacao } from '@/api/tipos'
import { Campo, MensagemErro } from '@/componentes/Pecas'

const limpa = (s: string) => s.replace(/[;\t\r\n]+/g, ' ').trim()

export function ImportarAlunos({ turmaId, aoFechar }: {
  turmaId: number
  aoFechar: () => void
}) {
  const [texto, setTexto] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const ver = usePreviaImportacao(turmaId)
  const gravar = useImportarAlunos(turmaId)

  function pedirPrevia() {
    const e = arquivo ? { arquivo } : { texto }
    ver.mutate(e, { onSuccess: setPrevia })
  }

  // nome repetido entra mesmo assim, a api so avisa
  const avisos = previa?.avisos ?? []
  const linhasComAviso = new Set(avisos.map((a) => a.linha))

  function confirmar() {
    if (!previa) return
    // grava so o que a previa aceitou, ja com os numeros resolvidos
    const linhas = previa.alunos.map((a) => `${a.numero};${limpa(a.nome)};${limpa(a.matricula ?? '')}`).join('\n')
    gravar.mutate(linhas, {
      onSuccess: (novos) => {
        toast.success(`${novos.length} ${novos.length === 1 ? 'aluno importado' : 'alunos importados'}.`)
        aoFechar()
      },
    })
  }

  function voltar() {
    setPrevia(null)
    gravar.reset()
  }

  const novos = previa?.alunos.length ?? 0
  const ignoradas = previa?.problemas.length ?? 0

  return (
    <Dialog open onOpenChange={(v) => { if (!v) aoFechar() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar lista de alunos</DialogTitle>
          <DialogDescription>
            {previa ? 'Confira o que vai entrar. Nada foi gravado ainda.' : 'Cole os nomes, um por linha, ou escolha um arquivo .csv ou .xlsx.'}
          </DialogDescription>
        </DialogHeader>

        {!previa && (
          <div className="flex flex-col gap-3">
            <Campo rotulo="Nomes" dica="Aceita “12 Maria Silva”, só “Maria Silva” ou colunas número; nome; matrícula.">
              <textarea
                data-teste="texto-importar"
                rows={8}
                value={texto}
                disabled={!!arquivo}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={'1 Ana Souza\n2 Bruno Lima\nCarla Dias'}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              />
            </Campo>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={entrada}
                type="file"
                accept=".csv,.xlsx,text/csv"
                className="sr-only"
                data-teste="arquivo-importar"
                onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); ver.reset() }}
              />
              <Button type="button" variant="outline" onClick={() => entrada.current?.click()}>
                <FileUp /> Escolher arquivo
              </Button>
              {arquivo ? (
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="truncate">{arquivo.name}</span>
                  <button
                    type="button"
                    className="shrink-0 text-primary underline"
                    onClick={() => { setArquivo(null); if (entrada.current) entrada.current.value = '' }}
                  >
                    tirar
                  </button>
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">.csv ou .xlsx, até 2 MB</span>
              )}
            </div>
            <MensagemErro>{ver.isError && mensagemDe(ver.error)}</MensagemErro>
          </div>
        )}

        {previa && (
          <div className="flex flex-col gap-3" data-teste="previa">
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Contagem rotulo="Novos" valor={novos} teste="previa-novos" />
              <Contagem rotulo="Para conferir" valor={linhasComAviso.size} teste="previa-avisos-n" />
              <Contagem rotulo="Ignoradas" valor={ignoradas} teste="previa-ignoradas" alerta={ignoradas > 0} />
            </dl>

            {ignoradas > 0 && (
              <div data-teste="previa-problemas">
                <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-dupla-texto">
                  <TriangleAlert className="size-4" /> Linhas ignoradas
                </h3>
                <ul className="divide-y rounded-lg bg-dupla-fundo text-sm">
                  {previa.problemas.map((p, i) => (
                    <li key={i} className="px-3 py-2">
                      {p.linha !== null && <span className="font-medium">Linha {p.linha}: </span>}
                      {p.mensagem}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {avisos.length > 0 && (
              <div data-teste="previa-avisos">
                <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                  <Info className="size-4" /> Confira
                </h3>
                <ul className="divide-y rounded-lg bg-muted/60 text-sm">
                  {avisos.map((a, i) => (
                    <li key={i} className="px-3 py-2">
                      <span className="font-medium">Linha {a.linha}: </span>
                      {a.mensagem}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Esses alunos entram mesmo assim.</p>
              </div>
            )}

            {novos > 0 ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Vão entrar</h3>
                <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border">
                  {previa.alunos.map((a) => (
                    <li key={a.linha} className="flex items-center gap-3 px-3 py-1.5">
                      <span className="w-9 shrink-0 text-right text-muted-foreground numeros">{a.numero}</span>
                      <span className="min-w-0 flex-1 truncate">{a.nome}</span>
                      {a.matricula && <span className="shrink-0 text-sm text-muted-foreground">Matr. {a.matricula}</span>}
                      {linhasComAviso.has(a.linha) && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">confira</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="rounded-lg bg-muted px-3 py-3 text-muted-foreground">Nenhuma linha dá para importar. Volte e ajuste a lista.</p>
            )}
            <MensagemErro>{gravar.isError && mensagemDe(gravar.error)}</MensagemErro>
          </div>
        )}

        <DialogFooter>
          {previa ? (
            <>
              <Button type="button" variant="outline" onClick={voltar}>Voltar</Button>
              <Button type="button" data-teste="confirmar-importar" disabled={novos === 0 || gravar.isPending} onClick={confirmar}>
                {gravar.isPending ? 'Importando...' : `Importar ${novos} ${novos === 1 ? 'aluno' : 'alunos'}`}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={aoFechar}>Cancelar</Button>
              <Button type="button" data-teste="ver-previa" disabled={ver.isPending || (!arquivo && !texto.trim())} onClick={pedirPrevia}>
                {ver.isPending ? 'Lendo...' : 'Ver prévia'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Contagem({ rotulo, valor, teste, alerta }: { rotulo: string; valor: number; teste?: string; alerta?: boolean }) {
  return (
    <div className={alerta ? 'rounded-lg bg-dupla-fundo px-2 py-2' : 'rounded-lg bg-muted/60 px-2 py-2'}>
      <dt className="text-xs text-muted-foreground sm:text-sm">{rotulo}</dt>
      <dd className="text-2xl font-semibold numeros" data-teste={teste}>{valor}</dd>
    </div>
  )
}
