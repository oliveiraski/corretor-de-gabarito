import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useConfig, useCriarConta } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Campo, MensagemErro } from '@/componentes/Pecas'
import { MolduraConta } from './MolduraConta'
import { destinoSeguro } from '@/lib/destino'

export function TelaCriarConta() {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [codigo, setCodigo] = useState('')
  const config = useConfig()
  const pedeCodigo = config.data?.cadastro_com_codigo === true
  const criar = useCriarConta()
  const navegar = useNavigate()
  const [busca] = useSearchParams()
  const volta = busca.get('volta')

  function enviar(e: FormEvent) {
    e.preventDefault()
    criar.mutate(
      { nome: nome.trim(), email: email.trim(), senha, ...(pedeCodigo ? { codigo: codigo.trim() } : {}) },
      { onSuccess: () => navegar(destinoSeguro(volta), { replace: true }) },
    )
  }

  return (
    <MolduraConta titulo="Criar conta">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <Campo rotulo="Seu nome">
          <Input autoComplete="name" required minLength={2} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
        </Campo>
        <Campo rotulo="E-mail">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        <Campo rotulo="Senha" dica="Pelo menos 8 caracteres.">
          <Input type="password" autoComplete="new-password" required minLength={8} maxLength={200} value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Campo>
        {pedeCodigo && (
          <Campo rotulo="Código de cadastro" dica="Peça a quem cuida do sistema.">
            <Input required autoComplete="off" maxLength={200} value={codigo} onChange={(e) => setCodigo(e.target.value)} data-teste="codigo-cadastro" />
          </Campo>
        )}
        <MensagemErro>{criar.isError && mensagemDe(criar.error)}</MensagemErro>
        <Button type="submit" size="lg" disabled={criar.isPending}>
          {criar.isPending ? 'Criando...' : 'Criar conta'}
        </Button>
      </form>
      <p className="mt-6 text-center text-muted-foreground">
        Já tem conta?{' '}
        <Link to={`/entrar${volta ? `?volta=${encodeURIComponent(volta)}` : ''}`} className="font-medium text-primary underline-offset-4 hover:underline">
          Entrar
        </Link>
      </p>
    </MolduraConta>
  )
}
