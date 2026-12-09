import { expect, test, type Page } from '@playwright/test'

const email = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const password = process.env.SAFE_E2E_COLLABORATOR_PASSWORD
const acceptedRequestId = process.env.SAFE_E2E_ACCEPT_REQUEST_ID
const rejectedRequestId = process.env.SAFE_E2E_REJECT_REQUEST_ID

async function findPendingSlot(page: Page, time: string) {
  const pending = page.getByRole('region', { name: /^Solicitudes pendientes/ })
  await expect(pending.locator('article').first()).toBeVisible()
  const slot = pending.locator('article').filter({ hasText: time })
  const next = pending.getByRole('button', { name: 'Ir a la página siguiente' })

  if ((await slot.count()) === 0 && (await next.count()) !== 0 && await next.isEnabled()) {
    await next.click()
  }

  await expect(slot).toHaveCount(1)
  return slot
}

test('accept and reject persist through the API with recoverable errors and one refund', async ({ page }) => {
  test.skip(
    !email || !password || !acceptedRequestId || !rejectedRequestId,
    'run backend/tests/e2e/run_collaborator_browser.py',
  )

  const pageErrors: string[] = []
  const actionStatuses: number[] = []
  let rejectedConflictInjected = false
  let acceptCalls = 0
  let rejectCalls = 0
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route(`**/api/v1/collaborators/me/requests/${acceptedRequestId}/accept`, async (route) => {
    acceptCalls += 1
    await route.continue()
  })
  await page.route(`**/api/v1/collaborators/me/requests/${rejectedRequestId}/reject`, async (route) => {
    rejectCalls += 1
    if (!rejectedConflictInjected) {
      rejectedConflictInjected = true
      await route.fulfill({
        status: 409,
        json: { error: { code: 'COLLABORATOR_REQUEST_SLOT_UNAVAILABLE', message: 'El horario cambió. Revisa el motivo e inténtalo otra vez.' } },
      })
      return
    }
    await route.continue()
  })
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/collaborators/me/requests/')) actionStatuses.push(response.status())
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\//)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()
  await page.waitForLoadState('networkidle')

  // Los turnos 09:00 y 10:00 del lunes necesitan disponibilidad. Antes la creaba de
  // forma implícita collaborator-availability.spec (que corre antes en la suite);
  // se prepara aquí para que el spec no dependa del orden (PROD-19).
  const profile = await page.request.get('/api/v1/collaborators/me/profile')
  expect(profile.status()).toBe(200)
  const current = await profile.json() as {
    disponibilidad_version: number
    horarios_disponibilidad: Array<{ dia_semana: number }>
  }
  if (!current.horarios_disponibilidad.some((slot) => slot.dia_semana === 1)) {
    const cookies = await page.context().cookies()
    const csrf = cookies.find((cookie) => cookie.name === 'safe_csrf')?.value ?? ''
    const seeded = await page.request.patch('/api/v1/collaborators/me/profile', {
      headers: { 'X-CSRF-Token': csrf },
      data: {
        disponibilidad_version: current.disponibilidad_version,
        horarios_disponibilidad: [
          { dia_semana: 1, hora_inicio: '09:00', hora_fin: '10:00', modalidad: null },
          { dia_semana: 1, hora_inicio: '10:00', hora_fin: '11:00', modalidad: null },
        ],
      },
    })
    expect(seeded.status()).toBe(200)
  }

  await page.goto('/app/solicitudes')
  const acceptedCard = await findPendingSlot(page, '09:00')
  await acceptedCard.getByRole('button', { name: 'Aceptar solicitud' }).click()
  const acceptDialog = page.getByRole('dialog', { name: 'Aceptar solicitud' })
  await expect(acceptDialog).toContainText('09:00')
  const acceptResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/requests/${acceptedRequestId}/accept`),
  )
  await acceptDialog.getByRole('button', { name: 'Confirmar' }).click()
  expect((await acceptResponse).status()).toBe(200)
  await expect(page.getByRole('dialog')).toContainText('La empresa ya puede ver tus datos de contacto')
  expect(acceptCalls).toBe(1)
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await page.waitForLoadState('networkidle')

  await page.goto(`/app/solicitudes/${acceptedRequestId}`)
  const releasedDetail = page.getByRole('dialog')
  await expect(releasedDetail.getByText('contacto@acme.example')).toBeVisible()
  await expect(releasedDetail.getByRole('heading', { name: 'Contacto liberado' })).toBeVisible()
  await expect(releasedDetail.getByText('Confirmada', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('dialog').getByText('contacto@acme.example')).toBeVisible()

  await page.goto('/app/solicitudes')
  const rejectedCard = await findPendingSlot(page, '10:00')
  await rejectedCard.getByRole('button', { name: 'Rechazar solicitud' }).click()
  const rejectDialog = page.getByRole('dialog', { name: 'Rechazar solicitud' })
  const reason = 'No puedo atender durante ese horario.'
  await rejectDialog.getByRole('textbox', { name: /Motivo de rechazo/ }).fill(reason)
  const conflictResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/requests/${rejectedRequestId}/reject`),
  )
  await rejectDialog.getByRole('button', { name: 'Confirmar' }).click()
  expect((await conflictResponse).status()).toBe(409)
  await expect(rejectDialog.getByRole('alert')).toContainText('El horario cambió.')
  await expect(rejectDialog.getByRole('textbox', { name: /Motivo de rechazo/ })).toHaveValue(reason)

  const rejectResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/requests/${rejectedRequestId}/reject`),
  )
  await rejectDialog.getByRole('button', { name: 'Confirmar' }).click()
  expect((await rejectResponse).status()).toBe(200)
  await expect(page.getByRole('dialog', { name: 'Rechazar solicitud' })).toHaveCount(0)
  expect(rejectCalls).toBe(2)
  await page.waitForLoadState('networkidle')

  await page.goto(`/app/solicitudes/${rejectedRequestId}`)
  const rejectedDetail = page.getByRole('dialog')
  await expect(rejectedDetail).toContainText('Rechazada')
  await expect(rejectedDetail).toContainText(reason)
  await expect(rejectedDetail.getByText('contacto@acme.example')).toHaveCount(0)
  expect(actionStatuses).toContain(409)
  expect(actionStatuses.filter((status) => status === 200).length).toBeGreaterThanOrEqual(4)
  expect(pageErrors).toEqual([])
})
