import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { foto, pasta, preparar, python, raiz } from './apoio-camera'

test('camera ao vivo acha as marcas, dispara sozinha e mostra a nota', async ({ page }) => {
  const gabarito = 'ABCDEABCDE'
  const { provaId, numero } = await preparar(page, gabarito)

  // carla: questao 3 com duas marcadas, 7 em branco, o resto certo. da 8 de 10
  const marcas = [...gabarito].map((c, i) => (i === 2 ? 'CA' : i === 6 ? '' : c))
  const jpg = join(pasta, 'carla-camera.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(numero), '10', '5', marcas.join(','), jpg])
  execFileSync(python, [join(raiz, 'ferramentas', 'video_camera.py'), jpg, join(pasta, 'camera.y4m')])

  // tela de corrigir abre na camera e ninguem toca em nada
  await page.goto(`/provas/${provaId}/corrigir`)
  const camera = page.getByTestId('camera')
  await expect(camera).toBeVisible()
  await expect(page.getByTestId('modo-camera')).toHaveAttribute('aria-pressed', 'true')
  await expect(camera).toHaveAttribute('data-fase', 'procurando')
  await foto(page, '01-camera-procurando')

  await page.waitForFunction(() => ['firme', 'lendo'].includes(document.querySelector('[data-teste="camera"]')?.getAttribute('data-fase') ?? ''), null, { polling: 'raf', timeout: 20_000 })
  await foto(page, '02-camera-marcas')

  const resultado = page.getByTestId('resultado')
  await expect(resultado).toBeVisible({ timeout: 60_000 })
  await expect(resultado.getByTestId('aluno')).toContainText('Carla Souza')
  await expect(resultado.getByTestId('nota')).toContainText(/^8\s*\/\s*10/)
  await expect(resultado.getByTestId('avisos')).toContainText('Marcação dupla')
  await expect(camera).toBeHidden()
  await resultado.locator('img').evaluate((i: HTMLImageElement) => i.decode())
  await foto(page, '03-camera-resultado')

  // disparou uma vez so
  const correcoes = await (await page.request.get(`/api/provas/${provaId}/correcoes`)).json()
  expect(correcoes).toHaveLength(1)

  // proximo cartao volta pra camera procurando
  await page.getByTestId('proximo-cartao').click()
  await expect(camera).toBeVisible()
  await expect(resultado).toBeHidden()

  // em sequencia: le de novo quando o cartao volta pro quadro e a camera nao para
  await page.getByTestId('modo-seguido').locator('input').check()
  await expect(page.getByText(/Carla Souza: 8/)).toBeVisible({ timeout: 60_000 })
  await expect(camera).toBeVisible()
  await expect(page.getByTestId('proximo-cartao')).toHaveCount(0)
  await expect(page.getByTestId('terminei')).toBeVisible()
})
