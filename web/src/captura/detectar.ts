// acha as 4 marcas dos cantos num quadro pequeno da camera
// mesma ideia do corretor/ no servidor, so que reduzida: cinza, limiar adaptativo com
// imagem integral, componentes conexas, filtro de quadrados e escolha dos 4 cantos
// sem dom aqui, pra rodar no worker e no node (medicao)

export interface Ponto { x: number; y: number }

export interface Deteccao {
  // centros das marcas em 0..1, horario a partir do canto de cima a esquerda
  cantos: Ponto[] | null
  nitidez: number
  candidatos: number
}

// medidas do cartao em mm (corretor/cartao.py)
const MARCAS_LARG = 180          // entre os centros das marcas
const MARCAS_ALT = 267
const MARCA_LADO = 8
const BARRA_AREA = 30 * 5
const PROPORCAO = MARCAS_ALT / MARCAS_LARG

export const AJUSTES = {
  // limiar: tinta = cinza < media da janela - c
  janelaFrac: 1 / 8,
  c: 10,
  areaMin: 6,
  areaMaxFrac: 0.07,
  // caixa quase quadrada e macica
  razaoCaixa: 1.6,
  preenchimento: 0.5,
  maxCandidatos: 24,
  // geometria do quadrilatero
  folgaProporcao: 1.35,
  ladosOpostos: 0.65,
  // area da marca / area esperada pela escala do quadrilatero
  tamanhoMin: 0.5,
  tamanhoMax: 2.2,
  // papel em volta da marca: aneis de 9 e 11.5 mm do centro, quase sem tinta
  anelMax: 0.2,
  // barra de orientacao no meio de um lado curto: area / esperada
  barraMin: 0.4,
  barraMax: 2.4,
  // comprimento / lado (30/180 = 0.167) e quantas vezes mais comprida que larga (6 no papel)
  barraComp: [0.11, 0.24],
  barraAlongada: 3,
  // tinta permitida ao longo dos lados do quadrilatero
  ladoMax: 0.08,
}

interface Comp { rotulo: number; area: number; cx: number; cy: number }

// rotulos de todas as componentes, pra conferir a barra depois
interface Mapa {
  rot: Int32Array
  area: number[]
  cx: number[]
  cy: number[]
  // momentos centrais de 2a ordem, pra ver se e comprida e pra que lado
  mxx: number[]
  myy: number[]
  mxy: number[]
}

export function cinza(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    // bt.601 em inteiro
    g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8
  }
  return g
}

// variancia do laplaciano (4 vizinhos) dentro da caixa x0..x1, y0..y1
export function nitidez(g: Uint8Array, w: number, h: number, caixa = [0, 0, w - 1, h - 1]): number {
  let s = 0, s2 = 0, n = 0
  const x0 = Math.max(1, Math.floor(caixa[0])), x1 = Math.min(w - 2, Math.ceil(caixa[2]))
  const y0 = Math.max(1, Math.floor(caixa[1])), y1 = Math.min(h - 2, Math.ceil(caixa[3]))
  for (let y = y0; y <= y1; y++) {
    let p = y * w + x0
    for (let x = x0; x <= x1; x++, p++) {
      const l = g[p - 1] + g[p + 1] + g[p - w] + g[p + w] - 4 * g[p]
      s += l
      s2 += l * l
      n++
    }
  }
  if (!n) return 0
  const m = s / n
  return s2 / n - m * m
}

// 1 = tinta. a janela e cortada na borda e divide pela area real
export function binarizar(g: Uint8Array, w: number, h: number, k: number, c: number): Uint8Array {
  const W = w + 1
  const ii = new Float64Array(W * (h + 1))
  for (let y = 0; y < h; y++) {
    let linha = 0
    for (let x = 0; x < w; x++) {
      linha += g[y * w + x]
      ii[(y + 1) * W + x + 1] = ii[y * W + x + 1] + linha
    }
  }
  const r = k >> 1
  const b = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const soma = ii[y1 * W + x1] - ii[y0 * W + x1] - ii[y1 * W + x0] + ii[y0 * W + x0]
      const media = soma / ((y1 - y0) * (x1 - x0))
      b[y * w + x] = g[y * w + x] < media - c ? 1 : 0
    }
  }
  return b
}

// componentes 4-conexas com pilha (sem recursao). devolve o mapa e as que parecem marca
export function componentes(b: Uint8Array, w: number, h: number): { mapa: Mapa; cands: Comp[] } {
  const a = AJUSTES
  const lado = Math.max(w, h)
  const amax = (a.areaMaxFrac * lado) ** 2
  const rot = new Int32Array(w * h)
  const pilha = new Int32Array(w * h)
  const mapa: Mapa = { rot, area: [0], cx: [0], cy: [0], mxx: [0], myy: [0], mxy: [0] }
  const cands: Comp[] = []
  for (let p0 = 0; p0 < b.length; p0++) {
    if (!b[p0] || rot[p0]) continue
    const rotulo = mapa.area.length
    let topo = 0
    pilha[topo++] = p0
    rot[p0] = rotulo
    let area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
    let x0 = w, x1 = -1, y0 = h, y1 = -1
    while (topo) {
      const p = pilha[--topo]
      const y = (p / w) | 0
      const x = p - y * w
      area++
      sx += x
      sy += y
      sxx += x * x
      syy += y * y
      sxy += x * y
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (y > 0 && b[p - w] && !rot[p - w]) { rot[p - w] = rotulo; pilha[topo++] = p - w }
      if (y < h - 1 && b[p + w] && !rot[p + w]) { rot[p + w] = rotulo; pilha[topo++] = p + w }
      if (x > 0 && b[p - 1] && !rot[p - 1]) { rot[p - 1] = rotulo; pilha[topo++] = p - 1 }
      if (x < w - 1 && b[p + 1] && !rot[p + 1]) { rot[p + 1] = rotulo; pilha[topo++] = p + 1 }
    }
    mapa.area.push(area)
    const mx = sx / area, my = sy / area
    mapa.cx.push(mx)
    mapa.cy.push(my)
    mapa.mxx.push(sxx / area - mx * mx)
    mapa.myy.push(syy / area - my * my)
    mapa.mxy.push(sxy / area - mx * my)
    if (area < a.areaMin || area > amax) continue
    // encostada na borda do quadro nao serve, ta cortada
    if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1
    if (cw > a.razaoCaixa * ch || ch > a.razaoCaixa * cw) continue
    if (area / (cw * ch) < a.preenchimento) continue
    cands.push({ rotulo, area, cx: sx / area, cy: sy / area })
  }
  cands.sort((u, v) => v.area - u.area)
  return { mapa, cands: cands.slice(0, a.maxCandidatos) }
}

const dist = (p: Comp, q: Comp) => Math.hypot(p.cx - q.cx, p.cy - q.cy)

// poe em ordem horaria (na imagem y cresce pra baixo) comecando no de cima a esquerda
function ordenar(q: Comp[]): Comp[] {
  const mx = (q[0].cx + q[1].cx + q[2].cx + q[3].cx) / 4
  const my = (q[0].cy + q[1].cy + q[2].cy + q[3].cy) / 4
  const o = [...q].sort((u, v) => Math.atan2(u.cy - my, u.cx - mx) - Math.atan2(v.cy - my, v.cx - mx))
  let ini = 0
  for (let i = 1; i < 4; i++) if (o[i].cx + o[i].cy < o[ini].cx + o[ini].cy) ini = i
  return [...o.slice(ini), ...o.slice(0, ini)]
}

function convexo(q: Comp[]): boolean {
  let sinal = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]
    const z = (b.cx - a.cx) * (c.cy - b.cy) - (b.cy - a.cy) * (c.cx - b.cx)
    if (Math.abs(z) < 1e-9) return false
    const s = z > 0 ? 1 : -1
    if (sinal && s !== sinal) return false
    sinal = s
  }
  return true
}

function areaQuad(q: Comp[]): number {
  let s = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4]
    s += a.cx * b.cy - b.cx * a.cy
  }
  return Math.abs(s) / 2
}

// fracao de tinta em dois aneis em volta do centro (raios em px)
function tintaNoAnel(b: Uint8Array, w: number, h: number, c: Comp, raios: number[]): number {
  let tinta = 0, n = 0
  for (const r of raios) {
    for (let i = 0; i < 20; i++) {
      const t = (i / 20) * 2 * Math.PI
      const x = Math.round(c.cx + r * Math.cos(t))
      const y = Math.round(c.cy + r * Math.sin(t))
      n++
      // fora do quadro conta como tinta, nao da pra saber
      if (x < 0 || y < 0 || x >= w || y >= h) tinta++
      else tinta += b[y * w + x]
    }
  }
  return tinta / n
}

// no cartao a linha entre os centros de duas marcas vizinhas e papel limpo
// (a barra fica no meio de um lado curto, por isso da pra pular o meio).
// o lado de baixo tem o rodape escrito, esse nem entra
function tintaNoLado(b: Uint8Array, w: number, u: Comp, v: Comp, pularMeio: boolean): number {
  const passos = Math.max(8, Math.round(dist(u, v) / 2))
  let tinta = 0, n = 0
  for (let i = 0; i <= passos; i++) {
    const t = 0.12 + (0.76 * i) / passos
    if (pularMeio && t > 0.36 && t < 0.64) continue
    tinta += b[Math.round(u.cy + (v.cy - u.cy) * t) * w + Math.round(u.cx + (v.cx - u.cx) * t)]
    n++
  }
  return tinta / n
}

// a barra tem que ser uma componente so, no meio do lado, do tamanho certo
function temBarra(mapa: Mapa, w: number, h: number, u: Comp, v: Comp, escala: number): boolean {
  const a = AJUSTES
  const lado = dist(u, v)
  const vistos = new Set<number>()
  for (let t = 0.46; t <= 0.541; t += 0.02) {
    const x = Math.round(u.cx + (v.cx - u.cx) * t)
    const y = Math.round(u.cy + (v.cy - u.cy) * t)
    for (let d = -1; d <= 1; d++) {
      const yy = y + d
      if (x < 0 || yy < 0 || x >= w || yy >= h) continue
      const r = mapa.rot[yy * w + x]
      if (r) vistos.add(r)
    }
  }
  const mx = (u.cx + v.cx) / 2, my = (u.cy + v.cy) / 2
  const ux = (v.cx - u.cx) / lado, uy = (v.cy - u.cy) / lado
  const esperado = BARRA_AREA * escala * escala
  for (const r of vistos) {
    const ar = mapa.area[r] / esperado
    if (ar < a.barraMin || ar > a.barraMax) continue
    if (Math.hypot(mapa.cx[r] - mx, mapa.cy[r] - my) > 0.05 * lado) continue
    // variancia ao longo do lado e atravessado. retangulo de comprimento L: var = L^2/12
    const xx = mapa.mxx[r], yy = mapa.myy[r], xy = mapa.mxy[r]
    const ao = ux * ux * xx + 2 * ux * uy * xy + uy * uy * yy
    const at = uy * uy * xx - 2 * ux * uy * xy + ux * ux * yy
    const comp = Math.sqrt(12 * ao) / lado
    if (comp < a.barraComp[0] || comp > a.barraComp[1]) continue
    if (ao < a.barraAlongada * a.barraAlongada * at) continue
    return true
  }
  return false
}

// medidas da ultima avaliacao aceita, so pra calibrar (medir_detector.mjs)
export const medidas = { tamanho: [] as number[], anel: [] as number[], areas: 0 }

// devolve o quadrilatero ordenado se as 4 componentes parecem as marcas do cartao
function avaliar(q4: Comp[], b: Uint8Array, mapa: Mapa, w: number, h: number): Comp[] | null {
  const a = AJUSTES
  const q = ordenar(q4)
  if (!convexo(q)) return null
  const l = [dist(q[0], q[1]), dist(q[1], q[2]), dist(q[2], q[3]), dist(q[3], q[0])]
  if (Math.min(l[0], l[2]) < a.ladosOpostos * Math.max(l[0], l[2])) return null
  if (Math.min(l[1], l[3]) < a.ladosOpostos * Math.max(l[1], l[3])) return null
  const par0 = (l[0] + l[2]) / 2, par1 = (l[1] + l[3]) / 2
  // o lado de 180 mm e o par mais curto, o cartao pode estar em pe ou deitado
  const curtoE0 = par0 <= par1
  const prop = curtoE0 ? par1 / par0 : par0 / par1
  if (prop < PROPORCAO / a.folgaProporcao || prop > PROPORCAO * a.folgaProporcao) return null
  // escala local (px por mm) em cada canto, pelos dois lados que saem dele
  const escalas = q.map((_, i) => {
    const antes = l[(i + 3) % 4], depois = l[i]
    const curto = curtoE0 ? i % 2 === 0 : i % 2 === 1
    return curto ? (depois / MARCAS_LARG + antes / MARCAS_ALT) / 2 : (depois / MARCAS_ALT + antes / MARCAS_LARG) / 2
  })
  const tam: number[] = []
  const anel: number[] = []
  for (let i = 0; i < 4; i++) {
    const r = q[i].area / (MARCA_LADO * escalas[i]) ** 2
    if (r < a.tamanhoMin || r > a.tamanhoMax) return null
    const t = tintaNoAnel(b, w, h, q[i], [9 * escalas[i], 11.5 * escalas[i]])
    if (t > a.anelMax) return null
    tam.push(r)
    anel.push(t)
  }
  const areas = q.map((c) => c.area)
  if (Math.max(...areas) > 4 * Math.min(...areas)) return null
  // barra num dos lados curtos (o de cima do cartao, que pode estar em qualquer giro)
  const curtos = curtoE0 ? [[0, 1], [2, 3]] : [[1, 2], [3, 0]]
  const lados = curtos.filter(([i, j]) => temBarra(mapa, w, h, q[i], q[j], (escalas[i] + escalas[j]) / 2))
  if (lados.length !== 1) return null
  // lados longos e o da barra (fora do meio) tem que estar limpos
  const [bi] = lados[0]
  for (const i of [bi, (bi + 1) % 4, (bi + 3) % 4]) {
    if (tintaNoLado(b, w, q[i], q[(i + 1) % 4], i === bi) > a.ladoMax) return null
  }
  medidas.tamanho = tam
  medidas.anel = anel
  medidas.areas = Math.max(...areas) / Math.min(...areas)
  return q
}

function escolher(cands: Comp[], b: Uint8Array, mapa: Mapa, w: number, h: number): Comp[] | null {
  const n = cands.length
  let melhor: Comp[] | null = null
  let melhorArea = 0
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++)
        for (let m = k + 1; m < n; m++) {
          const q = avaliar([cands[i], cands[j], cands[k], cands[m]], b, mapa, w, h)
          if (!q) continue
          // entre as que servem fica com a maior, as marcas sao as de fora
          const ar = areaQuad(q)
          if (ar > melhorArea) { melhorArea = ar; melhor = q }
        }
  return melhor
}

export function detectar(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Deteccao {
  const g = cinza(rgba, w, h)
  let k = Math.round(Math.max(w, h) * AJUSTES.janelaFrac)
  if (k % 2 === 0) k++
  const b = binarizar(g, w, h, k, AJUSTES.c)
  const { mapa, cands } = componentes(b, w, h)
  const q = cands.length >= 4 ? escolher(cands, b, mapa, w, h) : null
  // achou: nitidez so no cartao, que o fundo nao interessa
  const xs = q ? q.map((c) => c.cx) : [0, w - 1]
  const ys = q ? q.map((c) => c.cy) : [0, h - 1]
  const nit = nitidez(g, w, h, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)])
  return {
    cantos: q ? q.map((c) => ({ x: (c.cx + 0.5) / w, y: (c.cy + 0.5) / h })) : null,
    nitidez: nit,
    candidatos: cands.length,
  }
}
