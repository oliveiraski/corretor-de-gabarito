import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { foto, pasta, preparar, python, raiz } from './apoio-camera'
import { abrirPainel, cartao, comServiceWorker, correcoes } from './apoio-fila'

// roda no projeto offline-camera: camera falsa lendo camera-offline.y4m e service worker ligado
const GABARITO = 'ABCDEABCDE'
const video = join(pasta, 'camera-offline.y4m')

test('camera ao vivo sem internet: dispara, guarda na fila, arma de novo e manda quando a rede volta', async ({ page, context }) => {
  const { provaId, numero } = await preparar(page, GABARITO)
  const jpg = cartao(numero, GABARITO, 'carla-camera-offline')
  execFileSync(python, [join(raiz, 'ferramentas', 'video_camera.py'), jpg, video])

  await page.goto(`/provas/${provaId}/corrigir`)
  const camera = page.getByTestId('camera')
  await expect(camera).toBeVisible()
  await comServiceWorker(page)
  await expect(camera).toHaveAttribute('data-fase', /procurando|longe|firme/)

  await context.setOffline(true)
  await expect(page.getByTestId('sem-internet').first()).toBeVisible()
  const item = page.getByTestId('item-foto').first()
  await expect(item).toHaveAttribute('data-estado', 'pendente', { timeout: 30_000 })
  await expect(item).toContainText('na fila')
  await expect(page.getByTestId('indicador-fila')).toBeVisible()
  // o cartao sai do quadro e a camera volta a procurar, sem ficar presa no "lendo"
  await expect(camera).toHaveAttribute('data-fase', 'procurando', { timeout: 30_000 })
  await expect(camera).toBeVisible()
  await foto(page, '20-camera-offline-fila')

  await context.setOffline(false)
  const resultado = page.getByTestId('resultado')
  await expect(resultado).toBeVisible({ timeout: 60_000 })
  await expect(resultado.getByTestId('aluno')).toContainText('Carla Souza')
  await expect(resultado.getByTestId('nota')).toContainText(/^10\s*\/\s*10/)
  await expect(camera).toBeHidden()
  // o mesmo cartao pode ter passado mais de uma vez pela camera, a correcao e uma so
  await expect(page.getByTestId('indicador-fila')).toBeHidden({ timeout: 60_000 })
  expect(await correcoes(page, provaId)).toHaveLength(1)
})

test('fila cheia pausa a camera e descartar uma volta a mostrar', async ({ page, context }) => {
  const { provaId } = await preparar(page, GABARITO)
  // so mesa vazia: a camera fica procurando e nunca dispara
  execFileSync(python, [join(raiz, 'ferramentas', 'video_camera.py'), cartao(1, GABARITO, 'qualquer-cartao'), video, '720', '960', '30', '0'])

  await page.goto(`/provas/${provaId}/corrigir`)
  const camera = page.getByTestId('camera')
  await expect(camera).toHaveAttribute('data-fase', 'procurando')
  await comServiceWorker(page)
  const eu = await (await page.request.get('/api/eu')).json()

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
          id: `cheia-${i}`, nome: `camera-${i}.jpg`, foto: new Blob(['nao e foto'], { type: 'image/jpeg' }), origem: 'camera',
          criadaEm: agora + i, provaId, provaTitulo: 'Prova 1 de Ciências', usuarioId, estado: 'pendente', tentativas: 0,
        })
      }
      t.oncomplete = () => { db.close(); ok() }
      t.onerror = () => falha(t.error)
    }
  }), { usuarioId: eu.id as number, provaId })

  await page.reload()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('200')
  await expect(page.getByTestId('fila-cheia')).toBeVisible()
  await expect(page.getByTestId('modo-camera')).toHaveAttribute('aria-pressed', 'true')
  await expect(camera).toBeHidden()

  const painel = await abrirPainel(page)
  await painel.getByTestId('linha-fila').first().getByRole('button', { name: 'Descartar' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar' }).click()
  await page.keyboard.press('Escape')
  await expect(painel).toBeHidden()
  await expect(page.getByTestId('fila-cheia')).toBeHidden()
  await expect(camera).toBeVisible()
  await expect(camera).toHaveAttribute('data-fase', 'procurando')
  // confere que a camera ta mesmo mostrando so a mesa escura, entao nada novo entra
  const brilho = await camera.locator('video').evaluate((v: HTMLVideoElement) => {
    const c = document.createElement('canvas')
    c.width = 72
    c.height = 96
    const ctx = c.getContext('2d')!
    ctx.drawImage(v, 0, 0, c.width, c.height)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    let soma = 0
    for (let i = 0; i < px.length; i += 4) soma += px[i]
    return soma / (px.length / 4)
  })
  expect(brilho).toBeLessThan(120)
  await expect(page.getByTestId('indicador-contagem')).toHaveText('199')
})
