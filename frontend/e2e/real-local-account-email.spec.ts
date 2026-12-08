import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

// La vista de restablecimiento tiene el enlace de un solo uso en la URL.
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

test('un enlace enviado al buzón local permite iniciar sesión con la contraseña actualizada', async ({ page }) => {
  const email = process.env.SAFE_E2E_RECOVERY_EMAIL
  test.skip(!email, 'run backend/tests/e2e/run_collaborator_browser.py')

  await page.goto('/recuperar')
  await page.getByLabel('Correo electrónico', { exact: true }).fill(email!)
  const requested = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/auth/password/forgot') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Enviar enlace de recuperación' }).click()
  expect((await requested).status()).toBe(202)
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible()

  // El botón local se oculta en el build de producción, pero el backend de esta
  // ejecución local registra el envío real en su buzón temporal.
  const mail = await page.request.get('/api/v1/dev/correos/restablecimiento', { params: { correo: email! } })
  expect(mail.status()).toBe(200)
  const { ruta } = await mail.json() as { ruta: string }
  expect(typeof ruta === 'string' && ruta.startsWith('/reset-password?')).toBe(true)
  await page.goto(ruta)

  const newPassword = `SafeQA!${randomUUID()}`
  await page.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword)
  await page.getByLabel('Confirma la contraseña', { exact: true }).fill(newPassword)
  const changed = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/auth/password/reset') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
  expect((await changed).status()).toBe(204)
  await expect(page.getByRole('status')).toContainText('Ya puedes iniciar sesión')

  await page.goto('/login')
  await page.locator('#login-email').fill(email!)
  await page.locator('#login-password').fill(newPassword)
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
})
