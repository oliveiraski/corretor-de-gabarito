import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const raiz = resolve(import.meta.dirname, '..', '..')
const telas = process.env.E2E_TELAS ?? join(process.env.E2E_PASTA as string, 'telas')
mkdirSync(telas, { recursive: true })
const python = join(raiz, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')

async function foto(page: Page, nome: string, inteira = true) {
  await page.waitForLoadState('networkidle')
  // na foto da pagina inteira o cabecalho fixo aparece no meio, e o aviso flutuante tampa o resto
  const estilo = await page.addStyleTag({ content: 'header,.sticky{position:static!important}[data-sonner-toaster]{display:none!important}' })
  await page.screenshot({ path: join(telas, `${nome}.png`), fullPage: inteira, animations: 'disabled' })
  await estilo.evaluate((e) => e.remove())
  // nada pode passar da largura da tela
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura, `rolagem lateral em ${nome}`).toBeLessThanOrEqual(page.viewportSize()!.width)
}

interface Gabarito { letra: string; questoes: { posicao: number; questao: number; alternativas: string }[] }

test('fluxo completo do professor e do aluno', async ({ page, browser }) => {
  const gabarito = 'ABCDEABCDE'

  // conta
  await page.goto('/criar-conta')
  await foto(page, '01-criar-conta')
  await page.getByLabel('Seu nome').fill('Ana Professora')
  await page.getByLabel('E-mail').fill(`ana${Date.now()}@escola.br`)
  await page.getByLabel('Senha').fill('senha-boa-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('button', { name: 'Criar turma' }).first()).toBeVisible()
  await foto(page, '02-turmas-vazio')

  // turma
  await page.getByRole('button', { name: 'Criar turma' }).first().click()
  await page.getByLabel('Nome da turma').fill('9º ano B (tarde)')
  await page.getByRole('dialog').getByRole('button', { name: 'Criar turma' }).click()
  await expect(page).toHaveURL(/\/turmas\/\d+/)
  await expect(page.getByRole('heading', { name: /9º ano B/ })).toBeVisible()
  await foto(page, '03a-turma-vazia')

  // alunos
  for (const nome of ['Bruno Almeida', 'Carla Souza', 'Diego Martins']) {
    await page.getByLabel('Nome', { exact: true }).fill(nome)
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
    await expect(page.getByTestId('lista-alunos')).toContainText(nome)
  }
  await foto(page, '03-turma-alunos')

  // prova 10 x 5, duas versoes embaralhadas
  await page.getByRole('tab', { name: /Provas/ }).click()
  await page.getByRole('link', { name: 'Criar prova' }).click()
  await page.getByLabel('Título').fill('Prova 1 de Ciências')
  await page.getByTestId('versoes').selectOption('2')
  await page.getByLabel('Embaralhar as alternativas').check()
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: `Questão ${i + 1}, letra ${gabarito[i]}`, exact: true }).click()
  }
  await foto(page, '04-nova-prova')
  await page.getByRole('button', { name: 'Criar prova' }).click()
  await expect(page).toHaveURL(/\/provas\/\d+\?aba=cartoes/)
  await expect(page.getByTestId('lista-cartoes')).toContainText('Carla Souza')
  await foto(page, '05-cartoes')
  const provaId = Number(/provas\/(\d+)/.exec(page.url())![1])

  // gabarito da versao do cartao da carla
  const prova = await (await page.request.get(`/api/provas/${provaId}`)).json()
  const cartoes = await (await page.request.get(`/api/provas/${provaId}/cartoes`)).json()
  const cartao = cartoes.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Carla Souza')
  const versao = (prova.gabaritos as Gabarito[]).find((g) => g.letra === cartao.versao)!
  const letras: string = prova.letras
  const impressa = (alts: string, orig: string) => letras[alts.indexOf(orig)]
  const marcas: string[] = Array(10).fill('')
  for (const q of versao.questoes) {
    const certa = gabarito[q.questao - 1]
    if (q.questao === 3) marcas[q.posicao - 1] = impressa(q.alternativas, certa) + impressa(q.alternativas, 'A')
    else if (q.questao === 7) marcas[q.posicao - 1] = ''
    else marcas[q.posicao - 1] = impressa(q.alternativas, certa)
  }
  const arquivo = join(process.env.E2E_PASTA as string, 'carla.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(cartao.numero), '10', '5', marcas.join(','), arquivo])

  // corrigir
  await page.goto(`/provas/${provaId}/corrigir`)
  await foto(page, '06-corrigir')
  await page.getByTestId('foto-galeria').setInputFiles(arquivo)
  const resultado = page.getByTestId('resultado')
  await expect(resultado).toBeVisible({ timeout: 60_000 })
  await expect(resultado.getByTestId('aluno')).toContainText('Carla Souza')
  await expect(resultado.getByTestId('nota')).toContainText(/^8\s*\/\s*10/)
  const avisos = resultado.getByTestId('avisos')
  await expect(avisos).toContainText('Marcação dupla')
  await expect(avisos).toContainText('Em branco')
  await expect(avisos).toContainText('Marcação dupla vale zero')
  await resultado.locator('img').evaluate((i: HTMLImageElement) => i.decode())
  await foto(page, '07-resultado')

  // ajustar a dupla
  await resultado.getByRole('link', { name: /Conferir e ajustar/ }).click()
  await expect(page).toHaveURL(/\/correcoes\/\d+/)
  await expect(page.getByTestId('grade')).toBeVisible()
  await foto(page, '08-correcao')
  const srcAntes = await page.getByTestId('cartao-anotado').getAttribute('src')
  await page.locator('[data-teste="grade"] [data-questao="3"] button').click()
  const dialogo = page.getByRole('dialog')
  const botoes = dialogo.getByTestId('letras-edicao')
  await botoes.getByRole('button', { name: /^A/ }).click()
  await expect(botoes.getByRole('button', { name: /^C/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(botoes.getByRole('button', { name: /^A/ })).toHaveAttribute('aria-pressed', 'false')
  await foto(page, '09-editar-questao', false)
  await dialogo.getByTestId('salvar-questao').click()
  await expect(dialogo).toBeHidden()
  await expect(page.getByTestId('nota').first()).toContainText(/^9\s*\/\s*10/)
  await expect(page.locator('[data-questao="3"]')).toHaveAttribute('data-estado', 'certa')
  // a imagem anotada tem que ser redesenhada com a correcao nova
  await expect(page.getByTestId('cartao-anotado')).not.toHaveAttribute('src', srcAntes!)
  await page.getByTestId('cartao-anotado').evaluate((i: HTMLImageElement) => i.decode())
  await foto(page, '10-correcao-ajustada')

  // painel
  await page.goto(`/provas/${provaId}?aba=painel`)
  await expect(page.getByTestId('painel')).toBeVisible()
  await expect(page.getByTestId('media')).toContainText('9')
  await expect(page.getByTestId('avisos-prova')).toBeVisible()
  await expect(page.getByTestId('total-branco')).toContainText('1')
  await page.waitForTimeout(800)
  await foto(page, '11-painel')
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.waitForTimeout(800)
  await foto(page, '12-painel-projetor')
  await page.setViewportSize({ width: 390, height: 844 })

  // publicar
  await page.getByTestId('publicar').click()
  await expect(page.getByTestId('publicar')).toContainText('Despublicar')
  await expect(page.getByText('publicada no portal')).toBeVisible()

  // outras abas, so pra ver a tela
  await page.goto(`/provas/${provaId}?aba=correcoes`)
  await expect(page.getByTestId('lista-correcoes')).toContainText('Carla Souza')
  await foto(page, '13-correcoes')
  await page.goto(`/provas/${provaId}?aba=gabarito`)
  await expect(page.getByTestId('gabarito')).toBeVisible()
  await foto(page, '14-gabarito')
  await page.goto(`/turmas/${prova.turma.id}?aba=relatorio`)
  await page.waitForTimeout(500)
  await foto(page, '15-relatorio-turma')

  // portal sem sessao
  const resp = await (await page.request.get(`/api/turmas/${prova.turma.id}`)).json()
  const codigo = resp.alunos.find((a: { nome: string }) => a.nome === 'Carla Souza').codigo
  const anonimo = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' })
  const aluno = await anonimo.newPage()
  await aluno.goto(`/a/${codigo}`)
  await expect(aluno.getByTestId('portal-nome')).toContainText('Carla Souza')
  await expect(aluno.getByTestId('portal-prova').first().getByTestId('nota')).toContainText(/^9\s*\/\s*10/)
  await foto(aluno, '16-portal')
  await aluno.goto('/a/CODIGOERRADO')
  await expect(aluno.getByTestId('portal-erro')).toBeVisible()
  await foto(aluno, '17-portal-erro')
  await anonimo.close()

  // sem sessao, tela interna manda pro login
  const outro = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p2 = await outro.newPage()
  await p2.goto(`/provas/${provaId}`)
  await expect(p2).toHaveURL(/\/entrar/)
  await foto(p2, '18-entrar')
  await outro.close()
})
