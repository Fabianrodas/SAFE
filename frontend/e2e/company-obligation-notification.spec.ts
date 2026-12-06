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

  await page.getByRole('button', { name: 'Notificaciones' }).click()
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
  expect(pageErrors).toEqual([])
})
