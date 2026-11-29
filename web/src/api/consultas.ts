import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErroApi, pedir } from './cliente'
import { esquecerUsuario, guardarUsuario, usuarioGuardado } from './usuarioGuardado'
import type {
  Aluno, Boletim, Cartao, Config, Correcao, Diagnostico, EscolaCriada, EscolaEntrada, MudancaCorrecao, PainelEscola,
  Portal, PreviaImportacao, Professor, Prova, ProvaNova, ProvaSalva, RelatorioProva, RelatorioTurma, Turma,
  TurmaResumo, Usuario,
} from './tipos'

export const chaves = {
  eu: ['eu'] as const,
  turmas: ['turmas'] as const,
  turma: (id: number) => ['turma', id] as const,
  relatorioTurma: (id: number) => ['relatorio-turma', id] as const,
  prova: (id: number) => ['prova', id] as const,
  cartoes: (id: number) => ['cartoes', id] as const,
  correcoes: (provaId: number) => ['correcoes', provaId] as const,
  relatorioProva: (id: number) => ['relatorio-prova', id] as const,
  correcao: (id: number) => ['correcao', id] as const,
  portal: (codigo: string) => ['portal', codigo] as const,
  boletim: (id: number) => ['boletim', id] as const,
  painelEscola: (id: number) => ['painel-escola', id] as const,
}

// ---------- conta

async function buscarEu() {
  try {
    const u = await pedir<Usuario>('/eu')
    guardarUsuario(u)
    return u
  } catch (e) {
    // sem rede usa o ultimo que entrou, pra dar pra corrigir offline
    if (e instanceof ErroApi && e.status === 0) {
      const g = usuarioGuardado()
      if (g) return g
    }
    if (e instanceof ErroApi && e.status === 401) esquecerUsuario()
    throw e
  }
}

export function useEu() {
  return useQuery({ queryKey: chaves.eu, queryFn: buscarEu, retry: false })
}

export function useEntrar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: { email: string; senha: string }) => pedir<Usuario>('/entrar', { metodo: 'POST', corpo: d }),
    onSuccess: (u) => {
      qc.clear()
      guardarUsuario(u)
      qc.setQueryData(chaves.eu, u)
    },
  })
}

// limites e regras da api, quase nao mudam
export function useConfig() {
  return useQuery({
    queryKey: ['config'],
    queryFn: () => pedir<Config>('/config'),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  })
}

export function useCriarConta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: { nome: string; email: string; senha: string; codigo?: string }) =>
      pedir<Usuario>('/conta', { metodo: 'POST', corpo: d }),
    onSuccess: (u) => {
      qc.clear()
      guardarUsuario(u)
      qc.setQueryData(chaves.eu, u)
    },
  })
}

export function useSair() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pedir<void>('/sair', { metodo: 'POST' }),
    // so esquece o usuario se o servidor fechou a sessao mesmo
    onSuccess: () => {
      qc.clear()
      esquecerUsuario()
    },
  })
}

// ---------- turmas e alunos

export function useTurmas() {
  return useQuery({ queryKey: chaves.turmas, queryFn: () => pedir<TurmaResumo[]>('/turmas') })
}

export function useTurma(id: number) {
  return useQuery({ queryKey: chaves.turma(id), queryFn: () => pedir<Turma>(`/turmas/${id}`) })
}

export function useRelatorioTurma(id: number) {
  return useQuery({ queryKey: chaves.relatorioTurma(id), queryFn: () => pedir<RelatorioTurma>(`/turmas/${id}/relatorio`) })
}

export function useCriarTurma() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (nome: string) => pedir<Turma>('/turmas', { metodo: 'POST', corpo: { nome } }),
    onSuccess: (t) => {
      qc.setQueryData(chaves.turma(t.id), t)
      qc.invalidateQueries({ queryKey: chaves.turmas })
    },
  })
}

export function useRenomearTurma(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (nome: string) => pedir<Turma>(`/turmas/${id}`, { metodo: 'PATCH', corpo: { nome } }),
    onSuccess: (t) => {
      qc.setQueryData(chaves.turma(id), t)
      qc.invalidateQueries({ queryKey: chaves.turmas })
    },
  })
}

export function useApagarTurma(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pedir<void>(`/turmas/${id}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: chaves.turma(id) })
      qc.invalidateQueries({ queryKey: chaves.turmas })
    },
  })
}

function invalidarTurma(qc: ReturnType<typeof useQueryClient>, turmaId: number) {
  qc.invalidateQueries({ queryKey: chaves.turma(turmaId) })
  qc.invalidateQueries({ queryKey: chaves.turmas })
  qc.invalidateQueries({ queryKey: chaves.relatorioTurma(turmaId) })
  qc.invalidateQueries({ queryKey: ['relatorio-prova'] })
  qc.invalidateQueries({ queryKey: ['cartoes'] })
  qc.invalidateQueries({ queryKey: ['boletim'] })
}

export function useAdicionarAluno(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (d: { numero: number | null; nome: string; matricula: string }) => {
      // a api recebe texto, uma linha por aluno. "12 Maria" ou so "Maria"
      const linha = d.numero ? `${d.numero} ${d.nome}` : d.nome
      const novos = await pedir<Aluno[]>(`/turmas/${turmaId}/alunos`, { metodo: 'POST', corpo: { texto: linha } })
      const mat = d.matricula.trim()
      if (mat && novos[0]) {
        return [await pedir<Aluno>(`/alunos/${novos[0].id}`, { metodo: 'PATCH', corpo: { matricula: mat } })]
      }
      return novos
    },
    onSettled: () => invalidarTurma(qc, turmaId),
  })
}

// importacao em massa: texto colado ou arquivo. a previa so interpreta, nao grava
export type EntradaImportacao = { texto: string } | { arquivo: File }

function corpoImportacao(e: EntradaImportacao) {
  if ('arquivo' in e) {
    const form = new FormData()
    form.append('arquivo', e.arquivo, e.arquivo.name)
    return { form }
  }
  return { corpo: { texto: e.texto } }
}

export function usePreviaImportacao(turmaId: number) {
  return useMutation({
    mutationFn: (e: EntradaImportacao) =>
      pedir<PreviaImportacao>(`/turmas/${turmaId}/alunos?previa=1`, { metodo: 'POST', ...corpoImportacao(e) }),
  })
}

export function useImportarAlunos(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (texto: string) => pedir<Aluno[]>(`/turmas/${turmaId}/alunos`, { metodo: 'POST', corpo: { texto } }),
    onSettled: () => invalidarTurma(qc, turmaId),
  })
}

export function useBoletim(id: number) {
  return useQuery({ queryKey: chaves.boletim(id), queryFn: () => pedir<Boletim>(`/alunos/${id}/boletim`) })
}

// ---------- compartilhar turma

export function useAdicionarProfessor(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (email: string) =>
      pedir<Professor[]>(`/turmas/${turmaId}/professores`, { metodo: 'POST', corpo: { email } }),
    onSuccess: (lista) => {
      qc.setQueryData<Turma>(chaves.turma(turmaId), (t) => (t ? { ...t, professores: lista } : t))
      qc.invalidateQueries({ queryKey: chaves.turma(turmaId) })
    },
  })
}

export function useRemoverProfessor(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (usuarioId: number) => pedir<void>(`/turmas/${turmaId}/professores/${usuarioId}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chaves.turma(turmaId) })
      qc.invalidateQueries({ queryKey: chaves.turmas })
    },
  })
}

// ---------- escolas

export function useCriarEscola() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (nome: string) => pedir<EscolaCriada>('/escolas', { metodo: 'POST', corpo: { nome } }),
    onSuccess: (r) => qc.setQueryData(chaves.eu, r.eu),
  })
}

export function useEntrarEscola() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (codigo: string) => pedir<EscolaEntrada>('/escolas/entrar', { metodo: 'POST', corpo: { codigo } }),
    onSuccess: (r) => {
      qc.setQueryData(chaves.eu, r.eu)
      qc.invalidateQueries({ queryKey: chaves.turmas })
    },
  })
}

export function usePainelEscola(id: number) {
  return useQuery({
    queryKey: chaves.painelEscola(id),
    queryFn: () => pedir<PainelEscola>(`/escolas/${id}/painel`),
    retry: false,
  })
}

// ---------- diagnostico (nao guarda nada)

export function diagnosticar(foto: Blob, nome = 'foto.jpg') {
  const form = new FormData()
  form.append('foto', foto, nome)
  return pedir<Diagnostico>('/diagnostico', { metodo: 'POST', form })
}

export function useEditarAluno(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: { id: number; nome: string; numero: number; matricula: string | null }) =>
      pedir<Aluno>(`/alunos/${d.id}`, { metodo: 'PATCH', corpo: { nome: d.nome, numero: d.numero, matricula: d.matricula } }),
    onSuccess: () => invalidarTurma(qc, turmaId),
  })
}

export function useApagarAluno(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => pedir<void>(`/alunos/${id}`, { metodo: 'DELETE' }),
    onSuccess: () => invalidarTurma(qc, turmaId),
  })
}

// ---------- provas

export function useProva(id: number) {
  return useQuery({ queryKey: chaves.prova(id), queryFn: () => pedir<Prova>(`/provas/${id}`), enabled: Number.isFinite(id) && id > 0 })
}

export function useCriarProva(turmaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: ProvaNova) => pedir<Prova>(`/turmas/${turmaId}/provas`, { metodo: 'POST', corpo: d }),
    onSuccess: (p) => {
      qc.setQueryData(chaves.prova(p.id), p)
      invalidarTurma(qc, turmaId)
    },
  })
}

export function useSalvarProva(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: Partial<ProvaNova>) => pedir<ProvaSalva>(`/provas/${id}`, { metodo: 'PATCH', corpo: d }),
    onSuccess: (p) => {
      qc.setQueryData(chaves.prova(id), p)
      qc.invalidateQueries({ queryKey: chaves.cartoes(id) })
      qc.invalidateQueries({ queryKey: chaves.correcoes(id) })
      qc.invalidateQueries({ queryKey: chaves.relatorioProva(id) })
      qc.invalidateQueries({ queryKey: ['correcao'] })
      invalidarTurma(qc, p.turma.id)
    },
  })
}

export function usePublicar(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (publicada: boolean) =>
      pedir<{ id: number; publicada: boolean }>(`/provas/${id}/publicar`, { metodo: 'POST', corpo: { publicada } }),
    onSuccess: (r) => {
      qc.setQueryData<Prova>(chaves.prova(id), (p) => (p ? { ...p, publicada: r.publicada } : p))
      qc.invalidateQueries({ queryKey: chaves.relatorioProva(id) })
      qc.invalidateQueries({ queryKey: ['turma'] })
    },
  })
}

export function useApagarProva(id: number, turmaId: number | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pedir<void>(`/provas/${id}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: chaves.prova(id) })
      if (turmaId) invalidarTurma(qc, turmaId)
    },
  })
}

// ---------- cartoes

export function useCartoes(provaId: number) {
  // a chamada e idempotente e cria os cartoes que faltam
  return useQuery({ queryKey: chaves.cartoes(provaId), queryFn: () => pedir<Cartao[]>(`/provas/${provaId}/cartoes`) })
}

export function useCriarBrancos(provaId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (quantidade: number) =>
      pedir<Cartao[]>(`/provas/${provaId}/cartoes/brancos`, { metodo: 'POST', corpo: { quantidade } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: chaves.cartoes(provaId) }),
  })
}

// ---------- leitura e correcoes

export function lerFoto(foto: Blob, nome = 'foto.jpg', sinal?: AbortSignal) {
  const form = new FormData()
  form.append('foto', foto, nome)
  return pedir<Correcao>('/ler', { metodo: 'POST', form, sinal })
}

export function useCorrecoes(provaId: number) {
  return useQuery({ queryKey: chaves.correcoes(provaId), queryFn: () => pedir<Correcao[]>(`/provas/${provaId}/correcoes`) })
}

export function useRelatorioProva(id: number) {
  return useQuery({ queryKey: chaves.relatorioProva(id), queryFn: () => pedir<RelatorioProva>(`/provas/${id}/relatorio`) })
}

export function useCorrecao(id: number) {
  return useQuery({ queryKey: chaves.correcao(id), queryFn: () => pedir<Correcao>(`/correcoes/${id}`) })
}

function invalidarDaProva(qc: ReturnType<typeof useQueryClient>, provaId: number) {
  qc.invalidateQueries({ queryKey: chaves.correcoes(provaId) })
  qc.invalidateQueries({ queryKey: chaves.relatorioProva(provaId) })
  qc.invalidateQueries({ queryKey: chaves.cartoes(provaId) })
  qc.invalidateQueries({ queryKey: chaves.prova(provaId) })
  qc.invalidateQueries({ queryKey: ['relatorio-turma'] })
  qc.invalidateQueries({ queryKey: ['turma'] })
}

export function useMudarCorrecao(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: MudancaCorrecao) => pedir<Correcao>(`/correcoes/${id}`, { metodo: 'PATCH', corpo: d }),
    onSuccess: (c) => {
      qc.setQueryData(chaves.correcao(id), c)
      invalidarDaProva(qc, c.prova.id)
    },
  })
}

export function useApagarCorrecao(id: number, provaId: number | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => pedir<void>(`/correcoes/${id}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: chaves.correcao(id) })
      if (provaId) invalidarDaProva(qc, provaId)
    },
  })
}

export function aposLeitura(qc: ReturnType<typeof useQueryClient>, c: Correcao) {
  qc.setQueryData(chaves.correcao(c.id), c)
  invalidarDaProva(qc, c.prova.id)
}

// ---------- portal do aluno (publico)

export function usePortal(codigo: string) {
  return useQuery({
    queryKey: chaves.portal(codigo),
    queryFn: () => pedir<Portal>(`/portal/${encodeURIComponent(codigo)}`),
    retry: false,
  })
}
