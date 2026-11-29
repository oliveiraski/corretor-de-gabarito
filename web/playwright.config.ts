import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

// banco e fotos numa pasta temporaria. os workers herdam a mesma pasta pelo env
if (!process.env.E2E_PASTA) process.env.E2E_PASTA = mkdtempSync(join(tmpdir(), 'corretor-e2e-'))
const pasta = process.env.E2E_PASTA
const python = process.platform === 'win32' ? '.venv\\Scripts\\python.exe' : '.venv/bin/python'

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:18420',
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    locale: 'pt-BR',
    testIdAttribute: 'data-teste',
  },
  projects: [
    // service worker bloqueado nos testes antigos pra nao mudar o comportamento deles
    { name: 'geral', testIgnore: [/camera.*\.spec/, /offline.*\.spec/], use: { serviceWorkers: 'block' } },
    {
      // camera falsa do chrome lendo um y4m que o proprio teste grava antes de abrir a tela
      name: 'camera',
      testMatch: /camera.*\.spec/,
      testIgnore: /offline-camera/,
      use: {
        serviceWorkers: 'block',
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            `--use-file-for-fake-video-capture=${join(pasta, 'camera.y4m')}`,
          ],
        },
      },
    },
    // fila guardada no aparelho e casca sem internet, com o service worker ligado
    { name: 'offline', testMatch: /offline.*\.spec/, testIgnore: /offline-camera/, use: { serviceWorkers: 'allow' } },
    {
      // as duas coisas juntas: camera falsa e service worker ligado
      name: 'offline-camera',
      testMatch: /offline-camera.*\.spec/,
      use: {
        serviceWorkers: 'allow',
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            `--use-file-for-fake-video-capture=${join(pasta, 'camera-offline.y4m')}`,
          ],
        },
      },
    },
  ],
  webServer: {
    // a api serve o web/dist, entao roda o build antes
    command: `${python} -m uvicorn app.main:app --host 127.0.0.1 --port 18420`,
    cwd: '..',
    url: 'http://127.0.0.1:18420/api/saude',
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: 'sqlite:///' + join(pasta, 'e2e.db').split('\\').join('/'),
      PASTA_FOTOS: join(pasta, 'fotos'),
    },
  },
})
