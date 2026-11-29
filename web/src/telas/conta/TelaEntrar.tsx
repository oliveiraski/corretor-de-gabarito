import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useEntrar } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Campo, MensagemErro } from '@/componentes/Pecas'
import { MolduraConta } from './MolduraConta'
import { destinoSeguro } from '@/lib/destino'

export function TelaEntrar() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const entrar = useEntrar()
  const navegar = useNavigate()
  const [busca] = useSearchParams()
  const volta = busca.get('volta')

  function enviar(e: FormEvent) {
    e.preventDefault()
    entrar.mutate({ email: email.trim(), senha }, { onSuccess: () => navegar(destinoSeguro(volta), { replace: true }) })
  }

  return (
    <MolduraConta titulo="Entrar">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <Campo rotulo="E-mail">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        <Campo rotulo="Senha">
          <Input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Campo>
        <MensagemErro>{entrar.isError && mensagemDe(entrar.error)}</MensagemErro>
        <Button type="submit" size="lg" disabled={entrar.isPending}>
          {entrar.isPending ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>
      <p className="mt-6 text-center text-muted-foreground">
        Ainda não tem conta?{' '}
        <Link to={`/criar-conta${volta ? `?volta=${encodeURIComponent(volta)}` : ''}`} className="font-medium text-primary underline-offset-4 hover:underline">
          Criar conta
        </Link>
      </p>
    </MolduraConta>
  )
}
