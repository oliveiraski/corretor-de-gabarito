import { expect, test, type Page } from '@playwright/test'
import { preparar } from './apoio-camera'
import { abrirPainel, cartao, comServiceWorker, contarLeituras, correcoes, numeros } from './apoio-fila'

const GABARITO = 'ABCDEABCDE'

async function abrirCorrigir(page: Page, provaId: number) {
  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await page.getByTestId('modo-arquivo').click()
}

test('duas abas: a outra ve a fila sem recarregar e cada foto vai uma vez so', async ({ page, context }) => {
  const { provaId } = await preparar(page, GABARITO)
  const n = await numeros(page, provaId)
  const fotos = ['Bruno Almeida', 'Carla Souza', 'Diego Martins'].map((nome, i) => cartao(n[nome], GABARITO, `abas-${i}`))

  const outra = await context.newPage()
  await abrirCorrigir(page, provaId)
  await outra.goto('/')
  await expect(outra.getByRole('heading', { name: 'Turmas' })).toBeVisible()
  const leituras = [contarLeituras(page), contarLeituras(outra)]
  const total = () => leituras[0].total + leituras[1].total

  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles(fotos)
  await expect(page.getByTestId('indicador-contagem')).toHaveText('3')
  // a outra aba fica sabendo pelo canal, sem recarregar
  await expect(outra.getByTestId('indicador-contagem')).toHaveText('3')

  const antes = total()
  await context.setOffline(false)
  await expect.poll(() => correcoes(page, provaId), { timeout: 60_000 }).toHaveLength(3)
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  await expect(outra.getByTestId('indicador-fila')).toBeHidden()
  expect(total() - antes).toBe(3)
  expect([...leituras[0].respostas, ...leituras[1].respostas].filter((s) => s === 200)).toHaveLength(3)
  await expect(page.getByTestId('item-foto').and(page.locator('[data-estado="ok"]'))).toHaveCount(3)
  await outra.close()
})

test('sem indexeddb a fila fica so na memoria e o app segue funcionando', async ({ page, context }) => {
  // aba privada de alguns navegadores: abrir o banco falha
  await context.addInitScript(() => {
    IDBFactory.prototype.open = function () {
      throw new DOMException('sem banco nesta aba', 'InvalidStateError')
    }
  })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(e.message))

  const { provaId } = await preparar(page, GABARITO)
  const n = await numeros(page, provaId)
  const carla = cartao(n['Carla Souza'], GABARITO, 'sem-banco-carla')
  const bruno = cartao(n['Bruno Almeida'], GABARITO, 'sem-banco-bruno')
  await abrirCorrigir(page, provaId)
  await comServiceWorker(page)
  expect(await page.evaluate(() => { try { indexedDB.open('x'); return 'abriu' } catch { return 'falhou' } })).toBe('falhou')

  // online corrige normal
  await page.getByTestId('foto-galeria').setInputFiles(carla)
  await expect(page.getByTestId('resultado').getByTestId('aluno')).toContainText('Carla Souza')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()

  // offline segura na memoria enquanto a aba ta aberta
  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles(bruno)
  const itens = page.getByTestId('item-foto')
  await expect(itens).toHaveCount(2)
  await expect(itens.nth(1)).toHaveAttribute('data-estado', 'pendente')
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')

  await context.setOffline(false)
  await expect(itens.nth(1)).toHaveAttribute('data-estado', 'ok', { timeout: 60_000 })
  await expect(itens.nth(1)).toContainText('Bruno Almeida')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await correcoes(page, provaId)).toHaveLength(2)
  expect(erros).toEqual([])
})

test('fila cheia com 200 fotos avisa, trava o envio de arquivo e libera ao descartar', async ({ page, context }) => {
  const { provaId, numero } = await preparar(page, GABARITO)
  const bom = cartao(numero, GABARITO, 'cheia-carla')
  await abrirCorrigir(page, provaId)
  await comServiceWorker(page)
  const eu = await (await page.request.get('/api/eu')).json()

  // sem rede pra nada sair enquanto o teste olha. 200 fotos pequenas direto no banco, no formato do app
  await context.setOffline(true)
  await page.evaluate(({ usuarioId, provaId }) => new Promise<void>((ok, falha) => {
    const req = indexedDB.open('corretor-fila')
    req.onerror = () => falha(req.error)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('fotos', 'readwrite')
      const loja = t.objectStore('fotos')
      const agora = Date.now() - 600_000
      for (let i = 0; i < 200; i++) {
        loja.put({
          id: `cheia-${i}`, nome: `foto-${i}.jpg`, foto: new Blob(['nao e foto'], { type: 'image/jpeg' }), origem: 'arquivo',
          criadaEm: agora + i, provaId, provaTitulo: 'Prova 1 de Ciências', usuarioId, estado: 'pendente', tentativas: 0,
        })
      }
      t.oncomplete = () => { db.close(); ok() }
      t.onerror = () => falha(t.error)
    }
  }), { usuarioId: eu.id as number, provaId })

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('200')
  await expect(page.getByTestId('fila-cheia')).toContainText('A fila chegou a 200 fotos')
  await expect(page.getByRole('button', { name: 'Tirar foto' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Escolher fotos' })).toBeDisabled()

  // descarta uma e libera
  const painel = await abrirPainel(page)
  await expect(painel.getByTestId('linha-fila')).toHaveCount(200)
  await painel.getByTestId('linha-fila').first().getByRole('button', { name: 'Descartar' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar' }).click()
  await expect(painel.getByTestId('linha-fila')).toHaveCount(199)
  await page.keyboard.press('Escape')
  await expect(painel).toBeHidden()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('199')
  await expect(page.getByTestId('fila-cheia')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Escolher fotos' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Tirar foto' })).toBeEnabled()

  // uma foto nova enche de novo
  await page.getByTestId('foto-galeria').setInputFiles(bom)
  await expect(page.getByTestId('indicador-contagem')).toHaveText('200')
  await expect(page.getByTestId('fila-cheia')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Escolher fotos' })).toBeDisabled()
})
