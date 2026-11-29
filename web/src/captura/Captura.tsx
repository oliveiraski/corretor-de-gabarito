import { useRef, useState } from 'react'
import { Camera, Images, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { reduzirFoto } from './reduzirFoto'

// entrada de foto. hoje: camera do sistema (capture) ou varias da galeria
// a camera ao vivo entra aqui depois, com a mesma saida aoObter
export function Captura({ aoObter, aoFalhar, desativado }: {
  aoObter: (foto: Blob, nome: string) => void
  aoFalhar?: (nome: string, erro: Error) => void
  desativado?: boolean
}) {
  const camera = useRef<HTMLInputElement>(null)
  const galeria = useRef<HTMLInputElement>(null)
  const [preparando, setPreparando] = useState(0)

  async function receber(lista: FileList | null) {
    const arquivos = Array.from(lista ?? [])
    if (!arquivos.length) return
    setPreparando(arquivos.length)
    // uma por vez pra nao estourar a memoria do celular
    for (const a of arquivos) {
      try {
        aoObter(await reduzirFoto(a), a.name || 'foto.jpg')
      } catch (e) {
        aoFalhar?.(a.name || 'foto', e instanceof Error ? e : new Error(String(e)))
      }
      setPreparando((n) => n - 1)
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Button type="button" size="lg" className="h-16 text-lg" disabled={desativado} onClick={() => camera.current?.click()}>
        <Camera className="size-6" /> Tirar foto
      </Button>
      <Button type="button" size="lg" variant="outline" className="h-16 text-lg" disabled={desativado} onClick={() => galeria.current?.click()}>
        <Images className="size-6" /> Escolher fotos
      </Button>
      {preparando > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2" role="status">
          <Loader2 className="size-4 animate-spin" /> Preparando {preparando === 1 ? 'a foto' : `${preparando} fotos`}...
        </p>
      )}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-teste="foto-camera"
        onChange={(e) => { receber(e.target.files); e.target.value = '' }}
      />
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        data-teste="foto-galeria"
        onChange={(e) => { receber(e.target.files); e.target.value = '' }}
      />
    </div>
  )
}
