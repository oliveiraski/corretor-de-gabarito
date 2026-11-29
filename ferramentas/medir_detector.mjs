// roda o detector da camera nos quadros gerados por medir_detector.py e compara com o servidor
// uso: node ferramentas/medir_detector.mjs <pasta>   (node 24, le o .ts direto)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { detectar, medidas } from '../web/src/captura/detectar.ts'

const pasta = process.argv[2]
if (!pasta) throw new Error('uso: node ferramentas/medir_detector.mjs <pasta>')
const casos = JSON.parse(readFileSync(join(pasta, 'casos.json'), 'utf8'))

let pos = 0, achou = 0, semRef = 0, semRefAchou = 0, falsos = 0, neg = 0
const erros = []
const tempos = []
for (const c of casos) {
  const px = new Uint8Array(readFileSync(join(pasta, `${c.nome}.rgba`)))
  const t0 = performance.now()
  const d = detectar(px, c.w, c.h)
  tempos.push(performance.now() - t0)
  const diag = Math.hypot(c.w, c.h)
  let linha = `${c.nome.padEnd(22)} cand=${String(d.candidatos).padStart(2)} nit=${d.nitidez.toFixed(0).padStart(5)}`
  if (c.positivo) {
    if (!c.ref) { semRef++; if (d.cantos) semRefAchou++; console.log(linha, d.cantos ? 'achou' : 'nao achou', '| servidor nao leu:', c.erro_servidor); continue }
    pos++
    if (!d.cantos) { console.log(linha, 'NAO ACHOU', JSON.stringify({ giro: c.giro, tam: c.tam, fator: c.fator, borrao: c.borrao })); continue }
    achou++
    // casa cada canto achado com o de referencia mais perto (o servidor ordena pelo giro do cartao)
    let pior = 0
    for (const p of d.cantos) {
      let m = Infinity
      for (const [x, y] of c.ref) m = Math.min(m, Math.hypot((p.x - x) * c.w, (p.y - y) * c.h))
      pior = Math.max(pior, m / diag)
      erros.push(m / diag)
    }
    console.log(linha, `ok  pior=${(pior * 100).toFixed(2)}%  tam=${medidas.tamanho.map((v) => v.toFixed(2))} anel=${medidas.anel.map((v) => v.toFixed(2))} areas=${medidas.areas.toFixed(2)}`)
  } else {
    neg++
    if (d.cantos) { falsos++; console.log(linha, 'FALSO POSITIVO', JSON.stringify(d.cantos)) }
    else console.log(linha, 'ok (nada)')
  }
}
const media = erros.reduce((a, b) => a + b, 0) / (erros.length || 1)
const maximo = Math.max(0, ...erros)
tempos.sort((a, b) => a - b)
console.log('---')
console.log(`positivos com referencia: ${pos} (servidor nao leu ${semRef}; nesses o detector achou ${semRefAchou})`)
console.log(`achou as 4 marcas: ${achou}/${pos} = ${((100 * achou) / (pos || 1)).toFixed(1)}%`)
console.log(`erro dos cantos (% da diagonal): medio ${(media * 100).toFixed(3)}  maximo ${(maximo * 100).toFixed(3)}`)
console.log(`falsos positivos: ${falsos}/${neg}`)
console.log(`tempo por quadro (ms): mediana ${tempos[tempos.length >> 1].toFixed(1)}  maximo ${tempos[tempos.length - 1].toFixed(1)}`)
