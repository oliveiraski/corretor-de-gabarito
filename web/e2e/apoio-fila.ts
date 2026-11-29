import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { pasta, python, raiz } from './apoio-camera'

// apoio dos testes da fila guardada no aparelho (projetos offline e offline-camera)

export const SENHA = 'senha-boa-123'

// espera o service worker assumir a pagina, senao o reload offline cai no erro do navegador
export async function comServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready
    return !!navigator.serviceWorker.controller
  }, null, { timeout: 30_000 })
}

// cartao simulado do numero dado, todo certo com o gabarito
export function cartao(numero: number, gabarito: string, nome: string) {
  const jpg = join(pasta, `${nome}.jpg`)
  execFileSync(python, [join(raiz, 'ferramentas', 'foto_simulada.py'), String(numero), String(gabarito.length), '5', [...gabarito].join(','), jpg])
  return jpg
}

// folha branca, nao tem marca nenhuma pra achar
export function folhaBranca() {
  const png = join(pasta, 'folha-branca.png')
  if (!existsSync(png)) {
    execFileSync(python, ['-c', 'import sys, cv2, numpy as np; cv2.imwrite(sys.argv[1], np.full((1600, 1200, 3), 250, np.uint8))', png])
  }
  return png
}

// o que o servidor responde pra essa imagem, pra conferir a mensagem na tela
export async function mensagemDoServidor(page: Page, arquivo: string) {
  const r = await page.request.post('/api/ler', {
    multipart: { foto: { name: 'teste.jpg', mimeType: 'image/png', buffer: readFileSync(arquivo) } },
  })
  expect(r.status()).toBe(422)
  return (await r.json()).detail as string
}

// cartoes da prova por nome do aluno
export async function numeros(page: Page, provaId: number) {
  const cartoes = await (await page.request.get(`/api/provas/${provaId}/cartoes`)).json()
  const m: Record<string, number> = {}
  for (const c of cartoes as { numero: number; aluno: { nome: string } | null }[]) if (c.aluno) m[c.aluno.nome] = c.numero
  return m
}

export async function correcoes(page: Page, provaId: number) {
  const r = await page.request.get(`/api/provas/${provaId}/correcoes`)
  expect(r.ok()).toBeTruthy()
  return (await r.json()) as unknown[]
}

// conta os POST /api/ler que sairam da pagina e o que o servidor respondeu
export function contarLeituras(page: Page) {
  const n = { total: 0, respostas: [] as number[] }
  const ehLeitura = (r: { method(): string; url(): string }) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/ler'
  page.on('request', (r) => { if (ehLeitura(r)) n.total++ })
  page.on('response', (r) => { if (ehLeitura(r.request())) n.respostas.push(r.status()) })
  return n
}

// quantas fotos estao gravadas no indexeddb do aparelho
export function guardadasNoAparelho(page: Page) {
  return page.evaluate(() => new Promise<number>((ok, falha) => {
    const req = indexedDB.open('corretor-fila')
    req.onerror = () => falha(req.error)
    req.onsuccess = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('fotos')) { db.close(); ok(0); return }
      const c = db.transaction('fotos').objectStore('fotos').count()
      c.onsuccess = () => { db.close(); ok(c.result) }
      c.onerror = () => { db.close(); falha(c.error) }
    }
  }))
}

export async function entrar(page: Page, email: string) {
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('button', { name: 'Conta' })).toBeVisible()
}

export async function abrirPainel(page: Page) {
  await page.getByTestId('indicador-fila').click()
  const painel = page.getByTestId('painel-fila')
  await expect(painel).toBeVisible()
  return painel
}
