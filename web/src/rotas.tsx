import type { ComponentType } from 'react'
import { createBrowserRouter } from 'react-router'
import { Moldura } from '@/componentes/Moldura'
import { Carregando, ErroDeRota } from '@/componentes/Estados'
import { TelaEntrar } from '@/telas/conta/TelaEntrar'
import { TelaCriarConta } from '@/telas/conta/TelaCriarConta'
import { TelaTurmas } from '@/telas/turma/TelaTurmas'
import { TelaCorrigir } from '@/telas/corrigir/TelaCorrigir'
import { TelaNaoEncontrada } from '@/telas/TelaNaoEncontrada'
import { importar } from '@/lib/carregar'

// tela carregada so quando abre. o service worker guarda todos os blocos, entao abre sem internet tambem
function sobDemanda(carregar: () => Promise<Record<string, unknown>>, nome: string) {
  return {
    lazy: async () => ({ Component: (await importar(carregar))[nome] as ComponentType }),
    hydrateFallbackElement: <Carregando />,
  }
}

// telas sem login. o resto passa pela moldura, que confere a sessao
const PUBLICAS = [/^\/a\//, /^\/entrar\/?$/, /^\/criar-conta\/?$/]

export function ehPublica(caminho: string) {
  return PUBLICAS.some((r) => r.test(caminho))
}

// pra acrescentar tela nova (boletim, escolas, diagnostico...) e so por aqui e no menu em componentes/navegacao.ts
export const roteador = createBrowserRouter([
  // portal do aluno: o qr dos cartoes impressos aponta pra /a/<codigo>, nao mudar
  { path: '/a/:codigo', ...sobDemanda(() => import('@/telas/portal/TelaPortal'), 'TelaPortal'), errorElement: <ErroDeRota /> },
  { path: '/entrar', element: <TelaEntrar />, errorElement: <ErroDeRota /> },
  { path: '/criar-conta', element: <TelaCriarConta />, errorElement: <ErroDeRota /> },
  {
    element: <Moldura />,
    errorElement: <ErroDeRota />,
    children: [
      { path: '/', element: <TelaTurmas /> },
      { path: '/turmas/:id', ...sobDemanda(() => import('@/telas/turma/TelaTurma'), 'TelaTurma') },
      { path: '/turmas/:id/nova-prova', ...sobDemanda(() => import('@/telas/prova/TelaNovaProva'), 'TelaNovaProva') },
      // as telas que nao sao do caminho inicial carregam so quando abrem (a correcao fica de fora, abre rapido)
      { path: '/alunos/:id', ...sobDemanda(() => import('@/telas/aluno/TelaAluno'), 'TelaAluno') },
      { path: '/escolas', ...sobDemanda(() => import('@/telas/escolas/TelaEscolas'), 'TelaEscolas') },
      { path: '/escolas/:id', ...sobDemanda(() => import('@/telas/escolas/TelaEscola'), 'TelaEscola') },
      { path: '/diagnostico', ...sobDemanda(() => import('@/telas/diagnostico/TelaDiagnostico'), 'TelaDiagnostico') },
      { path: '/provas/:id', ...sobDemanda(() => import('@/telas/prova/TelaProva'), 'TelaProva') },
      { path: '/provas/:id/corrigir', element: <TelaCorrigir /> },
      // sem prova: cada cartao diz de qual prova e
      { path: '/corrigir', element: <TelaCorrigir /> },
      { path: '/correcoes/:id', ...sobDemanda(() => import('@/telas/correcao/TelaCorrecao'), 'TelaCorrecao') },
      { path: '*', element: <TelaNaoEncontrada /> },
    ],
  },
])
