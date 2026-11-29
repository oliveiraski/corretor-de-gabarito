import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { foto, pasta, preparar, python, raiz } from './apoio-camera'

// espera o service worker assumir a pagina, senao o reload offline cai no erro do navegador
async function comServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready
    return !!navigator.serviceWorker.controller
  }, null, { timeout: 30_000 })
}

test('foto tirada sem internet fica na fila, sobrevive ao recarregar e vai quando a rede volta', async ({ page, context }) => {
  const gabarito = 'ABCDEABCDE'
  const { provaId, numero } = await preparar(page, gabarito)
  const jpg = join(pasta, 'carla-offline.jpg')
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(numero), '10', '5', [...gabarito].join(','), jpg])

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()
  await expect(page.getByTestId('indicador-fila')).toBeHidden()

  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles(jpg)
  const item = page.getByTestId('item-foto')
  await expect(item).toHaveCount(1)
  await expect(item).toHaveAttribute('data-estado', 'pendente')
  await expect(item).toContainText('na fila')
  await expect(page.getByTestId('sem-internet')).toBeVisible()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')
  await foto(page, '10-offline-na-fila')

  // painel da fila no cabecalho
  await page.getByTestId('indicador-fila').click()
  const painel = page.getByTestId('painel-fila')
  await expect(painel.getByTestId('linha-fila')).toHaveCount(1)
  await expect(painel).toContainText('Prova 1 de Ciências')
  await expect(painel).toContainText('Na fila')
  // espera o painel terminar de deslizar
  await page.waitForTimeout(400)
  await foto(page, '11-offline-painel')
  await page.keyboard.press('Escape')
  await expect(painel).toBeHidden()

  // recarrega ainda sem internet: a casca vem do service worker e a foto continua guardada
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await expect(page.getByTestId('sem-internet')).toBeVisible()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')
  await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'pendente')
  await foto(page, '12-offline-recarregado')

  // rede volta: o enviador manda sozinho
  await context.setOffline(false)
  await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'ok', { timeout: 60_000 })
  await expect(page.getByTestId('item-foto')).toContainText('Carla Souza')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  await expect(page.getByTestId('sem-internet')).toBeHidden()
  await foto(page, '13-offline-enviado')

  const correcoes = await (await page.request.get(`/api/provas/${provaId}/correcoes`)).json()
  expect(correcoes).toHaveLength(1)
})

test('casca do app abre sem internet depois de carregar uma vez', async ({ page, context }) => {
  await preparar(page, 'ABCDE')
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Corretor' })).toBeVisible()
  await comServiceWorker(page)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Corretor' })).toBeVisible()
  await expect(page.getByTestId('erro-sem-internet')).toBeVisible()
  await expect(page.getByTestId('erro-sem-internet')).toContainText('Sem internet')
  await foto(page, '14-offline-casca')

  // rota com lazy (boletim) tambem tem que abrir do cache
  await page.goto('/alunos/1')
  await expect(page.getByRole('link', { name: 'Corretor' })).toBeVisible()
  await expect(page.getByText('A página deu erro.')).toBeHidden()
  // telas que nunca foram abertas tambem vem do cache
  for (const caminho of ['/diagnostico', '/escolas']) {
    await page.goto(caminho)
    await expect(page.getByRole('link', { name: 'Corretor' })).toBeVisible()
    await expect(page.getByText('A página deu erro.')).toBeHidden()
  }
  await context.setOffline(false)
})
