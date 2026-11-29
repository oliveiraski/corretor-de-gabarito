import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { pasta, python, raiz } from './apoio-camera'
import { abrirPainel, cartao } from './apoio-fila'

// tema claro, escuro e sistema. as capturas ficam em <E2E_PASTA>/tema
const telas = process.env.E2E_TELAS_TEMA ?? join(pasta, 'tema')
mkdirSync(telas, { recursive: true })
const GABARITO = 'ABCDEABCDE'

// cor computada vira rgb pelo canvas, o chrome devolve oklch do jeito que ta no css
async function corRgb(page: Page, alvo: 'fundo' | 'texto') {
  return page.evaluate((alvo) => {
    const est = getComputedStyle(document.body)
    const c = document.createElement('canvas').getContext('2d')!
    c.fillStyle = alvo === 'fundo' ? est.backgroundColor : est.color
    c.fillRect(0, 0, 1, 1)
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data
    return { r, g, b, luz: (r + g + b) / 3 }
  }, alvo)
}

async function postar(page: Page, url: string, dados: unknown) {
  const r = await page.request.post(url, { data: dados })
  expect(r.ok(), `${url}: ${await r.text()}`).toBeTruthy()
  return r.json()
}

function marcasCom(acertos: number) {
  return [...GABARITO].map((c, i) => (i < acertos ? c : c === 'A' ? 'B' : 'A')).join(',')
}

async function corrigir(page: Page, provaId: number, aluno: string, acertos: number) {
  const cartoes = await (await page.request.get(`/api/provas/${provaId}/cartoes`)).json()
  const c = cartoes.find((x: { aluno: { nome: string } | null }) => x.aluno?.nome === aluno)
  const jpg = join(pasta, `tema-${provaId}-${c.numero}.jpg`)
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(c.numero), '10', '5', marcasCom(acertos), jpg])
  const r = await page.request.post('/api/ler', { multipart: { foto: { name: 'f.jpg', mimeType: 'image/jpeg', buffer: readFileSync(jpg) } } })
  expect(r.ok(), await r.text()).toBeTruthy()
  return c.numero as number
}

async function novaConta(page: Page) {
  const email = `tema${Date.now()}@escola.br`
  await postar(page, '/api/conta', { nome: 'Ana Professora', email, senha: 'senha-boa-123' })
  return email
}

// cada tela sai nos dois temas, no celular e em 1280. o tema fica no sistema e o aparelho troca
// as vezes a rede nao sossega nunca e o teste morria aqui. espera um pouco e segue, cada tela ja esperou o que precisa
async function redeQuieta(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
}

async function capturar(page: Page, nome: string, inteira = true) {
  await redeQuieta(page)
  const estilo = await page.addStyleTag({ content: 'header,.sticky{position:static!important}[data-sonner-toaster]{display:none!important}' })
  for (const largura of [390, 1280]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 800 })
    for (const esquema of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: esquema })
      if (esquema === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
      else await expect(page.locator('html')).not.toHaveClass(/dark/)
      await page.screenshot({ path: join(telas, `${nome}-${esquema === 'dark' ? 'escuro' : 'claro'}-${largura}.png`), fullPage: inteira, animations: 'disabled' })
      const rolagem = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(rolagem, `rolagem lateral em ${nome} ${largura}`).toBeLessThanOrEqual(largura)
    }
  }
  await estilo.evaluate((e) => e.remove())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
}

test.describe('tema', () => {
  test.use({ colorScheme: 'dark' })

  test('sem nada guardado segue o aparelho escuro', async ({ page }) => {
    await page.goto('/entrar')
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
    await expect(page.locator('html')).toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem('tema'))).toBeNull()
    const fundo = await corRgb(page, 'fundo')
    expect(fundo.luz).toBeLessThan(60)
    expect(fundo.b).toBeGreaterThanOrEqual(fundo.r)
    expect(await page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#181c22')
  })

  test('claro pelo menu da conta vale na hora, depois de recarregar e com o aparelho escuro', async ({ page }) => {
    await novaConta(page)
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(/dark/)

    await page.getByRole('button', { name: 'Conta' }).click()
    await page.getByRole('menuitemradio', { name: 'Claro' }).click()
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    expect((await corRgb(page, 'fundo')).luz).toBeGreaterThan(240)

    await page.reload()
    await expect(page.getByRole('button', { name: 'Conta' })).toBeVisible()
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem('tema'))).toBe('claro')

    // volta pro sistema: segue o aparelho de novo, e acompanha quando ele muda
    await page.getByRole('button', { name: 'Conta' }).click()
    await expect(page.getByRole('menuitemradio', { name: 'Claro' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('menuitemradio', { name: 'Sistema' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem('tema'))).toBeNull()
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveClass(/dark/)
  })

  test('impressao sai clara mesmo no escuro', async ({ page }) => {
    await page.goto('/entrar')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await page.emulateMedia({ media: 'print' })
    const fundo = await corRgb(page, 'fundo')
    const texto = await corRgb(page, 'texto')
    expect(fundo).toMatchObject({ r: 255, g: 255, b: 255 })
    expect(texto.luz).toBeLessThan(60)
    await page.emulateMedia({ media: null })
  })

  test('capturas das telas no claro e no escuro', async ({ page, context }) => {
    // entrar antes de ter conta
    await page.goto('/entrar')
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
    await capturar(page, '01-entrar')

    await novaConta(page)
    const escola = await postar(page, '/api/escolas', { nome: 'Escola Estadual Centro' })
    const turma = await postar(page, '/api/turmas', { nome: '9º ano B (tarde)', escola_id: escola.id })
    await postar(page, `/api/turmas/${turma.id}/alunos`, { texto: 'Bruno Almeida\nCarla Souza\nDiego Martins\nElisa Rocha' })
    const outra = await postar(page, '/api/turmas', { nome: '8º ano A (manhã)', escola_id: escola.id })
    await postar(page, `/api/turmas/${outra.id}/alunos`, { texto: 'Davi Nunes\nEva Dias' })
    const questoes = [...GABARITO].map((c) => ({ corretas: c }))
    const p1 = await postar(page, `/api/turmas/${turma.id}/provas`, { titulo: 'Prova 1 de Ciências', k: 5, questoes })
    const p2 = await postar(page, `/api/turmas/${turma.id}/provas`, { titulo: 'Prova 2 de Ciências', k: 5, questoes })
    const p3 = await postar(page, `/api/turmas/${outra.id}/provas`, { titulo: 'Prova 1 de Matemática', k: 5, questoes })
    await corrigir(page, p1.id, 'Bruno Almeida', 4)
    await corrigir(page, p1.id, 'Diego Martins', 6)
    await corrigir(page, p1.id, 'Elisa Rocha', 9)
    await corrigir(page, p2.id, 'Bruno Almeida', 6)
    await corrigir(page, p2.id, 'Carla Souza', 9)
    await corrigir(page, p2.id, 'Diego Martins', 7)
    await corrigir(page, p3.id, 'Davi Nunes', 6)
    await corrigir(page, p3.id, 'Eva Dias', 8)
    await postar(page, `/api/provas/${p1.id}/publicar`, { publicada: true })
    await postar(page, `/api/provas/${p2.id}/publicar`, { publicada: true })

    await page.goto('/')
    await expect(page.getByRole('link', { name: /9º ano B/ }).first()).toBeVisible()
    await capturar(page, '02-turmas')

    await page.goto(`/turmas/${turma.id}`)
    await expect(page.getByTestId('lista-alunos')).toContainText('Elisa Rocha')
    await capturar(page, '03-turma-alunos')

    // corrigir pela galeria, a carla na prova 1
    const cartoes = await (await page.request.get(`/api/provas/${p1.id}/cartoes`)).json()
    const carla = cartoes.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Carla Souza')
    await page.goto(`/provas/${p1.id}/corrigir`)
    await page.getByTestId('modo-arquivo').click()
    await page.getByTestId('foto-galeria').setInputFiles(cartao(carla.numero, GABARITO, 'tema-carla'))
    const resultado = page.getByTestId('resultado')
    await expect(resultado.getByTestId('nota')).toContainText(/^10\s*\/\s*10/, { timeout: 60_000 })
    await resultado.locator('img').first().evaluate((im: HTMLImageElement) => im.decode())
    await capturar(page, '04-corrigir-resultado')

    await page.goto(`/provas/${p1.id}?aba=painel`)
    await expect(page.getByTestId('painel')).toBeVisible()
    await capturar(page, '05-painel-prova')

    await page.goto(`/turmas/${turma.id}?aba=relatorio`)
    await expect(page.getByTestId('grafico-turma').locator('svg').first()).toBeVisible()
    await capturar(page, '06-relatorio-turma')

    await page.goto(`/turmas/${turma.id}`)
    await page.getByTestId('lista-alunos').getByRole('link', { name: 'Carla Souza' }).click()
    await expect(page.getByTestId('grafico-evolucao').locator('svg').first()).toBeVisible()
    await capturar(page, '07-boletim')

    await page.goto(`/escolas/${escola.id}`)
    await expect(page.getByTestId('grafico-escola').locator('svg').first()).toBeVisible()
    await capturar(page, '08-painel-escola')

    const dados = await (await page.request.get(`/api/turmas/${turma.id}`)).json()
    const codigo = dados.alunos.find((a: { nome: string }) => a.nome === 'Carla Souza').codigo
    await page.goto(`/a/${codigo}`)
    await expect(page.getByTestId('portal-nome')).toContainText('Carla Souza')
    await capturar(page, '09-portal')

    await page.goto('/diagnostico')
    await page.getByTestId('foto-diagnostico').setInputFiles(cartao(carla.numero, GABARITO, 'tema-diag'))
    await expect(page.getByTestId('diagnostico')).toBeVisible({ timeout: 60_000 })
    const imagens = page.getByTestId('etapa').locator('img')
    await expect(imagens).toHaveCount(6)
    for (let i = 0; i < 6; i++) await imagens.nth(i).evaluate((im: HTMLImageElement) => im.decode())
    await capturar(page, '10-diagnostico')

    // fila: sem rede a foto fica guardada e o indicador aparece no cabecalho
    await page.goto(`/provas/${p2.id}/corrigir`)
    await page.getByTestId('modo-arquivo').click()
    await redeQuieta(page)
    await context.setOffline(true)
    const cartoes2 = await (await page.request.get(`/api/provas/${p2.id}/cartoes`)).json()
    const elisa = cartoes2.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Elisa Rocha')
    await page.getByTestId('foto-galeria').setInputFiles(cartao(elisa.numero, GABARITO, 'tema-fila'))
    await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'pendente')
    const painel = await abrirPainel(page)
    await expect(painel.getByTestId('linha-fila')).toHaveCount(1)
    // espera o painel terminar de deslizar
    await painel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
    await capturar(page, '11-fila-aberta', false)
    await page.keyboard.press('Escape')
    await context.setOffline(false)
  })
})
