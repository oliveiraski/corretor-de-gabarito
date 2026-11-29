import { useState } from 'react'
import { useParams } from 'react-router'
import { ChevronDown, Clock, KeyRound } from 'lucide-react'
import { Marca } from '@/componentes/Marca'
import { usePortal } from '@/api/consultas'
import { ErroApi } from '@/api/cliente'
import type { ProvaPortal, ProvaPortalPendente } from '@/api/tipos'
import { BlocoAvisos } from '@/componentes/Avisos'
import { Carregando, ErroTela, Vazio } from '@/componentes/Estados'
import { GradeQuestoes, LegendaEstados } from '@/componentes/GradeQuestoes'
import { Nota } from '@/componentes/Pecas'
import { data } from '@/lib/formatar'
import { cn } from '@/lib/utils'
import { BotaoTema } from '@/componentes/EscolhaTema'

// tela publica que o qr do cartao abre, sem login e sem a moldura do app
export function TelaPortal() {
  const codigo = (useParams().codigo ?? '').trim()
  const portal = usePortal(codigo)
  // abre a primeira que ja tem nota
  const primeiraCorrigida = portal.data?.provas.find((p) => p.corrigida)?.id

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
          <Marca animar className="size-7" />
          <span className="font-semibold">Minhas notas</span>
          <span className="ml-auto font-mono text-sm text-muted-foreground">{codigo}</span>
          <BotaoTema className="-mr-2" />
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pt-5 pb-16">
        {portal.isPending && <Carregando />}
        {portal.isError && <ErroPortal erro={portal.error} tentar={() => portal.refetch()} />}
        {portal.isSuccess && (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl" data-teste="portal-nome">{portal.data.aluno.nome}</h1>
              <p className="mt-1 text-muted-foreground">{portal.data.turma} · nº {portal.data.aluno.numero}</p>
            </div>
            {portal.data.provas.length === 0 ? (
              <Vazio frase="Nenhuma prova publicada ainda. Quando o professor publicar, a nota aparece aqui." />
            ) : (
              <ul className="flex flex-col gap-4">
                {portal.data.provas.map((p) => p.corrigida
                  ? <ProvaDoAluno key={p.id} p={p} codigo={codigo} abertaAntes={p.id === primeiraCorrigida} />
                  : <ProvaPendente key={p.id} p={p} />)}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function ProvaPendente({ p }: { p: ProvaPortalPendente }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card sombra-cartao p-4" data-teste="portal-pendente">
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{p.titulo}</div>
        {p.data && <div className="text-sm text-muted-foreground numeros">{data(p.data)}</div>}
      </div>
      <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-sm text-muted-foreground">Ainda não corrigida</span>
    </li>
  )
}

function ErroPortal({ erro, tentar }: { erro: unknown; tentar: () => void }) {
  if (erro instanceof ErroApi && (erro.status === 404 || erro.status === 429)) {
    const Icone = erro.status === 429 ? Clock : KeyRound
    return (
      <div className="flex flex-col items-center gap-3 px-2 py-14 text-center" role="alert" data-teste="portal-erro">
        <Icone className="size-10 text-muted-foreground" />
        <p className="max-w-sm text-lg">{erro.message}</p>
        {erro.status === 404 && <p className="text-sm text-muted-foreground">O código tem 8 letras e números e fica embaixo do QR, no cartão.</p>}
      </div>
    )
  }
  return <ErroTela erro={erro} tentar={tentar} />
}

function ProvaDoAluno({ p, codigo, abertaAntes }: { p: ProvaPortal; codigo: string; abertaAntes: boolean }) {
  const [aberta, setAberta] = useState(abertaAntes)
  const [cartao, setCartao] = useState(false)
  const imagem = p.imagem || `/api/portal/${codigo}/correcoes/${p.id}/cartao.jpg`
  return (
    <li className="rounded-xl border bg-card sombra-cartao" data-teste="portal-prova">
      <button type="button" className="flex w-full items-center gap-3 rounded-xl p-4 text-left transition-colors duration-150 hover:bg-muted/40" onClick={() => setAberta((v) => !v)} aria-expanded={aberta}>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{p.titulo}</div>
          <div className="text-sm text-muted-foreground numeros">
            {[data(p.data), `${p.acertos} de ${p.total} questões`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <Nota nota={p.nota} valor={p.valor} tamanho="m" />
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200', aberta && 'rotate-180')} />
      </button>
      {aberta && (
        <div className="flex flex-col gap-4 border-t p-4">
          <BlocoAvisos avisos={p.avisos} />
          <GradeQuestoes questoes={p.questoes} avisos={p.avisos} />
          <LegendaEstados />
          {cartao ? (
            <img src={imagem} alt={`Seu cartão da ${p.titulo}, corrigido`} className="w-full rounded-lg border bg-white" />
          ) : (
            <button type="button" className="self-start text-[15px] font-medium text-primary hover:underline" onClick={() => setCartao(true)}>
              Ver meu cartão corrigido
            </button>
          )}
        </div>
      )}
    </li>
  )
}
