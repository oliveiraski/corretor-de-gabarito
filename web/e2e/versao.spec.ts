import { expect, test } from '@playwright/test'

// deploy com a aba aberta: o pedaco da tela que a aba conhece sumiu do servidor
test('pedaco da tela sumido: recarrega limpo uma vez e depois mostra o aviso de versao nova', async ({ page }) => {
  await page.goto('/criar-conta')
  await page.getByLabel('Seu nome').fill('Rita')
  await page.getByLabel('E-mail').fill(`rita-${Date.now()}@exemplo.com`)
  await page.getByLabel('Senha').fill('senha-boa-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('button', { name: 'Criar turma' }).first()).toBeVisible()

  let pedidos = 0
  await page.route(/\/assets\/TelaEscolas-.*\.js/, (r) => { pedidos++; return r.fulfill({ status: 404, body: 'nao tem' }) })
  const recargas: string[] = []
  page.on('load', () => recargas.push(page.url()))

  // no celular o menu fica dentro do botao da conta
  await page.getByRole('button', { name: 'Conta' }).click()
  await page.getByRole('menuitem', { name: 'Escolas' }).click()
  // tentou de novo, recarregou limpo uma vez, e como continua faltando mostra o aviso
  await expect(page.getByTestId('versao-nova')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('versao-nova')).toContainText('O app foi atualizado')
  expect(recargas.length).toBe(1)
  expect(pedidos).toBeGreaterThanOrEqual(3)

  // voltou a existir: o botao recarrega e a tela abre
  await page.unroute(/\/assets\/TelaEscolas-.*\.js/)
  await page.getByRole('button', { name: 'Recarregar' }).click()
  await expect(page.getByRole('heading', { name: 'Escolas', exact: true })).toBeVisible({ timeout: 30_000 })
})
