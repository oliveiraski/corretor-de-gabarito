import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const raiz = resolve(import.meta.dirname, '..', '..')
const telas = process.env.E2E_TELAS ?? join(process.env.E2E_PASTA as string, 'telas')
mkdirSync(telas, { recursive: true })
const python = join(raiz, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')

async function foto(page: Page, nome: string, inteira = true) {
  await page.waitForLoadState('networkidle')
  const estilo = await page.addStyleTag({ content: 'header,.sticky{position:static!important}[data-sonner-toaster]{display:none!important}' })
  await page.screenshot({ path: join(telas, `${nome}.png`), fullPage: inteira, animations: 'disabled' })
  await estilo.evaluate((e) => e.remove())
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura, `rolagem lateral em ${nome}`).toBeLessThanOrEqual(page.viewportSize()!.width)
}

// folha de impressao: o app some, o titulo de impressao aparece, e fica a captura
async function impressao(page: Page, nome: string, titulo: string | RegExp) {
  const cab = page.getByTestId('cabecalho-impressao')
  await expect(cab).toBeHidden()
  await page.setViewportSize({ width: 794, height: 1123 })
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('header')).toBeHidden()
  await expect(page.getByRole('tab').first()).toBeHidden()
  await expect(page.getByTestId('imprimir')).toBeHidden()
  await expect(cab).toBeVisible()
  await expect(cab).toContainText(titulo)
  await expect(cab).toContainText(/\d{2}\/\d{2}\/\d{4}/)
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(telas, `${nome}.png`), fullPage: true, animations: 'disabled' })
  await page.emulateMedia({ media: null })
  await page.setViewportSize({ width: 390, height: 844 })
}

// pdf de verdade do chrome, na largura do celular do teste, a folha e a4
async function pdf(page: Page, nome: string) {
  const arquivo = join(telas, `${nome}.pdf`)
  await page.waitForTimeout(500)
  await page.pdf({ format: 'A4', printBackground: false, path: arquivo })
  expect(statSync(arquivo).size, `pdf ${nome} pequeno demais`).toBeGreaterThan(10_000)
}

// n acertos no comeco, o resto errado (troca a letra)
function marcasCom(gabarito: string, acertos: number) {
  return gabarito.split('').map((c, i) => (i < acertos ? c : c === 'A' ? 'B' : 'A')).join(',')
}

// gera a foto do cartao do aluno e manda ler, como o app faria
async function corrigirAluno(page: Page, provaId: number, aluno: string, marcas: string, arquivo: string) {
  const cartoes = await (await page.request.get(`/api/provas/${provaId}/cartoes`)).json()
  const c = cartoes.find((x: { aluno: { nome: string } | null }) => x.aluno?.nome === aluno)
  expect(c, `cartao de ${aluno}`).toBeTruthy()
  const jpg = join(process.env.E2E_PASTA as string, arquivo)
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(c.numero), String(marcas.split(',').length), '5', marcas, jpg])
  const r = await page.request.post('/api/ler', { multipart: { foto: { name: arquivo, mimeType: 'image/jpeg', buffer: readFileSync(jpg) } } })
  expect(r.ok(), await r.text()).toBeTruthy()
}

async function criarConta(page: Page, nome: string, email: string) {
  await page.goto('/criar-conta')
  await page.getByLabel('Seu nome').fill(nome)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha-boa-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('button', { name: 'Criar turma' }).first()).toBeVisible()
}

test('telas novas: importar, boletim, planilha, escolas, compartilhar e diagnostico', async ({ page, browser }) => {
  test.setTimeout(240_000)
  const gabarito = 'ABCDEABCDE'
  const sufixo = Date.now()
  const emailAna = `ana${sufixo}@escola.br`
  const emailRui = `rui${sufixo}@escola.br`

  await criarConta(page, 'Ana Professora', emailAna)

  // turma
  await page.getByRole('button', { name: 'Criar turma' }).first().click()
  await page.getByLabel('Nome da turma').fill('8º ano C')
  await page.getByRole('dialog').getByRole('button', { name: 'Criar turma' }).click()
  await expect(page).toHaveURL(/\/turmas\/\d+/)
  const turmaId = Number(/turmas\/(\d+)/.exec(page.url())![1])

  // importar: 5 alunos mais uma linha com numero repetido
  await page.getByTestId('importar-lista').click()
  await page.getByTestId('texto-importar').fill(
    ['1 Ana Lima', '2 Bruno Costa', '3 Carla Souza', '4 Diego Martins', '5 Elisa Rocha', '5 Elisa Rocha'].join('\n'),
  )
  await foto(page, '20-importar-entrada', false)
  await page.getByTestId('ver-previa').click()
  await expect(page.getByTestId('previa')).toBeVisible()
  await expect(page.getByTestId('previa-novos')).toHaveText('5')
  await expect(page.getByTestId('previa-ignoradas')).toHaveText('1')
  await expect(page.getByTestId('previa-problemas')).toContainText('Linha 6')
  await expect(page.getByTestId('previa-problemas')).toContainText('aparece duas vezes')
  // a previa nao grava nada
  const antes = await (await page.request.get(`/api/turmas/${turmaId}`)).json()
  expect(antes.alunos).toHaveLength(0)
  await foto(page, '21-importar-previa', false)
  await page.getByTestId('confirmar-importar').click()
  await expect(page.getByTestId('lista-alunos')).toContainText('Elisa Rocha')
  await expect(page.getByTestId('lista-alunos').locator('li')).toHaveCount(5)
  await foto(page, '22-alunos-importados')

  // importar de novo: nome que ja esta na turma vira aviso, mas deixa importar
  await page.getByTestId('importar-lista').click()
  await page.getByTestId('texto-importar').fill('Ana Lima')
  await page.getByTestId('ver-previa').click()
  await expect(page.getByTestId('previa-avisos')).toContainText('Já existe na turma')
  await expect(page.getByTestId('confirmar-importar')).toBeEnabled()
  await foto(page, '22b-importar-aviso', false)
  await page.keyboard.press('Escape')

  // prova 10 x 5
  await page.getByRole('tab', { name: /Provas/ }).click()
  await page.getByRole('link', { name: 'Criar prova' }).click()
  await page.getByLabel('Título').fill('Prova de Geografia')
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: `Questão ${i + 1}, letra ${gabarito[i]}`, exact: true }).click()
  }
  await page.getByRole('button', { name: 'Criar prova' }).click()
  await expect(page).toHaveURL(/\/provas\/\d+\?aba=cartoes/)
  await expect(page.getByTestId('lista-cartoes')).toContainText('Carla Souza')
  const provaId = Number(/provas\/(\d+)/.exec(page.url())![1])

  // foto simulada da carla, tudo certo
  const cartoes = await (await page.request.get(`/api/provas/${provaId}/cartoes`)).json()
  const cartao = cartoes.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Carla Souza')
  const arquivo = join(process.env.E2E_PASTA as string, 'carla-telas.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(cartao.numero), '10', '5', gabarito.split('').join(','), arquivo])

  await page.goto(`/provas/${provaId}/corrigir`)
  await page.getByTestId('foto-galeria').setInputFiles(arquivo)
  const resultado = page.getByTestId('resultado')
  await expect(resultado).toBeVisible({ timeout: 60_000 })
  await expect(resultado.getByTestId('nota')).toContainText(/^10\s*\/\s*10/)
  await expect(resultado.getByTestId('ja-corrigido')).toHaveCount(0)

  // o mesmo cartao de novo: tem de avisar que ja tinha sido corrigido e com qual nota
  await page.goto(`/provas/${provaId}/corrigir`)
  await page.getByTestId('foto-galeria').setInputFiles(arquivo)
  await expect(page.getByTestId('ja-corrigido')).toContainText(/já tinha sido corrigido.*nota 10/, { timeout: 60_000 })

  // conferir depois, pela aba correcoes
  await page.goto(`/provas/${provaId}?aba=correcoes`)
  await expect(page.getByTestId('resumo-conferencia')).toContainText('0 de 1')
  await page.getByTestId('conferir-sequencia').click()
  await page.getByTestId('confirmar-correcao').click()
  await expect(page).toHaveURL(/aba=correcoes/)
  await expect(page.getByTestId('resumo-conferencia')).toContainText('1 de 1')
  await expect(page.getByTestId('lista-correcoes').getByTestId('conferida')).toBeVisible()

  // corrigir sem escolher a prova: entra pelo botao das turmas e o cartao acha a prova sozinho
  await page.goto('/')
  await page.getByTestId('corrigir-geral').click()
  await expect(page).toHaveURL(/\/corrigir$/)
  await page.getByTestId('foto-galeria').setInputFiles(arquivo)
  await expect(page.getByTestId('resultado')).toBeVisible({ timeout: 60_000 })
  const lidas = page.getByTestId('provas-lidas')
  await expect(lidas).toContainText('1 cartão')
  // uma prova so: terminei leva direto pra conferir
  await page.getByTestId('terminei').click()
  await page.waitForURL((u) => u.pathname === `/provas/${provaId}` && u.search === '?aba=correcoes')

  // boletim: da aba alunos ate a nota
  await page.goto(`/turmas/${turmaId}`)
  await page.getByTestId('lista-alunos').getByRole('link', { name: 'Carla Souza' }).click()
  await expect(page).toHaveURL(/\/alunos\/\d+/)
  await expect(page.getByTestId('boletim')).toContainText('Carla Souza')
  await expect(page.getByTestId('provas-aluno').getByTestId('nota-prova').first()).toContainText(/^10\s*\/\s*10/)
  await expect(page.getByTestId('media-aluno')).toContainText('10')
  await expect(page.getByTestId('codigo-portal')).toBeVisible()
  await expect(page.getByTestId('grafico-evolucao').locator('svg').first()).toBeVisible()
  await page.waitForTimeout(800)
  await foto(page, '23-boletim')

  // um aluno sem prova corrigida tambem abre
  await page.goto(`/turmas/${turmaId}`)
  await page.getByTestId('lista-alunos').getByRole('link', { name: 'Ana Lima' }).click()
  await expect(page.getByTestId('provas-aluno')).toContainText('falta corrigir')
  await foto(page, '24-boletim-sem-nota')

  // segunda prova com data e nota menor, pro grafico de linha da turma
  const nova = await page.request.post(`/api/turmas/${turmaId}/provas`, {
    data: {
      titulo: 'Prova de História', data: '2026-11-20', valor: 10, k: 5, versoes: 1, embaralhar: false,
      questoes: gabarito.split('').map((c) => ({ corretas: c, peso: 1, conteudo: '', anulada: false })),
    },
  })
  expect(nova.ok()).toBeTruthy()
  const prova2 = (await nova.json()).id
  const cartoes2 = await (await page.request.get(`/api/provas/${prova2}/cartoes`)).json()
  const cartao2 = cartoes2.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Carla Souza')
  const arquivo2 = join(process.env.E2E_PASTA as string, 'carla-telas-2.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(cartao2.numero), '10', '5', 'A,B,C,D,E,A,A,A,A,A', arquivo2])
  const lida = await page.request.post('/api/ler', { multipart: { foto: { name: 'c2.jpg', mimeType: 'image/jpeg', buffer: readFileSync(arquivo2) } } })
  expect(lida.ok()).toBeTruthy()

  // duas provas na mesma leva: terminei mostra o resumo com as duas
  await page.goto('/corrigir')
  await page.getByTestId('foto-galeria').setInputFiles([arquivo, arquivo2])
  await expect(page.getByTestId('provas-lidas').getByRole('link')).toHaveCount(2, { timeout: 90_000 })
  await page.getByTestId('terminei').click()
  const resumo = page.getByTestId('resumo-terminei')
  await expect(resumo).toContainText('2 cartões corrigidos em 2 provas')
  await page.screenshot({ path: join(process.env.E2E_PASTA as string, 'terminei-resumo.png') })
  await page.getByTestId('corrigir-mais').click()
  await expect(resumo).toBeHidden()
  await expect(page.getByTestId('foto-galeria')).toBeAttached()
  // bruno nas duas provas, notas mais baixas
  await corrigirAluno(page, provaId, 'Bruno Costa', marcasCom(gabarito, 4), 'bruno-1.jpg')
  await corrigirAluno(page, prova2, 'Bruno Costa', marcasCom(gabarito, 2), 'bruno-2.jpg')

  // painel da prova: link da lista e planilha
  await page.goto(`/provas/${provaId}?aba=painel`)
  await expect(page.getByTestId('painel')).toBeVisible()
  const linkPlanilha = page.getByTestId('baixar-planilha')
  await expect(linkPlanilha).toHaveAttribute('href', `/api/provas/${provaId}/notas.xlsx`)
  const planilha = await page.request.get(await linkPlanilha.getAttribute('href') as string)
  expect(planilha.status()).toBe(200)
  expect(planilha.headers()['content-type']).toContain('spreadsheetml')
  await page.waitForTimeout(800)
  await foto(page, '25-painel-planilha')
  await page.goto(`/turmas/${turmaId}?aba=relatorio`)
  await expect(page.getByTestId('baixar-planilha')).toHaveAttribute('href', `/api/turmas/${turmaId}/notas.xlsx`)
  const planTurma = await page.request.get(`/api/turmas/${turmaId}/notas.xlsx`)
  expect(planTurma.status()).toBe(200)
  expect(planTurma.headers()['content-type']).toContain('spreadsheetml')
  await expect(page.getByTestId('grafico-turma').locator('svg').first()).toBeVisible()
  await page.waitForTimeout(800)
  await foto(page, '26-relatorio-turma')

  // impressao das quatro telas
  await pdf(page, 'impressao-relatorio-turma')
  await impressao(page, '20-impressao-relatorio-turma', 'Relatório da turma 8º ano C')
  await page.goto(`/provas/${provaId}?aba=painel`)
  await expect(page.getByTestId('painel')).toBeVisible()
  await pdf(page, 'impressao-painel-prova')
  await impressao(page, '20-impressao-painel-prova', 'Prova de Geografia')
  await page.goto(`/turmas/${turmaId}`)
  await page.getByTestId('lista-alunos').getByRole('link', { name: 'Carla Souza' }).click()
  await expect(page.getByTestId('boletim')).toBeVisible()
  await expect(page.getByTestId('grafico-evolucao').locator('svg').first()).toBeVisible()
  await pdf(page, 'impressao-boletim')
  await impressao(page, '20-impressao-boletim', 'Boletim de Carla Souza')

  // escolas: antes de ter, depois de criar
  await page.goto('/escolas')
  await expect(page.getByTestId('sem-escolas')).toBeVisible()
  await foto(page, '27-escolas-vazio')
  await page.getByLabel('Nome da escola').fill('Escola Estadual Centro')
  await page.getByRole('button', { name: 'Criar escola' }).click()
  const codigoEl = page.getByTestId('codigo-convite')
  await expect(codigoEl).toBeVisible()
  const codigo = (await codigoEl.innerText()).trim()
  expect(codigo).toMatch(/^[A-Z0-9]{6,}$/)
  await expect(page.getByTestId('lista-escolas')).toContainText('Escola Estadual Centro')
  await foto(page, '28-escola-criada')

  // painel da coordenacao
  await page.getByRole('link', { name: 'Abrir o painel da escola' }).click()
  await expect(page.getByTestId('painel-escola')).toContainText('Escola Estadual Centro')
  await expect(page.getByTestId('codigo-escola')).toHaveText(codigo)
  await expect(page.getByTestId('aprovacao-escola')).toBeVisible()
  await expect(page.getByTestId('grafico-escola')).toHaveCount(0)
  await expect(page.getByTestId('grafico-turma-escola')).toHaveCount(0)
  await foto(page, '29a-painel-escola-vazio')

  // liga a turma c e uma turma nova (9o ano A) a escola, com provas de notas diferentes
  const escolaId = Number(/escolas\/(\d+)/.exec(page.url())![1])
  const ligada = await page.request.patch(`/api/turmas/${turmaId}`, { data: { escola_id: escolaId } })
  expect(ligada.ok(), await ligada.text()).toBeTruthy()
  const outraRes = await page.request.post('/api/turmas', { data: { nome: '9º ano A', escola_id: escolaId } })
  expect(outraRes.ok(), await outraRes.text()).toBeTruthy()
  const outraId = (await outraRes.json()).id as number
  const alunosRes = await page.request.post(`/api/turmas/${outraId}/alunos`, { data: { texto: 'Eva Dias\nDavi Nunes' } })
  expect(alunosRes.ok(), await alunosRes.text()).toBeTruthy()
  const provasOutra: number[] = []
  for (const [titulo, dia] of [['Prova de Ciências', '2026-10-10'], ['Prova de Matemática', '2026-11-05']]) {
    const r = await page.request.post(`/api/turmas/${outraId}/provas`, {
      data: {
        titulo, data: dia, valor: 10, k: 5, versoes: 1, embaralhar: false,
        questoes: gabarito.split('').map((c) => ({ corretas: c, peso: 1, conteudo: '', anulada: false })),
      },
    })
    expect(r.ok(), await r.text()).toBeTruthy()
    provasOutra.push((await r.json()).id)
  }
  await corrigirAluno(page, provasOutra[0], 'Eva Dias', marcasCom(gabarito, 8), 'eva-1.jpg')
  await corrigirAluno(page, provasOutra[0], 'Davi Nunes', marcasCom(gabarito, 6), 'davi-1.jpg')
  await corrigirAluno(page, provasOutra[1], 'Eva Dias', marcasCom(gabarito, 10), 'eva-2.jpg')
  await corrigirAluno(page, provasOutra[1], 'Davi Nunes', marcasCom(gabarito, 8), 'davi-2.jpg')

  // turma c: geografia 10 e 4 (media 7, 50%), historia 6 e 2 (media 4, 50%). turma 9 a: 100% nas duas
  await page.reload()
  await expect(page.getByTestId('painel-escola')).toContainText('Escola Estadual Centro')
  await expect(page.getByTestId('aprovacao-escola')).toHaveText('75%')
  const turmasEscola = page.getByTestId('turma-escola')
  await expect(turmasEscola).toHaveCount(2)
  const turmaC = turmasEscola.filter({ hasText: '8º ano C' })
  const turmaA = turmasEscola.filter({ hasText: '9º ano A' })
  await expect(turmaC.getByTestId('aprovacao-turma')).toHaveText('50%')
  await expect(turmaC.getByTestId('media-turma')).toHaveText('5,5')
  await expect(turmaC.getByTestId('aprovacao-prova')).toHaveText(['50%', '50%'])
  await expect(turmaA.getByTestId('aprovacao-turma')).toHaveText('100%')
  await expect(turmaA.getByTestId('media-turma')).toHaveText('8')
  await expect(turmaA.getByTestId('aprovacao-prova')).toHaveText(['100%', '100%'])
  await expect(turmaC.getByTestId('prova-escola')).toHaveCount(2)
  // um grafico de linha por turma e o de barras no topo
  await expect(page.getByTestId('grafico-turma-escola')).toHaveCount(2)
  for (const g of await page.getByTestId('grafico-turma-escola').all()) await expect(g.locator('svg .recharts-line-curve')).toBeVisible()
  await expect(page.getByTestId('grafico-escola').locator('svg .recharts-bar-rectangle')).toHaveCount(2)
  await page.waitForTimeout(800)
  await foto(page, '29-painel-escola')
  await pdf(page, 'impressao-painel-escola')
  await impressao(page, '20-impressao-painel-escola', 'Escola Estadual Centro')
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect(page.getByTestId('grafico-escola').locator('svg')).toBeVisible()
  await page.waitForTimeout(800)
  await foto(page, '30-painel-escola-projetor')
  await page.setViewportSize({ width: 390, height: 844 })

  // segunda conta entra pelo codigo
  const ctxRui = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' })
  const rui = await ctxRui.newPage()
  await criarConta(rui, 'Rui Colega', emailRui)
  await rui.goto('/escolas')
  await rui.getByLabel('Código de convite').fill(codigo.toLowerCase())
  await rui.getByRole('button', { name: 'Entrar na escola' }).click()
  await expect(rui.getByTestId('escola-entrou')).toContainText('Escola Estadual Centro')
  await expect(rui.getByTestId('lista-escolas')).toContainText('Escola Estadual Centro')
  await foto(rui, '31-escola-professor')
  // codigo errado mostra a frase da api
  await rui.getByLabel('Código de convite').fill('ZZZZZZZZ')
  await rui.getByRole('button', { name: 'Entrar na escola' }).click()
  await expect(rui.getByRole('alert')).toContainText('Código de escola não encontrado')

  // a ana compartilha a turma com o rui
  await page.goto(`/turmas/${turmaId}`)
  await page.getByRole('button', { name: 'Opções da turma' }).click()
  await page.getByRole('menuitem', { name: 'Compartilhar' }).click()
  const dialogo = page.getByRole('dialog')
  await dialogo.getByLabel('E-mail do professor').fill('naoexiste@escola.br')
  await dialogo.getByRole('button', { name: 'Adicionar' }).click()
  await expect(dialogo.getByRole('alert')).toContainText('Não existe conta com esse e-mail')
  await dialogo.getByLabel('E-mail do professor').fill(emailRui)
  await dialogo.getByRole('button', { name: 'Adicionar' }).click()
  await expect(dialogo.getByTestId('lista-professores')).toContainText('Rui Colega')
  await foto(page, '32-compartilhar', false)
  await page.keyboard.press('Escape')

  await rui.goto('/')
  await expect(rui.getByText('8º ano C')).toBeVisible()
  await rui.getByText('8º ano C').click()
  await expect(rui.getByTestId('lista-alunos')).toContainText('Carla Souza')
  // professor convidado ve a lista, sem o formulario de convite
  await rui.getByRole('button', { name: 'Opções da turma' }).click()
  await rui.getByRole('menuitem', { name: 'Compartilhar' }).click()
  const dialogoRui = rui.getByRole('dialog')
  await expect(dialogoRui.getByTestId('lista-professores')).toContainText('Ana Professora')
  await expect(dialogoRui.getByLabel('E-mail do professor')).toHaveCount(0)
  await foto(rui, '33-compartilhar-professor', false)
  await ctxRui.close()

  // diagnostico
  await page.goto('/diagnostico')
  await expect(page.getByTestId('diagnostico-vazio')).toBeVisible()
  await foto(page, '34-diagnostico-vazio')
  await page.getByTestId('foto-diagnostico').setInputFiles(arquivo)
  await expect(page.getByTestId('diagnostico')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('etapa')).toHaveCount(7)
  await expect(page.getByTestId('diag-cartao')).toContainText(String(cartao.numero))
  const imagens = page.getByTestId('etapa').locator('img')
  await expect(imagens).toHaveCount(6)
  for (let i = 0; i < 6; i++) await imagens.nth(i).evaluate((im: HTMLImageElement) => im.decode())
  await expect(page.getByTestId('densidades')).toBeVisible()
  await foto(page, '35-diagnostico')
  await page.setViewportSize({ width: 1366, height: 768 })
  await foto(page, '36-diagnostico-projetor')
  for (const id of ['cinza', 'marcas', 'retificado', 'codigo', 'leitura']) {
    await page.locator(`[data-etapa="${id}"]`).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(telas, `37-diagnostico-projetor-${id}.png`), animations: 'disabled' })
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // arquivo que nao e imagem: frase da api
  const texto = join(process.env.E2E_PASTA as string, 'nao-e-foto.txt')
  execFileSync(python, ['-c', `open(r'${texto}','w').write('oi')`])
  await page.getByTestId('foto-diagnostico').setInputFiles(texto)
  await expect(page.getByTestId('diagnostico-erro')).toBeVisible({ timeout: 30_000 })
  await foto(page, '38-diagnostico-erro')
  await expect(page.getByTestId('diagnostico-parcial')).toHaveCount(0)

  // folha branca com 3 manchas: falha na leitura mas devolve as etapas que deu pra fazer
  const folha = join(process.env.E2E_PASTA as string, 'folha-sem-marcas.png')
  execFileSync(python, ['-c', [
    'import numpy as np, cv2',
    'im = np.full((900, 700, 3), 255, np.uint8)',
    '[cv2.rectangle(im, (x, y), (x + 30, y + 30), (0, 0, 0), -1) for x, y in ((60, 60), (600, 60), (60, 800))]',
    `cv2.imwrite(r'${folha}', im)`,
  ].join('; ')])
  await page.getByTestId('foto-diagnostico').setInputFiles(folha)
  await expect(page.getByTestId('diagnostico-erro')).toContainText('4 marcas', { timeout: 30_000 })
  await expect(page.getByTestId('diagnostico-parcial')).toContainText('parou depois de procurar as marcas')
  await expect(page.getByTestId('diagnostico-parcial').getByTestId('etapa')).toHaveCount(4)
  await expect(page.getByTestId('diag-candidatas')).toBeVisible()
  await foto(page, '39-diagnostico-erro-etapas')

  // codigo de cadastro: sem ele a tela fica como sempre, com ele aparece o campo e vai no corpo
  const sair = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' })
  const anon = await sair.newPage()
  await anon.goto('/criar-conta')
  await expect(anon.getByLabel('Seu nome')).toBeVisible()
  await expect(anon.getByLabel('Código de cadastro')).toHaveCount(0)
  let corpo: Record<string, string> = {}
  await anon.route('**/api/config', (r) => r.fulfill({ json: {
    cadastro_com_codigo: true,
    questoes: { min: 1, max_por_alternativas: { '5': 72 } }, alternativas: { min: 2, max: 10 }, aprovacao: 0.6, faixa_duvida: [0.25, 0.6],
  } }))
  await anon.route('**/api/conta', (r) => {
    corpo = r.request().postDataJSON()
    return r.fulfill({ status: 403, json: { detail: 'Código de cadastro errado.' } })
  })
  await anon.goto('/criar-conta')
  await anon.getByLabel('Seu nome').fill('Teste Codigo')
  await anon.getByLabel('E-mail').fill(`cod${sufixo}@escola.br`)
  await anon.getByLabel('Senha').fill('senha-boa-123')
  await anon.getByLabel('Código de cadastro').fill('errado')
  await anon.getByRole('button', { name: 'Criar conta' }).click()
  await expect(anon.getByRole('alert')).toContainText('Código de cadastro errado.')
  expect(corpo.codigo).toBe('errado')
  await foto(anon, '40-criar-conta-codigo', false)
  await sair.close()
})
