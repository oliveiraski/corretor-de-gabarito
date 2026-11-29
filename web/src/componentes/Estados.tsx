import type { ReactNode } from 'react'
import { Link, isRouteErrorResponse, useRouteError } from 'react-router'
import { AlertCircle, RotateCw, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErroApi, mensagemDe } from '@/api/cliente'
import { Marca } from './Marca'
import { ehVersaoVelha, recarregarLimpo } from '@/lib/carregar'
import { IlusCartoes } from './Ilustracoes'

export function Carregando({ texto = 'Carregando...' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground" role="status">
      <Marca girando className="size-6" />
      <span>{texto}</span>
    </div>
  )
}

export function ErroTela({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  const semRede = erro instanceof ErroApi && erro.status === 0
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center" role="alert" data-teste={semRede ? 'erro-sem-internet' : undefined}>
      {semRede ? <WifiOff className="size-8 text-muted-foreground" /> : <AlertCircle className="size-8 text-destructive" />}
      {semRede ? (
        <div>
          <p className="text-lg font-medium">Sem internet</p>
          <p className="mt-1 max-w-md text-muted-foreground">Confira a conexão e tente de novo.</p>
        </div>
      ) : (
        <p className="max-w-md text-base">{mensagemDe(erro)}</p>
      )}
      {tentar && (
        <Button variant="outline" onClick={tentar}>
          <RotateCw /> Tentar de novo
        </Button>
      )}
    </div>
  )
}

// ilustracao: um desenho dos Ilustracoes, ou null pra nenhum
export function Vazio({ frase, acao, ilustracao }: { frase: string; acao?: ReactNode; ilustracao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-4 py-10 text-center">
      {ilustracao === undefined ? <IlusCartoes /> : ilustracao}
      <p className="max-w-md text-base text-pretty text-muted-foreground">{frase}</p>
      {acao}
    </div>
  )
}

export function ErroDeRota() {
  const erro = useRouteError()
  const msg = isRouteErrorResponse(erro) ? `Erro ${erro.status}` : mensagemDe(erro)
  if (ehVersaoVelha(erro)) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center" data-teste="versao-nova">
        <Marca animar className="size-12" />
        <p className="text-lg font-medium">O app foi atualizado.</p>
        <p className="text-muted-foreground">Recarregue para abrir a versão nova. Nada do que você fez se perde.</p>
        <Button onClick={() => void recarregarLimpo()}><RotateCw /> Recarregar</Button>
      </div>
    )
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <AlertCircle className="size-10 text-destructive" />
      <p className="text-lg font-medium">A página deu erro.</p>
      <p className="text-muted-foreground">{msg}</p>
      <Button asChild>
        <Link to="/">Voltar ao início</Link>
      </Button>
    </div>
  )
}
