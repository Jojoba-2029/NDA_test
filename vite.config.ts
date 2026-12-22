import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'
import { ledgerHandler } from './server/http.ts'
import { openLedger } from './server/ledger.ts'

function localApi(): Plugin {
  const setup = async (server: PreviewServer | ViteDevServer) => {
    const ledger = await openLedger(process.env.NDA_DB || './.data')
    server.httpServer?.once('close', () => void ledger.close())
    server.middlewares.use('/api', ledgerHandler(ledger))
  }
  return {
    name: 'nda-local',
    configureServer: setup,
    configurePreviewServer: setup,
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (mode === 'smoke' && (url || key))
    throw Error('Для браузерных тестов отключите Supabase и соберите локальный клиент')
  if ((url || key) && (!url?.startsWith('https://') || !key?.startsWith('sb_publishable_'))) {
    throw Error('Укажите HTTPS URL Supabase и ключ sb_publishable_…')
  }
  return {
    base: './',
    plugins: url ? [] : [localApi()],
    server: {
      cors: false,
      watch: { ignored: ['**/.data/**', '**/test-results/**'] },
      fs: {
        deny: ['.env', '.env.*', '**/.git/**', '**/.data/**', '**/test-results/**', '*.{crt,pem}'],
      },
    },
    preview: { cors: false },
  }
})
