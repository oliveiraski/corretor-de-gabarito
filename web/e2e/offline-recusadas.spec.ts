import { expect, test } from '@playwright/test'
import { preparar } from './apoio-camera'
import {
  abrirPainel, cartao, comServiceWorker, contarLeituras, correcoes, folhaBranca, guardadasNoAparelho, mensagemDoServidor,
} from './apoio-fila'

const GABARITO = 'ABCDEABCDE'

test('foto que esperou na fila e nao deu pra ler fica recusada ate a pessoa decidir', async ({ page, context }) => {
  const { provaId, numero } = await preparar(page, GABARITO)
  const bom = cartao(numero, GABARITO, 'carla-recusada')
  const branca = folhaBranca()
  const motivo = await mensagemDoServidor(page, branca)
  const leituras = contarLeituras(page)

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()

  // o cartao bom vai primeiro, a folha branca fica atras dele esperando
  await context.setOffline(true)
  await page.getByTestId('foto-galeria').setInputFiles([bom, branca])
  await expect(page.getByTestId('item-foto')).toHaveCount(2)
  await expect(page.getByTestId('indicador-contagem')).toHaveText('2')

  await context.setOffline(false)
  const itens = page.getByTestId('item-foto')
  await expect(itens.nth(0)).toHaveAttribute('data-estado', 'ok', { timeout: 60_000 })
  await expect(itens.nth(0)).toContainText('Carla Souza')
  await expect(itens.nth(1)).toHaveAttribute('data-estado', 'recusada')
  await expect(itens.nth(1)).toContainText(motivo)
  expect(await correcoes(page, provaId)).toHaveLength(1)

  // indicador em vermelho com a recusada
  const indicador = page.getByTestId('indicador-fila')
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')
  await expect(indicador).toHaveClass(/text-errada-texto/)
  expect(await guardadasNoAparelho(page)).toBe(1)

  // tentar de novo manda outra vez e continua recusada
  let painel = await abrirPainel(page)
  const linha = painel.getByTestId('linha-fila')
  await expect(linha).toHaveCount(1)
  await expect(linha).toHaveAttribute('data-estado', 'recusada')
  await expect(linha).toContainText('Recusada.')
  await expect(linha).toContainText(motivo)
  const antes = leituras.total
  await linha.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect.poll(() => leituras.total).toBe(antes + 1)
  await expect(linha).toHaveAttribute('data-estado', 'recusada')
  await expect(linha).toContainText(motivo)
  await page.keyboard.press('Escape')
  await expect(painel).toBeHidden()

  // recarregar nao perde a recusada
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')
  await expect(indicador).toHaveClass(/text-errada-texto/)
  await expect(page.getByTestId('item-foto')).toHaveAttribute('data-estado', 'recusada')

  // descartar pede confirmacao. cancelar nao apaga
  painel = await abrirPainel(page)
  await painel.getByRole('button', { name: 'Descartar' }).click()
  const pergunta = page.getByRole('alertdialog')
  await expect(pergunta).toContainText('Descartar esta foto?')
  await pergunta.getByRole('button', { name: 'Cancelar' }).click()
  await expect(pergunta).toBeHidden()
  await expect(painel.getByTestId('linha-fila')).toHaveCount(1)

  await painel.getByRole('button', { name: 'Descartar' }).click()
  await pergunta.getByRole('button', { name: 'Descartar' }).click()
  await expect(painel.getByTestId('linha-fila')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(indicador).toBeHidden()
  await expect(page.getByTestId('item-foto')).toHaveCount(0)
  expect(await guardadasNoAparelho(page)).toBe(0)

  // e nao volta depois de recarregar
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await expect(indicador).toBeHidden()
  expect(await correcoes(page, provaId)).toHaveLength(1)
})

test('foto ruim tirada agora mostra o erro na tela e nao fica guardada', async ({ page }) => {
  const { provaId } = await preparar(page, GABARITO)
  const branca = folhaBranca()
  const motivo = await mensagemDoServidor(page, branca)

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()

  await page.getByTestId('foto-galeria').setInputFiles(branca)
  await expect(page.getByTestId('erro-leitura')).toContainText(motivo)
  await expect(page.getByTestId('erro-leitura').getByRole('button', { name: 'Descartar' })).toHaveCount(0)
  await expect(page.getByTestId('progresso')).toHaveText('Pronto')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await guardadasNoAparelho(page)).toBe(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await expect(page.getByTestId('item-foto')).toHaveCount(0)
  await expect(page.getByTestId('erro-leitura')).toBeHidden()
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await guardadasNoAparelho(page)).toBe(0)
})

test('erro 500 deixa a foto na fila e depois de 5 seguidos ela vira recusada', async ({ page }) => {
  const { provaId, numero } = await preparar(page, GABARITO)
  const bom = cartao(numero, GABARITO, 'carla-500')
  // servidor quebrado so na leitura
  const quebrado = { vezes: 0 }
  const rota = '**/api/ler'
  const responder500 = async (r: import('@playwright/test').Route) => {
    quebrado.vezes++
    await r.fulfill({ status: 500, contentType: 'text/plain', body: 'Internal Server Error' })
  }
  await page.route(rota, responder500)

  await page.goto(`/provas/${provaId}/corrigir`)
  await expect(page.getByRole('heading', { name: 'Corrigir cartões' })).toBeVisible()
  await comServiceWorker(page)
  await page.getByTestId('modo-arquivo').click()

  await page.getByTestId('foto-galeria').setInputFiles(bom)
  await expect.poll(() => quebrado.vezes).toBe(1)
  const item = page.getByTestId('item-foto')
  await expect(item).toHaveAttribute('data-estado', 'pendente')
  // esperando a proxima tentativa, nao lendo
  await expect(page.getByTestId('progresso')).toHaveText('1 foto na fila')
  await expect(page.getByTestId('erro-leitura')).toBeHidden()
  await expect(page.getByTestId('indicador-contagem')).toHaveText('1')
  await expect(page.getByTestId('indicador-fila')).not.toHaveClass(/text-errada-texto/)
  expect(await guardadasNoAparelho(page)).toBe(1)

  const painel = await abrirPainel(page)
  const linha = painel.getByTestId('linha-fila')
  await expect(linha).toHaveAttribute('data-estado', 'pendente')
  await expect(linha).toContainText('Na fila, 1 tentativa')

  // servidor volta: enviar agora resolve
  await page.unroute(rota, responder500)
  await painel.getByTestId('enviar-agora').click()
  // sozinha na tela: o resultado aparece no lugar da lista
  await expect(page.getByTestId('resultado').getByTestId('aluno')).toContainText('Carla Souza')
  await expect(painel.getByTestId('linha-fila')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('indicador-fila')).toBeHidden()
  expect(await correcoes(page, provaId)).toHaveLength(1)
  expect(await guardadasNoAparelho(page)).toBe(0)

  // agora quebrado de vez: na quinta seguida desiste
  quebrado.vezes = 0
  await page.route(rota, responder500)
  await page.getByTestId('foto-galeria').setInputFiles(bom)
  await expect.poll(() => quebrado.vezes).toBe(1)
  await abrirPainel(page)
  const enviar = painel.getByTestId('enviar-agora')
  for (let n = 1; n < 5; n++) {
    await expect(linha).toContainText(`Na fila, ${n} ${n === 1 ? 'tentativa' : 'tentativas'}`)
    await expect(enviar).toBeEnabled()
    await enviar.click()
    await expect.poll(() => quebrado.vezes).toBe(n + 1)
  }
  await expect(linha).toHaveAttribute('data-estado', 'recusada')
  await expect(linha).toContainText('Recusada.')
  await expect(linha).toContainText('O servidor deu erro 5 vezes seguidas')
  await expect(enviar).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('indicador-fila')).toHaveClass(/text-errada-texto/)
  expect(quebrado.vezes).toBe(5)
  expect(await guardadasNoAparelho(page)).toBe(1)
  expect(await correcoes(page, provaId)).toHaveLength(1)
})
