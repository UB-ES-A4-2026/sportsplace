import { defineConfig, devices } from '@playwright/test';
import { loadTestEnvironment, repositoryRoot } from './environment.js';

const environment = loadTestEnvironment();
Object.assign(process.env, environment);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // Los casos de QA comparten semilla; no compiten por el mismo anuncio.
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  // resumen-ci.js: inestables y omitidos en el resumen del job de E2E (#389); fuera del CI no escribe nada.
  reporter: [['list'], ['html', { open: 'never' }], ['./resumen-ci.js']],
  globalSetup: './global-setup.js',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    // #412: el diseño de #372 anima la entrada de cada pantalla (p. ej. /entrar, 520 ms) y Playwright espera a que
    // el elemento esté quieto antes de cada clic. tokens.css ya reduce todas las animaciones y transiciones a
    // 0,01 ms con prefers-reduced-motion: así el E2E prueba la misma interfaz sin esperar a las animaciones.
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node backend/src/server.js',
      cwd: repositoryRoot,
      url: 'http://127.0.0.1:4300/api/health',
      env: { ...environment, HOST: '127.0.0.1', PORT: '4300' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // Se prueba el build de producción (lo que despliega Render) con `vite preview`, que reutiliza el proxy
      // `/api` de `server.proxy`. Con `vite dev` cada navegación cargaba cientos de módulos sin empaquetar y
      // StrictMode repetía cada carga: era la mayor parte del tiempo del E2E.
      command: 'npx vite build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
      cwd: `${repositoryRoot}frontend`,
      url: 'http://127.0.0.1:4173',
      env: { API_PROXY_TARGET: 'http://127.0.0.1:4300', VITE_USE_POLLING: 'false' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
