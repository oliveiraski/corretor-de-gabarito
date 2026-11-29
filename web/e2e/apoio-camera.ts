import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'

// roda no projeto "camera" do playwright.config, com a camera falsa do chrome
export const raiz = resolve(import.meta.dirname, '..', '..')
export const pasta = process.env.E2E_PASTA as string
const telas = process.env.E2E_TELAS_CAMERA ?? join(pasta, 'telas-camera')
mkdirSync(telas, { recursive: true })
export const python = join(raiz, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')

export async function foto(page: Page, nome: string) {
  await page.screenshot({ path: join(telas, `${nome}.png`), fullPage: true })
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura, `rolagem lateral em ${nome}`).toBeLessThanOrEqual(page.viewportSize()!.width)
}

async function postar(page: Page, url: string, dados: unknown) {
  const r = await page.request.post(url, { data: dados })
  expect(r.ok(), `${url}: ${await r.text()}`).toBeTruthy()
  return r.json()
}

// conta, turma, 3 alunos e uma prova de 10 questoes. devolve a prova e o cartao da carla
export async function preparar(page: Page, gabarito: string) {
  await page.goto('/')
  const email = `ana${Date.now()}@escola.br`
  await postar(page, '/api/conta', { nome: 'Ana Professora', email, senha: 'senha-boa-123' })
  const turma = await postar(page, '/api/turmas', { nome: '9º ano B (tarde)' })
  await postar(page, `/api/turmas/${turma.id}/alunos`, { texto: 'Bruno Almeida\nCarla Souza\nDiego Martins' })
  const prova = await postar(page, `/api/turmas/${turma.id}/provas`, {
    titulo: 'Prova 1 de Ciências',
    k: 5,
    questoes: [...gabarito].map((c) => ({ corretas: c })),
  })
  const cartoes = await (await page.request.get(`/api/provas/${prova.id}/cartoes`)).json()
  const cartao = cartoes.find((c: { aluno: { nome: string } | null }) => c.aluno?.nome === 'Carla Souza')
  return { provaId: prova.id as number, numero: cartao.numero as number, email }
}
