import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Check, ChevronRight, Copy, LogIn, Plus, School } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCriarEscola, useEntrarEscola, useEu } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { Campo, MensagemErro, Secao, Titulo } from '@/componentes/Pecas'

export function TelaEscolas() {
  const eu = useEu()
  if (eu.isPending) return <Carregando />
  if (eu.isError) return <ErroTela erro={eu.error} tentar={() => eu.refetch()} />
  const escolas = eu.data.escolas

  return (
    <div className="flex flex-col gap-4">
      <Titulo titulo="Escolas" sub="Junte seus professores numa escola para a coordenação ver as médias das turmas." />

      <Secao titulo="Suas escolas">
        {escolas.length === 0 ? (
          <p className="text-muted-foreground" data-teste="sem-escolas">
            Você ainda não está em nenhuma escola. Crie uma ou entre com o código de convite.
          </p>
        ) : (
          <ul className="-mx-4 divide-y border-t" data-teste="lista-escolas">
            {escolas.map((e) => {
              const coord = e.papel === 'coordenador'
              const miolo = (
                <>
                  <School className="size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{e.nome}</div>
                    <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                      <span>{coord ? 'Coordenação' : 'Professor'}</span>
                      {e.codigo && <span>Convite <span className="font-mono tracking-wider text-foreground" data-teste="codigo-escola">{e.codigo}</span></span>}
                    </div>
                  </div>
                  {coord && <span className="flex items-center gap-1 text-sm font-medium text-primary">Painel <ChevronRight className="size-4" /></span>}
                </>
              )
              return (
                <li key={e.id}>
                  {coord ? (
                    <Link to={`/escolas/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">{miolo}</Link>
                  ) : (
                    <div className="flex items-center gap-3 px-4 py-3">{miolo}</div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Secao>

      <div className="grid gap-4 md:grid-cols-2">
        <NovaEscola />
        <EntrarNaEscola />
      </div>
    </div>
  )
}

function NovaEscola() {
  const [nome, setNome] = useState('')
  const criar = useCriarEscola()

  function enviar(e: FormEvent) {
    e.preventDefault()
    criar.mutate(nome.trim(), { onSuccess: () => setNome('') })
  }

  return (
    <Secao titulo="Criar escola">
      <form onSubmit={enviar} className="flex flex-col gap-3">
        <Campo rotulo="Nome da escola">
          <Input required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Escola Estadual Centro" />
        </Campo>
        <MensagemErro>{criar.isError && mensagemDe(criar.error)}</MensagemErro>
        <Button type="submit" disabled={criar.isPending || !nome.trim()}>
          <Plus /> {criar.isPending ? 'Criando...' : 'Criar escola'}
        </Button>
      </form>
      {criar.data && (
        <div className="mt-4 rounded-lg bg-muted/60 p-3" data-teste="escola-criada">
          <p className="text-sm">
            <span className="font-medium">{criar.data.nome}</span> criada. Passe este código para os colegas entrarem:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="rounded-md bg-card px-3 py-1.5 font-mono text-2xl font-semibold tracking-widest" data-teste="codigo-convite">
              {criar.data.codigo}
            </span>
            <CopiarCodigo codigo={criar.data.codigo} />
          </div>
          <Button asChild variant="link" className="mt-1 h-auto px-0">
            <Link to={`/escolas/${criar.data.id}`}>Abrir o painel da escola</Link>
          </Button>
        </div>
      )}
    </Secao>
  )
}

function CopiarCodigo({ codigo }: { codigo: string }) {
  const [copiado, setCopiado] = useState(false)
  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      toast.error('Não deu para copiar. Selecione o código e copie na mão.')
    }
  }
  return (
    <Button type="button" variant="outline" size="icon" onClick={copiar} aria-label="Copiar código">
      {copiado ? <Check /> : <Copy />}
    </Button>
  )
}

function EntrarNaEscola() {
  const [codigo, setCodigo] = useState('')
  const entrar = useEntrarEscola()

  function enviar(e: FormEvent) {
    e.preventDefault()
    entrar.mutate(codigo.trim(), { onSuccess: () => setCodigo('') })
  }

  return (
    <Secao titulo="Entrar com código">
      <form onSubmit={enviar} className="flex flex-col gap-3">
        <Campo rotulo="Código de convite" dica="Quem coordena a escola passa o código.">
          <Input
            required
            maxLength={20}
            autoCapitalize="characters"
            autoComplete="off"
            className="font-mono tracking-widest uppercase"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="ABCD1234"
          />
        </Campo>
        <MensagemErro>{entrar.isError && mensagemDe(entrar.error)}</MensagemErro>
        <Button type="submit" disabled={entrar.isPending || !codigo.trim()}>
          <LogIn /> {entrar.isPending ? 'Entrando...' : 'Entrar na escola'}
        </Button>
      </form>
      {entrar.data && (
        <p className="mt-4 rounded-lg bg-certa-fundo px-3 py-2 text-certa-texto" role="status" data-teste="escola-entrou">
          {entrar.data.ja_era_membro
            ? `Você já estava em ${entrar.data.nome}.`
            : `Pronto, você entrou em ${entrar.data.nome} como ${entrar.data.papel}.`}
        </p>
      )}
    </Secao>
  )
}
