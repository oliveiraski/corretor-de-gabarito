import { useEffect, useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'
import { ResponsiveContainer } from 'recharts'

// largura util da folha a4 com margem de 14mm, menos o miolo do cartao
const LARGURA_FOLHA = 640

// o grafico mede a tela e nao refaz a conta quando a folha de impressao tem outra largura,
// entao antes de imprimir ele passa a usar a largura da folha
export function GraficoResponsivo({ children }: { children: ReactElement }) {
  const [imprimindo, setImprimindo] = useState(false)
  useEffect(() => {
    const antes = () => flushSync(() => setImprimindo(true))
    const depois = () => flushSync(() => setImprimindo(false))
    window.addEventListener('beforeprint', antes)
    window.addEventListener('afterprint', depois)
    return () => {
      window.removeEventListener('beforeprint', antes)
      window.removeEventListener('afterprint', depois)
    }
  }, [])
  return (
    <ResponsiveContainer width={imprimindo ? LARGURA_FOLHA : '100%'} height="100%">
      {children}
    </ResponsiveContainer>
  )
}
