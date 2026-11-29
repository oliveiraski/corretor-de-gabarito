import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function TelaNaoEncontrada() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-lg font-medium">Esta página não existe.</p>
      <Button asChild><Link to="/">Ir para as turmas</Link></Button>
    </div>
  )
}
