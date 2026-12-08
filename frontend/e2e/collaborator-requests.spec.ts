import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD
const pendingRequestId = process.env.SAFE_E2E_PENDING_REQUEST_ID
const releasedRequestId = process.env.SAFE_E2E_RELEASED_REQUEST_ID

test('requests stay private before release and the owned deep link survives refresh', async ({ page }) => {
  test.skip(!email || !password || !pendingRequestId || !releasedRequestId, 'run backend/tests/e2e/run_collaborator_browser.py')

  const pageErrors: string[] = []
  let failFirstList = true
  let listCalls = 0
  const listStatuses: number[] = []
  let pendingDetailCalls = 0
  const detailStatuses: number[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/collaborators/me/requests**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/requests')) {
      listCalls += 1
      if (failFirstList) {
        failFirstList = false
        await route.fulfill({
          status: 503,
          json: { error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Prueba de error recuperable.' } },
        })
        return
      }
    } else if (url.pathname.endsWith(`/requests/${pendingRequestId}`)) {
      pendingDetailCalls += 1
    }
    await route.continue()
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.pathname.endsWith('/api/v1/collaborators/me/requests')) {
      listStatuses.push(response.status())
    }
    if (response.url().includes('/api/v1/collaborators/me/requests/')) detailStatuses.push(response.status())
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)

  await page.goto('/app/solicitudes')
  await expect(page.getByRole('alert')).toContainText('Prueba de error recuperable.')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  const pendingList = page.getByRole('region', { name: 'Solicitudes pendientes' })
  await expect(pendingList.getByRole('heading', { name: 'Solicitudes pendientes' })).toBeVisible()
  await expect(pendingList.getByText('Diagnóstico financiero').first()).toBeVisible()
  await expect(pendingList.getByText('Acme').first()).toBeVisible()
  await expect(page.getByText('contacto@acme.example')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Aceptar solicitud' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rechazar solicitud' }).first()).toBeVisible()

  const pendingDetail = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/collaborators/me/requests/${pendingRequestId}`),
  )
  const legacyPendingCard = pendingList.locator('article').filter({ hasText: '09:30' })
  // El panel muestra 3 pendientes por página, las más recientes primero. En la suite completa otros
  // specs crean solicitudes para el mismo colaborador y la de las 09:30 puede quedar en otra página.
  const nextPage = pendingList.getByRole('button', { name: 'Ir a la página siguiente' })
  await expect(pendingList.locator('article').first()).toBeVisible()
  for (let step = 0; step < 10 && (await legacyPendingCard.count()) === 0; step += 1) {
    // Sin paginador (una sola página) o en la última página no hay más dónde buscar.
    if ((await nextPage.count()) === 0 || (await nextPage.isDisabled())) break
    await nextPage.click()
  }
  await legacyPendingCard.getByRole('button', { name: 'Ver detalles' }).click()
  expect((await pendingDetail).status()).toBe(200)
  await expect(page.getByRole('dialog')).toContainText('Browser SAFE S6-07 pendiente')
  await expect(page.getByRole('dialog').getByText('Contacto liberado')).toHaveCount(0)
  await expect(page.getByRole('dialog').getByText('contacto@acme.example')).toHaveCount(0)
  await expect(page.getByRole('dialog').getByText('RUC')).toHaveCount(0)

  await page.goto(`/app/solicitudes/${releasedRequestId}`)
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Contacto liberado' })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('contacto@acme.example')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('link', { name: /Abrir enlace de reunión/ })).toHaveAttribute(
    'href',
    'https://meet.example/s6-07-session',
  )
  await expect(page.getByRole('dialog').getByText('Sala SAFE S6-07')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('dialog').getByText('contacto@acme.example')).toBeVisible()

  expect(listCalls).toBeGreaterThanOrEqual(4)
  expect(listStatuses[0]).toBe(503)
  expect(listStatuses.slice(1).every((status) => status === 200)).toBe(true)
  expect(pendingDetailCalls).toBe(1)
  expect(detailStatuses).toEqual([200, 200, 200])
  expect(pageErrors).toEqual([])
})
