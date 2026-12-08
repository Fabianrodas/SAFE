import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COMPANY_EMAIL
const password = process.env.SAFE_E2E_COMPANY_PASSWORD
const notificationId = process.env.SAFE_E2E_OBLIGATION_NOTIFICATION_ID
const obligationId = process.env.SAFE_E2E_OBLIGATION_ID

test('company opens a tax-reminder notification at its obligation detail', async ({ page }) => {
  test.skip(!email || !password || !notificationId || !obligationId, 'run backend/tests/e2e/run_collaborator_browser.py')

  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto('/login')
  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)

  const bell = page.getByRole('button', { name: 'Notificaciones', exact: true })
  const before = await page.request.get('/api/v1/notifications')
  expect(before.status()).toBe(200)
  const initialCount = (await before.json() as { unread_count: number }).unread_count
  expect(initialCount).toBeGreaterThan(0)
  await expect(bell).toHaveText(String(initialCount))

  await bell.click()
  const panel = page.getByRole('menu')
  const reminder = panel.getByRole('button', { name: /^Vence pronto: Declaración de IVA/ })
  await expect(reminder).toBeVisible()
  const read = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/notifications/${notificationId}/read`),
  )
  await reminder.click()
  expect((await read).status()).toBe(200)
  await expect(page).toHaveURL(new RegExp(`/app/obligaciones/${obligationId}$`))
  await expect(page.getByRole('heading', { name: /Declaración de IVA/ })).toBeVisible()
  await expect(bell).toHaveText(initialCount > 1 ? String(initialCount - 1) : '')

  const after = await page.request.get('/api/v1/notifications')
  expect(after.status()).toBe(200)
  const inbox = await after.json() as { unread_count: number; items: Array<{ id: string; leida: boolean }> }
  expect(inbox.unread_count).toBe(initialCount - 1)
  expect(inbox.items.find((item) => item.id === notificationId)?.leida).toBe(true)
  expect(pageErrors).toEqual([])
})

const multiEmail = process.env.SAFE_E2E_MULTI_COMPANY_EMAIL
const noticeCompany = process.env.SAFE_E2E_MULTI_COMPANY_NOTICE_NAME
const activeCompany = process.env.SAFE_E2E_MULTI_COMPANY_ACTIVE_NAME
const multiObligationId = process.env.SAFE_E2E_MULTI_OBLIGATION_ID
const multiNotificationId = process.env.SAFE_E2E_MULTI_OBLIGATION_NOTIFICATION_ID

test('a notice from another owned company opens with that company active (SAFE-20)', async ({ page }) => {
  test.skip(
    !multiEmail || !password || !noticeCompany || !activeCompany || !multiObligationId || !multiNotificationId,
    'run backend/tests/e2e/run_collaborator_browser.py',
  )

  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto('/login')
  await page.locator('#login-email').fill(multiEmail!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)

  // Trabaja con la empresa B: el aviso pertenece a la empresa A.
  const switcher = page.getByRole('button', { name: new RegExp(`${noticeCompany}|${activeCompany}`) })
  await switcher.click()
  const activated = page.waitForResponse((response) => /\/api\/v1\/companies\/[^/]+\/activate$/.test(response.url()))
  await page.getByRole('menuitem', { name: new RegExp(activeCompany!) }).click()
  expect((await activated).status()).toBe(200)
  await expect(page.getByRole('button', { name: new RegExp(activeCompany!) })).toBeVisible()

  await page.getByRole('button', { name: 'Notificaciones' }).click()
  const reminder = page.getByRole('menu').getByRole('button', { name: /^Vence pronto: Declaración de IVA/ })
  await expect(reminder).toBeVisible()
  const read = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/notifications/${multiNotificationId}/read`),
  )
  await reminder.click()
  expect((await read).status()).toBe(200)

  await expect(page).toHaveURL(new RegExp(`/app/obligaciones/${multiObligationId}$`))
  await expect(page.getByRole('heading', { name: /Declaración de IVA/ })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(noticeCompany!) })).toBeVisible()
  expect(pageErrors).toEqual([])
})
