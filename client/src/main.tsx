import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { StatsDashboard } from './pages/stats/statsDashboard.tsx'
import { LanguageProvider } from './i18n/LanguageContext.tsx'

// Приватный дашборд метрик. Открывается ТОЛЬКО по этому секретному хэшу и нигде
// не линкуется. Смени строку на свою и никому не показывай.
// Пример: http://localhost:5173/#rs-metrics-2f9c1a
const STATS_HASH = '#rs-metrics-2f9c1a'

const isStatsRoute = window.location.hash === STATS_HASH

// Песочница модалки игрока на моках — только в `npm run dev`.
// import.meta.env.DEV в прод-сборке = false, и Vite выкидывает этот чанк целиком.
// http://localhost:5173/#modal-sandbox
const ModalSandbox = import.meta.env.DEV
  ? lazy(() => import('./dev/modalSandbox').then((m) => ({ default: m.ModalSandbox })))
  : null
const isSandboxRoute = ModalSandbox !== null && window.location.hash === '#modal-sandbox'

// Плашка демо-режима (мок-бэкенд в браузере) — тоже только в `npm run dev`.
const DemoToggle = import.meta.env.DEV
  ? lazy(() => import('./dev/demoToggle').then((m) => ({ default: m.DemoToggle })))
  : null

// Маршрут выбирается один раз при загрузке — при ручной смене хэша перезагружаем страницу
window.addEventListener('hashchange', () => window.location.reload())

const page = isStatsRoute
  ? <StatsDashboard />
  : isSandboxRoute && ModalSandbox
  ? <Suspense fallback={null}><ModalSandbox /></Suspense>
  : <App />

async function boot() {
  // Демо-режим: подменяем fetch ДО первого рендера, чтобы приложение сразу
  // получило мок-пользователя, моки комнат, папок и админки.
  // ?demo=1 в адресе — включить демо без кнопки (удобно для ссылок и скриншотов)
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('demo') === '1') {
    localStorage.setItem('rustscout_demo', '1')
  }
  if (import.meta.env.DEV && (await import('./dev/demo')).isDemoOn()) {
    const { installMockApi } = await import('./dev/mockApi')
    installMockApi()
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LanguageProvider>
        {page}
        {DemoToggle && <Suspense fallback={null}><DemoToggle /></Suspense>}
      </LanguageProvider>
    </StrictMode>,
  )
}

boot()
