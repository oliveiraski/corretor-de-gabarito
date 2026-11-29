import { expect, test, type Route } from '@playwright/test'
import { preparar } from './apoio-camera'
import {
  SENHA, cartao, comServiceWorker, contarLeituras, correcoes, entrar, guardadasNoAparelho,
} from './apoio-fila'

const GABARITO = 'ABCDEABCDE'

test('sessao que acabou com foto na fila: avisa, manda entrar e envia sozinha depois', async ({ page, context }) => {
  const { provaId, numero, email } = await preparar(page, GABARITO)
  const bom = cartao(numero, GABARITO, 'carla-sessao')
  const leituras = contarLeituras(page)

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()

  // a sessao acaba no servidor sem a pagina saber
  const r = await page.request.post('/api/sair')
  expect(r.status()).toBe(204)

  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles(bom)
  await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'pendente')
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')

  await context.setOffline(false)
  await expect(page.getByText('Sua sessão acabou. Entre de novo para enviar as fotos da fila.')).toBeVisible()
  await expect(page).toHaveURL(/\/entrar\?volta=/)
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  expect(await guardadasNoAparelho(page)).toBe(1)
  expect(leituras.respostas).toEqual([401])

  // entra de novo e volta pra tela de correcao. a foto vai sozinha
  await entrar(page, email)
  await expect(page).toHaveURL(new RegExp(`/provas/${provaId}/corrigir$`))
  // a tela abriu de novo, entao a foto aparece na lista e nao como resultado aberto
  const item = page.getByTestId('item-foto')
  await expect(item).toHaveAttribute('data-estado', 'ok', { timeout: 60_000 })
  await expect(item).toContainText('Carla Souza')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await guardadasNoAparelho(page)).toBe(0)
  expect(await correcoes(page, provaId)).toHaveLength(1)
  // a que voltou 401 e a que deu certo, nada repetido
  expect(leituras.respostas).toEqual([401, 200])
})

test('foto de uma pessoa nao aparece nem e enviada pela outra no mesmo aparelho', async ({ page, context, playwright }) => {
  const { provaId, numero, email } = await preparar(page, GABARITO)
  const bom = cartao(numero, GABARITO, 'carla-outra-pessoa')

  // segunda conta criada por fora, sem mexer no cookie da pagina
  const fora = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:18420' })
  const emailB = `bruno${Date.now()}@escola.br`
  const criada = await fora.post('/api/conta', { data: { nome: 'Bruno Professor', email: emailB, senha: SENHA } })
  expect(criada.ok()).toBeTruthy()

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()

  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles(bom)
  await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'pendente')
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')

  // sair com foto na fila pergunta antes. e sem rede nao sai, o servidor nem ficaria sabendo
  const pergunta = page.getByRole('alertdialog')
  await page.getByRole('button', { name: 'Conta' }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()
  await expect(pergunta).toContainText('Há 1 foto na fila. Sair mesmo assim?')
  await pergunta.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByText('Sem internet. Para sair da conta é preciso estar conectado.')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/provas/${provaId}/corrigir$`))
  await expect(page.getByRole('button', { name: 'Conta' })).toContainText('Ana')

  // rede volta mas a leitura nao passa, ai ela sai com a foto ainda guardada
  const cortar = (r: Route) => r.abort()
  await page.route('**/api/ler', cortar)
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Conta' }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()
  await expect(pergunta).toContainText('Há 1 foto na fila. Sair mesmo assim?')
  await pergunta.getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/entrar$/)
  await page.unroute('**/api/ler', cortar)
  expect(await guardadasNoAparelho(page)).toBe(1)

  // entra outra pessoa
  const leituras = contarLeituras(page)
  await entrar(page, emailB)
  await expect(page.getByRole('button', { name: 'Conta' })).toContainText('Bruno')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  // recarregado a fila comeca do zero lendo o aparelho, e mesmo assim nao e dele
  const euB = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/eu' && r.ok())
  await page.reload()
  await euB
  await expect(page.getByRole('button', { name: 'Conta' })).toContainText('Bruno')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await guardadasNoAparelho(page)).toBe(1)
  const turmasB = await (await page.request.get('/api/turmas')).json()
  expect(turmasB).toHaveLength(0)
  expect(leituras.total).toBe(0)

  // bruno sai sem pergunta nenhuma
  await page.getByRole('button', { name: 'Conta' }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/entrar$/)
  expect(leituras.total).toBe(0)

  // ana entra de novo: a foto dela volta e vai
  await entrar(page, email)
  await expect.poll(() => correcoes(page, provaId), { timeout: 60_000 }).toHaveLength(1)
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await guardadasNoAparelho(page)).toBe(0)
  expect(leituras.total).toBe(1)
  await fora.dispose()
})
