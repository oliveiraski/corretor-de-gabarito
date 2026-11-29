import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { CheckCircle2, ExternalLink, PencilLine, SkipForward, Trash2, Undo2, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useApagarCorrecao, useCorrecao, useCorrecoes, useMudarCorrecao, useProva, useTurma } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import type { Correcao, MudancaCorrecao, Prova, QuestaoCorrigida } from '@/api/tipos'
import { BlocoAvisos } from '@/componentes/Avisos'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { GradeQuestoes, LegendaEstados } from '@/componentes/GradeQuestoes'
import { Campo, MensagemErro, Nota, Secao, Titulo } from '@/componentes/Pecas'
import { Confirmar } from '@/componentes/Confirmar'
import { hora } from '@/lib/formatar'
import { EditarQuestao } from './EditarQuestao'

export function TelaCorrecao() {
  const id = Number(useParams().id)
  const correcao = useCorrecao(id)
  if (correcao.isPending) return <Carregando />
  if (correcao.isError) return <ErroTela erro={correcao.error} tentar={() => correcao.refetch()} />
  return <ComProva c={correcao.data} />
}

function ComProva({ c }: { c: Correcao }) {
  const prova = useProva(c.prova.id)
  if (prova.isPending) return <Carregando />
  if (prova.isError) return <ErroTela erro={prova.error} tentar={() => prova.refetch()} />
  return <Detalhe c={c} prova={prova.data} />
}

function Detalhe({ c, prova }: { c: Correcao; prova: Prova }) {
  const podeAlterar = prova.papel !== 'coordenador'
  const mudar = useMudarCorrecao(c.id)
  const apagar = useApagarCorrecao(c.id, prova.id)
  const navegar = useNavigate()
  const [editando, setEditando] = useState<QuestaoCorrigida | null>(null)
  const questoes = c.questoes ?? []
  const fracas = [...new Set(c.duvidas.map((d) => d.questao))]
  // conferindo uma atras da outra (vem do botao da aba correcoes)
  const [busca] = useSearchParams()
  const emSequencia = busca.get('conferir') === '1'
  const todas = useCorrecoes(prova.id)
  const pendentes = (todas.data ?? []).filter((x) => !x.conferida && x.id !== c.id)
  const lista = `/provas/${prova.id}?aba=correcoes`

  function proxima() {
    if (pendentes.length) navegar(`/correcoes/${pendentes[0].id}?conferir=1`, { replace: true })
    else {
      toast.success('Tudo conferido.')
      navegar(lista, { replace: true })
    }
  }

  function confirmar() {
    mudar.mutate({ conferida: true, ...(fracas.length ? { conferidas: fracas } : {}) }, {
      onSuccess: () => {
        if (emSequencia) proxima()
        else toast.success('Correção conferida.')
      },
      onError: (e) => toast.error(mensagemDe(e)),
    })
  }

  function enviar(d: MudancaCorrecao, ok?: string) {
    mudar.mutate(d, {
      onSuccess: (r) => {
        setEditando(null)
        toast.success(ok ?? 'Correção atualizada.')
        for (const m of r.mensagens ?? []) toast.info(m)
      },
      onError: (e) => toast.error(mensagemDe(e)),
    })
  }

  return (
    <>
      <Titulo
        voltar={prova.titulo}
        voltarPara={`/provas/${prova.id}?aba=correcoes`}
        titulo={c.aluno ? `${c.aluno.numero}. ${c.aluno.nome}` : <span className="inline-flex items-center gap-2"><UserX className="size-7 text-dupla" /> Cartão sem aluno</span>}
        sub={
          <span className="numeros">
            Cartão {c.cartao}{prova.versoes > 1 && ` · versão ${c.versao}`} · lido {hora(c.atualizado_em)}
            {c.editada && <span className="ml-2 inline-flex items-center gap-1"><PencilLine className="size-3.5" /> corrigida à mão</span>}
          </span>
        }
        acoes={podeAlterar && (
          <Confirmar
            titulo="Apagar esta correção?"
            texto="A nota some e o cartão volta a ficar sem correção. A foto também é apagada."
            aoConfirmar={() => apagar.mutate(undefined, {
              onSuccess: () => { toast.success('Correção apagada.'); navegar(`/provas/${prova.id}?aba=correcoes`, { replace: true }) },
              onError: (e) => toast.error(mensagemDe(e)),
            })}
          >
            <Button variant="outline"><Trash2 /> Apagar</Button>
          </Confirmar>
        )}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex flex-col gap-4 lg:order-2">
          {c.falta_aluno && podeAlterar && <EscolherAluno c={c} prova={prova} aoEscolher={(alunoId) => enviar({ aluno_id: alunoId }, 'Aluno escolhido.')} salvando={mudar.isPending} />}
          {podeAlterar && (c.conferida ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-certa/40 bg-certa-fundo px-4 py-3" data-teste="ja-conferida">
              <span className="inline-flex items-center gap-2 font-medium text-certa-texto"><CheckCircle2 className="size-5" /> Conferida</span>
              <button type="button" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" disabled={mudar.isPending} onClick={() => enviar({ conferida: false }, 'Voltou para a conferir.')}>
                <Undo2 className="size-3.5" /> desfazer
              </button>
              {emSequencia && (
                <Button size="sm" variant="outline" className="ml-auto" onClick={proxima}><SkipForward /> Próxima</Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl border bg-card sombra-cartao p-3">
              {emSequencia && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span className="numeros">{pendentes.length === 0 ? 'Última para conferir' : `Faltam ${pendentes.length + 1} para conferir`}</span>
                  <Link to={lista} className="hover:text-foreground hover:underline">parar</Link>
                </div>
              )}
              <div className="flex gap-2">
                <Button size="lg" className="h-12 flex-1 text-[16px]" disabled={mudar.isPending} onClick={confirmar} data-teste="confirmar-correcao">
                  <CheckCircle2 className="size-5" /> {fracas.length ? 'Conferi, está certa' : 'Está certa'}
                </Button>
                {emSequencia && pendentes.length > 0 && (
                  <Button size="lg" variant="outline" className="h-12" disabled={mudar.isPending} onClick={proxima} aria-label="Pular esta">
                    <SkipForward className="size-5" />
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">Se alguma questão foi lida errado, toque nela abaixo pra corrigir antes.</p>
            </div>
          ))}
          <BlocoAvisos avisos={c.avisos} aoEscolher={podeAlterar ? (a) => setEditando(questoes.find((q) => q.numero === a.questao) ?? null) : undefined} />
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card sombra-cartao p-4">
            <Nota nota={c.nota} valor={c.valor} tamanho="gg" />
            <div className="text-right text-muted-foreground numeros">
              <div>{c.acertos} de {c.total} questões</div>
              <div className="text-sm">{c.pontos} de {c.peso_total} em peso</div>
            </div>
          </div>
          <Secao titulo="Questões" acoes={podeAlterar && <span className="text-sm text-muted-foreground">toque para corrigir</span>}>
            <GradeQuestoes questoes={questoes} avisos={c.avisos} aoTocar={podeAlterar ? setEditando : undefined} destaque={editando?.numero} />
            <div className="mt-3"><LegendaEstados /></div>
          </Secao>
        </div>

        <div className="flex flex-col gap-2 lg:order-1">
          <img
            // atualizado_em vem em segundos, se a edicao cai no mesmo segundo a imagem velha fica no cache
            src={`${c.imagem}?v=${encodeURIComponent(c.atualizado_em + versaoImagem(c))}`}
            alt={`Cartão ${c.cartao} corrigido, com as marcações coloridas`}
            className="w-full rounded-xl border bg-white"
            data-teste="cartao-anotado"
          />
          <a href={c.foto} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-primary hover:underline">
            <ExternalLink className="size-4" /> Ver a foto original
          </a>
        </div>
      </div>

      {editando && (
        <EditarQuestao
          c={c}
          prova={prova}
          questao={editando}
          fraca={fracas.includes(editando.numero)}
          salvando={mudar.isPending}
          aoFechar={() => setEditando(null)}
          aoSalvar={enviar}
        />
      )}
    </>
  )
}

function EscolherAluno({ c, prova, aoEscolher, salvando }: {
  c: Correcao
  prova: Prova
  aoEscolher: (alunoId: number) => void
  salvando: boolean
}) {
  const turma = useTurma(prova.turma.id)
  const [aluno, setAluno] = useState('')
  return (
    <section className="rounded-xl border border-dupla bg-dupla-fundo p-4" data-teste="escolher-aluno">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><UserX className="size-5 text-dupla-texto" /> De quem é este cartão?</h2>
      <p className="mb-3 text-sm">O cartão {c.cartao} é em branco. A nota só entra no relatório depois de escolher o aluno.</p>
      {turma.isPending ? <Carregando texto="Carregando alunos..." /> : turma.isError ? <MensagemErro>{mensagemDe(turma.error)}</MensagemErro> : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Campo rotulo="Aluno">
              <select className="h-11 w-full rounded-md border border-input bg-card px-3 text-base" value={aluno} onChange={(e) => setAluno(e.target.value)}>
                <option value="">Escolha...</option>
                {turma.data.alunos.map((a) => <option key={a.id} value={a.id}>{a.numero}. {a.nome}</option>)}
              </select>
            </Campo>
          </div>
          <Button disabled={!aluno || salvando} onClick={() => aoEscolher(Number(aluno))}>Salvar aluno</Button>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Se o aluno já tinha correção nesta prova, ela é trocada por esta.</p>
    </section>
  )
}

function versaoImagem(c: Correcao) {
  return '-' + (c.questoes ?? []).map((q) => q.marcada || '_').join('') + c.avisos.length
}
