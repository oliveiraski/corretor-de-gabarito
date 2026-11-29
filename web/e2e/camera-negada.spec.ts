import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { foto, pasta, preparar, python, raiz } from './apoio-camera'

// sem a ui falsa o chrome pergunta, e esta flag nega
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--deny-permission-prompts'] } })

test('camera negada mostra o aviso e o modo arquivo funciona', async ({ page }) => {
  const gabarito = 'ABCDEABCDE'
  const { provaId, numero } = await preparar(page, gabarito)
  await page.goto(`/provas/${provaId}/corrigir`)

  const aviso = page.getByTestId('camera-aviso')
  await expect(aviso).toContainText('Sem permissão para usar a câmera')
  await expect(page.getByTestId('modo-arquivo')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('camera')).toHaveCount(0)
  await foto(page, '04-camera-negada')

  const jpg = join(pasta, 'carla-arquivo.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(numero), '10', '5', gabarito.split('').join(','), jpg])
  await page.getByTestId('foto-galeria').setInputFiles(jpg)
  const resultado = page.getByTestId('resultado')
  await expect(resultado).toBeVisible({ timeout: 60_000 })
  await expect(resultado.getByTestId('aluno')).toContainText('Carla Souza')
  await expect(resultado.getByTestId('nota')).toContainText(/^10\s*\/\s*10/)
})
