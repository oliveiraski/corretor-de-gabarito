import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useCriarProva, useTurma } from '@/api/consultas'
import { mensagemDe } from '@/api/cliente'
import { Carregando, ErroTela } from '@/componentes/Estados'
import { Titulo } from '@/componentes/Pecas'
import { FormProva } from './FormProva'
import { questaoVazia } from './dados'

export function TelaNovaProva() {
  const turmaId = Number(useParams().id)
  const turma = useTurma(turmaId)
  const criar = useCriarProva(turmaId)
  const navegar = useNavigate()

  if (turma.isPending) return <Carregando />
  if (turma.isError) return <ErroTela erro={turma.error} tentar={() => turma.refetch()} />

  return (
    <>
      <Titulo voltar={turma.data.nome} voltarPara={`/turmas/${turmaId}?aba=provas`} titulo="Nova prova" />
      <FormProva
        inicial={{
          titulo: '', data: null, valor: 10, k: 5, versoes: 1, embaralhar: false,
          questoes: Array.from({ length: 10 }, questaoVazia),
        }}
        botao="Criar prova"
        salvando={criar.isPending}
        erro={criar.isError && mensagemDe(criar.error)}
        aoSalvar={(d) =>
          criar.mutate(d, {
            onSuccess: (p) => {
              toast.success('Prova criada. Agora é só imprimir os cartões.')
              navegar(`/provas/${p.id}?aba=cartoes`, { replace: true })
            },
          })
        }
      />
    </>
  )
}
