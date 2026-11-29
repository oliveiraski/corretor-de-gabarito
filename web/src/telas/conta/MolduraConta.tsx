import type { ReactNode } from 'react'
import { Marca } from '@/componentes/Marca'
import { BotaoTema } from '@/componentes/EscolhaTema'

// no celular fica solto no alto, na tela larga vira um cartao no meio
export function MolduraConta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center px-4 pt-12 pb-10 sm:justify-center sm:py-10">
      <BotaoTema className="absolute top-2 right-2" />
      <div className="w-full max-w-sm sm:max-w-[26rem]">
        <div className="mb-8 flex items-center gap-3 sm:mb-6">
          <Marca animar className="size-11" />
          <div>
            <div className="text-lg font-semibold leading-tight">Corretor de gabarito</div>
            <div className="text-sm text-muted-foreground">Correção de prova pela foto do cartão</div>
          </div>
        </div>
        <div className="sm:rounded-xl sm:border sm:bg-card sm:p-6 sm:sombra-cartao">
          <h1 className="mb-5 text-2xl font-semibold tracking-tight">{titulo}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}
