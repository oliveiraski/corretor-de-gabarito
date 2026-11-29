// formatos que a api devolve, so o que o app usa

export type Papel = 'dono' | 'professor' | 'coordenador'

export interface EscolaDoUsuario {
  id: number
  nome: string
  papel: 'professor' | 'coordenador'
  codigo: string | null
}

export interface Usuario {
  id: number
  nome: string
  email: string
  escolas: EscolaDoUsuario[]
}

export interface Ref {
  id: number
  nome: string
}

export interface TurmaResumo {
  id: number
  nome: string
  escola: Ref | null
  dono: Ref
  papel: Papel
  alunos: number
  provas: number
}

export interface Aluno {
  id: number
  numero: number
  nome: string
  matricula: string | null
  codigo: string
  portal: string
}

export interface AlunoCurto {
  id: number
  numero: number
  nome: string
}

export interface ProvaResumo {
  id: number
  titulo: string
  data: string | null
  valor: number
  n: number
  k: number
  versoes: number
  publicada: boolean
  corrigidos: number
}

export interface Professor {
  id: number
  nome: string
  email: string
}

export interface Turma {
  id: number
  nome: string
  escola: Ref | null
  dono: Ref
  papel: Papel
  alunos: Aluno[]
  provas: ProvaResumo[]
  professores: Professor[]
}

export interface Questao {
  numero: number
  corretas: string
  peso: number
  anulada: boolean
  conteudo: string
}

export interface QuestaoNova {
  corretas: string
  peso: number
  conteudo: string
  anulada: boolean
}

export interface LinhaGabarito {
  posicao: number
  questao: number
  corretas: string
  alternativas: string
}

export interface GabaritoVersao {
  letra: string
  questoes: LinhaGabarito[]
}

export interface Prova {
  id: number
  turma: Ref
  papel: Papel
  titulo: string
  data: string | null
  valor: number
  n: number
  k: number
  letras: string
  versoes: number
  embaralhar: boolean
  publicada: boolean
  questoes: Questao[]
  peso_total: number
  gabaritos: GabaritoVersao[]
  corrigidos: number
  cartoes: number
}

export interface ProvaSalva extends Prova {
  recalculadas: number
  aviso: string | null
}

export interface ProvaNova {
  titulo: string
  data?: string | null
  valor: number
  k: number
  versoes: number
  embaralhar: boolean
  questoes: QuestaoNova[]
}

export interface Cartao {
  numero: number
  prova_id: number
  versao: string
  aluno: AlunoCurto | null
  svg: string
  corrigido: boolean
}

export type TipoAviso = 'dupla' | 'branco' | 'duvidosa' | 'tremida'

export interface Aviso {
  tipo: TipoAviso
  questao: number | null
  letras: string
  texto: string
}

export type EstadoQuestao = 'certa' | 'errada' | 'branco' | 'dupla' | 'anulada'

export interface QuestaoCorrigida {
  numero: number
  posicao: number
  marcada: string
  marcada_impressa: string
  estado: EstadoQuestao
  corretas: string
  peso: number
  pontos: number
  conteudo: string
}

export interface Duvida {
  questao: number
  letra: string
  posicao: number
  letra_impressa: string
  densidade: number
}

export interface Correcao {
  id: number
  prova: { id: number; titulo: string }
  aluno: AlunoCurto | null
  cartao: number
  versao: string
  nota: number
  valor: number
  pontos: number
  peso_total: number
  acertos: number
  total: number
  tremida: boolean
  nitidez: number | null
  editada: boolean
  conferida: boolean
  falta_aluno: boolean
  imagem: string
  foto: string
  atualizado_em: string
  duvidas: Duvida[]
  avisos: Aviso[]
  // a lista da prova vem sem questoes
  questoes?: QuestaoCorrigida[]
  substituiu?: boolean
  // so vem na leitura: como estava a correcao que esta substituiu
  anterior?: { nota: number; editada: boolean; em: string } | null
  mensagens?: string[]
}

export interface MudancaCorrecao {
  conferida?: boolean
  respostas?: string[]
  conferidas?: number[]
  aluno_id?: number
}

export type ContagemAvisos = Record<TipoAviso, number>

export interface FaixaHistograma {
  de: number
  ate: number
  n: number
}

export interface QuestaoRelatorio {
  numero: number
  corretas: string
  peso: number
  anulada: boolean
  conteudo: string
  marcas: Record<string, number>
  acerto: number | null
}

export interface RelatorioProva {
  prova: { id: number; titulo: string; data: string | null; valor: number; n: number; k: number; publicada: boolean }
  resumo: {
    corrigidos: number
    valor: number
    media: number | null
    mediana: number | null
    maior: number | null
    menor: number | null
    desvio: number | null
    aprovados: number | null
    histograma: FaixaHistograma[]
    por_questao: QuestaoRelatorio[]
    por_conteudo: { conteudo: string; aproveitamento: number | null }[]
  }
  alunos: {
    id: number
    numero: number
    nome: string
    situacao: 'corrigido' | 'falta corrigir'
    correcao_id: number | null
    nota: number | null
    acertos: number | null
    editada: boolean
    avisos: ContagemAvisos | null
  }[]
  // nao esta no docs (so o exemplo vazio), formato tirado do relatorios.py
  sem_aluno: { correcao_id: number; cartao: number; nota: number; avisos: ContagemAvisos }[]
  avisos: ContagemAvisos & {
    lista: (Aviso & { aluno: AlunoCurto | null; correcao_id: number })[]
  }
}

export interface RelatorioTurma {
  turma: Ref
  provas: {
    id: number
    titulo: string
    data: string | null
    valor: number
    corrigidos: number
    media: number | null
    media_10: number | null
    aprovados: number | null
  }[]
  alunos: {
    id: number
    numero: number
    nome: string
    notas: Record<string, number | null>
    media_10: number | null
  }[]
  media_10: number | null
}

export interface ProvaPortalPendente {
  id: number
  titulo: string
  data: string | null
  valor: number
  corrigida: false
}

export interface ProvaPortal {
  id: number
  titulo: string
  data: string | null
  valor: number
  corrigida: true
  nota: number
  acertos: number
  total: number
  versao: string
  questoes: QuestaoCorrigida[]
  avisos: Aviso[]
  imagem: string
}

export interface Portal {
  aluno: { nome: string; numero: number }
  turma: string
  provas: (ProvaPortal | ProvaPortalPendente)[]
}

// ---------- importacao de alunos

export interface AlunoPrevia {
  linha: number
  numero: number
  nome: string
  matricula: string | null
}

export interface PreviaImportacao {
  alunos: AlunoPrevia[]
  problemas: { linha: number | null; mensagem: string }[]
  // nome repetido, nao impede de importar
  avisos?: { linha: number; mensagem: string }[]
}

// ---------- boletim

export interface ProvaBoletim {
  id: number
  titulo: string
  data: string | null
  valor: number
  publicada: boolean
  correcao_id: number | null
  nota: number | null
  nota_10: number | null
  acertos: number | null
  total: number | null
  media_turma: number | null
  media_turma_10: number | null
}

export interface Boletim {
  aluno: Aluno
  turma: Ref
  provas: ProvaBoletim[]
  media_10: number | null
  por_conteudo: { conteudo: string; pontos: number; possivel: number; aproveitamento: number | null }[]
}

// ---------- escolas

export interface EscolaCriada {
  id: number
  nome: string
  codigo: string
  papel: 'coordenador'
  eu: Usuario
}

export interface EscolaEntrada {
  id: number
  nome: string
  papel: 'professor' | 'coordenador'
  ja_era_membro: boolean
  eu: Usuario
}

export interface PainelEscola {
  escola: { id: number; nome: string; codigo: string }
  membros: { id: number; nome: string; email: string; papel: 'professor' | 'coordenador' }[]
  turmas: {
    id: number
    nome: string
    dono: Ref
    alunos: number
    provas: { id: number; titulo: string; data: string | null; corrigidos: number; media_10: number | null; aprovados: number | null }[]
    media_10: number | null
    aprovados: number | null
  }[]
  media_10: number | null
  aprovados: number | null
  abaixo_da_media: number
}

// ---------- diagnostico

export interface EtapaDiagnostico {
  nome: string
  titulo: string
  imagem: string
}

export interface Diagnostico {
  cartao: number | null
  n: number
  k: number
  respostas: string[]
  nitidez: number
  tremida: boolean
  tempos_ms: Record<string, number>
  tempo_total_ms: number
  limiar_marcada: number
  faixa_duvida: [number, number]
  densidades: number[][]
  densidades_codigo: number[]
  etapas: EtapaDiagnostico[]
  cantos?: [number, number][]
  tamanho?: [number, number]
  candidatas?: [number, number, number, number][]
}

// corpo do 422 quando a leitura falha no meio, so a mensagem quando nem chegou a ler
export interface FalhaDiagnostico {
  detail: string
  etapas?: EtapaDiagnostico[]
  candidatas?: [number, number, number, number][]
  tamanho?: [number, number]
  nitidez?: number
  tremida?: boolean
  tempos_ms?: Record<string, number>
}

export interface Config {
  cadastro_com_codigo: boolean
  questoes: { min: number; max_por_alternativas: Record<string, number> }
  alternativas: { min: number; max: number }
  aprovacao: number
  faixa_duvida: [number, number]
}
