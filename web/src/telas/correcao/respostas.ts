import type { Correcao, Prova } from '@/api/tipos'

// o patch quer as respostas na ordem do cartao e com a letra impressa
// alternativas[j] e a letra original que saiu na posicao j

function linhaDe(c: Correcao, prova: Prova, numero: number) {
  const g = prova.gabaritos.find((v) => v.letra === c.versao) ?? prova.gabaritos[0]
  return g?.questoes.find((l) => l.questao === numero)
}

export function impressaDe(c: Correcao, prova: Prova, numero: number, original: string) {
  const linha = linhaDe(c, prova, numero)
  if (!linha) return original
  const j = linha.alternativas.indexOf(original)
  return j < 0 ? original : prova.letras[j]
}

export function respostasCom(c: Correcao, prova: Prova, numero: number, marcada: string) {
  const r: string[] = Array.from({ length: prova.n }, () => '')
  for (const q of c.questoes ?? []) r[q.posicao - 1] = q.marcada_impressa
  const q = c.questoes?.find((x) => x.numero === numero)
  if (q) {
    r[q.posicao - 1] = marcada.split('').map((l) => impressaDe(c, prova, numero, l)).sort().join('')
  }
  return r
}
