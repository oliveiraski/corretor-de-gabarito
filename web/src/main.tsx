import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import '@/tema'
import { ErroApi } from '@/api/cliente'
import { roteador, ehPublica } from '@/rotas'
import { recarregarUmaVez } from '@/lib/carregar'
import './index.css'

function semSessao(erro: unknown) {
  if (!(erro instanceof ErroApi) || erro.status !== 401) return
  const aqui = window.location.pathname
  if (ehPublica(aqui)) return
  clienteQuery.removeQueries({ queryKey: ['eu'] })
  roteador.navigate(`/entrar?volta=${encodeURIComponent(aqui + window.location.search)}`, { replace: true })
}

const clienteQuery = new QueryClient({
  queryCache: new QueryCache({ onError: semSessao }),
  mutationCache: new MutationCache({ onError: semSessao }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // sem isso a consulta fica parada pra sempre quando o aparelho ta offline
      networkMode: 'always',
      // erro 4xx nao adianta repetir, e offline tambem nao
      retry: (n, erro) => {
        if (erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) return false
        if (erro instanceof ErroApi && erro.status === 0 && navigator.onLine === false) return false
        return n < 2
      },
    },
    mutations: { networkMode: 'always' },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={clienteQuery}>
      <RouterProvider router={roteador} />
      <Toaster position="top-center" richColors closeButton />
    </QueryClientProvider>
  </StrictMode>,
)

// o vite avisa quando nao consegue baixar um pedaco que ja estava no html: versao velha, recarrega limpo
window.addEventListener('vite:preloadError', (e) => {
  if (recarregarUmaVez()) e.preventDefault()
})
