import { Camera, Microscope, School, Building2, type LucideIcon } from 'lucide-react'

export interface ItemMenu {
  rotulo: string
  para: string
  icone: LucideIcon
}

// menu de cima
export const MENU: ItemMenu[] = [
  { rotulo: 'Turmas', para: '/', icone: School },
  { rotulo: 'Corrigir', para: '/corrigir', icone: Camera },
  { rotulo: 'Escolas', para: '/escolas', icone: Building2 },
  { rotulo: 'Diagnóstico', para: '/diagnostico', icone: Microscope },
]
