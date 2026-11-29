// grade dos quadros de numero (maior, menor, mediana...). as colunas dependem de quantos sao,
// pra nao sobrar um quadro sozinho na ultima linha
export function gradeQuadros(n: number) {
  if (n === 5) return 'grid grid-cols-2 gap-3 sm:grid-cols-6 lg:grid-cols-5'
  if (n === 4) return 'grid grid-cols-2 gap-3 sm:grid-cols-4'
  if (n === 3) return 'grid grid-cols-2 gap-3 sm:grid-cols-3'
  return 'grid grid-cols-2 gap-3'
}

export function celulaQuadro(i: number, n: number) {
  const ultimoSozinho = n % 2 === 1 && i === n - 1
  if (n === 5) return i < 3 ? 'sm:col-span-2 lg:col-span-1' : `${ultimoSozinho ? 'col-span-2 ' : ''}sm:col-span-3 lg:col-span-1`
  if (n === 3) return ultimoSozinho ? 'col-span-2 sm:col-span-1' : ''
  return ultimoSozinho ? 'col-span-2' : ''
}
