import { useCallback } from 'react'
import { ImageOff, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'

// miniatura de um blob. a url e solta quando a imagem sai da tela
export function Miniatura({ foto, className }: { foto: Blob; className?: string }) {
  const ligarUrl = useCallback((img: HTMLImageElement | null) => {
    if (!img) return
    const u = URL.createObjectURL(foto)
    img.src = u
    return () => URL.revokeObjectURL(u)
  }, [foto])
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted', className)}>
      {foto.size ? <img ref={ligarUrl} alt="" className="size-full object-cover" /> : <ImageOff className="size-4 text-muted-foreground" />}
    </span>
  )
}

export function AvisoSemRede({ className }: { className?: string }) {
  return (
    <p
      className={cn('flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground', className)}
      role="status"
      data-teste="sem-internet"
    >
      <WifiOff className="mt-0.5 size-4 shrink-0" />
      Sem internet. As fotos ficam guardadas neste aparelho e são enviadas quando a conexão voltar.
    </p>
  )
}
