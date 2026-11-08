import { createHmac } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

// PROD-17: barrido de todas las rutas por perfil contra el backend real con
// datos sembrados por backend/tests/e2e/run_collaborator_browser.py.
// Cada ruta debe renderizar sin errores de página/consola ni respuestas 5xx, y
// un perfil no debe poder abrir pantallas de otro.

const company = { email: process.env.SAFE_E2E_COMPANY_EMAIL, password: process.env.SAFE_E2E_COMPANY_PASSWORD }
const collaborator = { email: process.env.SAFE_E2E_COLLABORATOR_EMAIL, password: process.env.SAFE_E2E_COLLABORATOR_PASSWORD }
const admin = {
  email: process.env.SAFE_E2E_MANAGEMENT_ADMIN_EMAIL,
  password: process.env.SAFE_E2E_MANAGEMENT_ADMIN_PASSWORD,
  secret: process.env.SAFE_E2E_MANAGEMENT_ADMIN_TOTP_SECRET,
}

const PUBLIC_ROUTES = ['/', '/acerca', '/como-funciona', '/planes', '/contacto', '/privacidad', '/terminos', '/trabaja-con-safe', '/postulacion', '/login', '/signup', '/recuperar']
const COMPANY_ROUTES = [
  '/app/dashboard', '/app/empresa', '/app/empresa/editar', '/app/financiero', '/app/financiero/nuevo',
  '/app/financiero/comparar', '/app/indicadores', '/app/indicadores/principales', '/app/indicadores/todos',
  '/app/indicadores/comparar', '/app/obligaciones', '/app/simulador', '/app/alertas', '/app/marketplace',
  '/app/marketplace/solicitudes', '/app/plan', '/app/plan/cambiar', '/app/plan/suscripcion',
  '/app/plan/historial-pagos', '/app/plan/metodos-pago', '/app/notificaciones', '/app/configuracion',
  '/app/configuracion/cuenta', '/app/tutoriales',
]
const COLLABORATOR_ROUTES = [
  '/app/dashboard', '/app/perfil', '/app/perfil/editar', '/app/perfil/vista-previa', '/app/perfil/resenas',
  '/app/solicitudes', '/app/notificaciones', '/app/configuracion', '/app/configuracion/cuenta', '/app/tutoriales',
]
const ADMIN_ROUTES = [
  '/app/dashboard', '/app/admin/usuarios', '/app/admin/usuarios?tab=collaborators',
  '/app/admin/usuarios?tab=applications', '/app/admin/usuarios?tab=deletions', '/app/admin/usuarios?tab=tour',
  '/app/admin/parametros', '/app/admin/planes-permisos', '/app/admin/alertas-contenido',
  '/app/admin/incidencias-auditoria', '/app/admin/alertas-seguridad', '/app/configuracion',
  '/app/configuracion/cuenta', '/app/tutoriales',
]

type Problems = { pageErrors: string[]; consoleErrors: string[]; serverErrors: string[] }

// Hosts externos vistos durante el barrido (evidencia de dependencias de terceros).
export const thirdPartyHosts = new Set<string>()

async function watch(page: Page): Promise<Problems> {
  const problems: Problems = { pageErrors: [], consoleErrors: [], serverErrors: [] }
  // Terceros (fuentes, fotos de relleno, mapas) no deben decidir si la app carga:
  // se bloquean para que el barrido mida solo SAFE y se registran como evidencia.
  await page.route(/^https?:\/\/(?!localhost[:/])/, async (route) => {
    thirdPartyHosts.add(new URL(route.request().url()).host)
    await route.abort()
  })
  page.on('pageerror', (error) => problems.pageErrors.push(`${page.url()} ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // Los 4xx esperados (sesión anónima, rutas protegidas) los registra el navegador
    // como "Failed to load resource"; se validan aparte por código de estado.
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return
    if (text.includes('net::ERR_FAILED')) return
    problems.consoleErrors.push(`${page.url()} ${text}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 500) {
      problems.serverErrors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
    }
  })
  return problems
}

function expectClean(problems: Problems) {
  expect(problems.pageErrors, 'errores de página').toEqual([])
  expect(problems.consoleErrors, 'errores de consola').toEqual([])
  expect(problems.serverErrors, 'respuestas 5xx').toEqual([])
}

async function visit(page: Page, route: string, landmark: 'main' | 'body') {
  await page.goto(route, { waitUntil: 'networkidle' })
  const expected = route.split('?')[0]
  expect(new URL(page.url()).pathname, `${route} no debe redirigir`).toBe(expected)
  const container = page.locator(landmark).first()
  await expect(container.locator('h1, h2').first(), `${route} sin encabezado visible`).toBeVisible()
  await expect(page.getByText('Ocurrió un error inesperado')).toHaveCount(0)
}

async function expectRedirectedToDashboard(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'networkidle' })
  expect(new URL(page.url()).pathname, `${route} debe estar bloqueada para este perfil`).toBe('/app/dashboard')
}

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(/\/app\//)
}

function base32Bytes(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let accumulator = 0
  const bytes: number[] = []
  for (const character of value.replace(/=+$/g, '').toUpperCase()) {
    accumulator = (accumulator << 5) | alphabet.indexOf(character)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((accumulator >> bits) & 0xff)
      accumulator &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}

function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', base32Bytes(secret)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const code = ((digest[offset]! & 0x7f) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!
  return String(code % 1_000_000).padStart(6, '0')
}

async function nextStep(previous: number): Promise<number> {
  const now = () => Math.floor(Date.now() / 30_000)
  while (now() <= previous) await new Promise((resolve) => setTimeout(resolve, 200))
  return now()
}

test.afterAll(() => {
  if (thirdPartyHosts.size) console.log(`Hosts de terceros bloqueados: ${[...thirdPartyHosts].sort().join(', ')}`)
})

test.describe('PROD-17 barrido multi-perfil', () => {
  test('rutas públicas y rutas desconocidas', async ({ page }) => {
    const problems = await watch(page)
    for (const route of PUBLIC_ROUTES) await visit(page, route, 'body')
    await page.goto('/no-existe', { waitUntil: 'networkidle' })
    expect(new URL(page.url()).pathname).toBe('/')
    await page.goto('/app/dashboard', { waitUntil: 'networkidle' })
    expect(new URL(page.url()).pathname, 'el portal exige sesión').toBe('/login')
    expectClean(problems)
  })

  test('Empresa recorre su portal y no accede a otros perfiles', async ({ page }) => {
    test.skip(!company.email || !company.password, 'run backend/tests/e2e/run_collaborator_browser.py')
    test.setTimeout(180_000)
    const problems = await watch(page)
    await login(page, company.email!, company.password!)
    for (const route of COMPANY_ROUTES) await visit(page, route, 'main')
    for (const route of ['/app/perfil', '/app/solicitudes', '/app/admin/usuarios', '/app/admin/parametros']) {
      await expectRedirectedToDashboard(page, route)
    }
    const adminApi = await page.request.get('/api/v1/admin/management/users')
    expect(adminApi.status()).toBe(403)
    const collaboratorApi = await page.request.get('/api/v1/collaborators/me/profile')
    expect([403, 404]).toContain(collaboratorApi.status())
    await page.goto('/app/no-existe', { waitUntil: 'networkidle' })
    expect(new URL(page.url()).pathname).toBe('/app/dashboard')
    expectClean(problems)
  })

  test('Colaborador recorre su portal y no accede a otros perfiles', async ({ page }) => {
    test.skip(!collaborator.email || !collaborator.password, 'run backend/tests/e2e/run_collaborator_browser.py')
    test.setTimeout(120_000)
    const problems = await watch(page)
    await login(page, collaborator.email!, collaborator.password!)
    for (const route of COLLABORATOR_ROUTES) await visit(page, route, 'main')
    for (const route of ['/app/financiero', '/app/empresa', '/app/plan', '/app/admin/usuarios']) {
      await expectRedirectedToDashboard(page, route)
    }
    expect((await page.request.get('/api/v1/admin/management/users')).status()).toBe(403)
    expect((await page.request.get('/api/v1/me/financial-records')).status()).toBe(403)
    expectClean(problems)
  })

  test('Admin con MFA recorre el panel y no accede a portales de cliente', async ({ page }) => {
    test.skip(!admin.email || !admin.password || !admin.secret, 'run backend/tests/e2e/run_collaborator_browser.py')
    test.setTimeout(150_000)
    const problems = await watch(page)
    await page.goto('/login')
    await page.getByLabel('Correo electrónico').fill(admin.email!)
    await page.locator('#login-password').fill(admin.password!)
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.locator('#login-mfa-code')).toBeVisible()
    const step = await nextStep(Math.floor(Date.now() / 30_000))
    await page.locator('#login-mfa-code').fill(totp(admin.secret!, step))
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await page.waitForURL(/\/app\//)
    for (const route of ADMIN_ROUTES) await visit(page, route, 'main')
    for (const route of ['/app/financiero', '/app/perfil', '/app/plan']) {
      await expectRedirectedToDashboard(page, route)
    }
    expect((await page.request.get('/api/v1/me/financial-records')).status()).toBe(403)
    expectClean(problems)
  })

  test('vista móvil de rutas clave sin desborde horizontal', async ({ page }) => {
    test.skip(!company.email || !company.password, 'run backend/tests/e2e/run_collaborator_browser.py')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 390, height: 844 })
    const problems = await watch(page)
    const overflow = async (route: string) => {
      const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(width, `${route} desborda ${width}px en móvil`).toBeLessThanOrEqual(1)
    }
    for (const route of ['/', '/planes', '/login']) {
      await visit(page, route, 'body')
      await overflow(route)
    }
    await login(page, company.email!, company.password!)
    for (const route of ['/app/dashboard', '/app/financiero', '/app/marketplace', '/app/configuracion']) {
      await visit(page, route, 'main')
      await overflow(route)
    }
    expectClean(problems)
  })
})
