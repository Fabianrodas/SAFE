import { expect, test } from '@playwright/test'

test('la recuperación abre el enlace del buzón local y completa el cambio de contraseña', async ({ page }) => {
  // El acceso al buzón local solo existe en builds de desarrollo (import.meta.env.DEV).
  test.skip(process.env.SAFE_PLAYWRIGHT_PRODUCTION === '1', 'el buzón local no se publica en el build de producción')
  const requests: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    requests.push(path)
    if (path.endsWith('/security/csrf-token')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ csrf_token: 'test-token' }),
      })
    }
    if (path.endsWith('/auth/password/forgot')) {
      return route.fulfill({ status: 202, contentType: 'application/json', body: '{"accepted":true}' })
    }
    if (path.endsWith('/dev/correos/restablecimiento')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ruta: '/reset-password?token=local-reset-token' }),
      })
    }
    if (path.endsWith('/auth/password/reset')) {
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/auth/me')) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Inicia sesión.' } }),
      })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })

  await page.goto('/recuperar')
  await page.getByLabel('Correo electrónico').fill('persona@safe.ec')
  await page.getByRole('button', { name: 'Enviar enlace de recuperación' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible()
  await expect(page.getByText(/en desarrollo puedes abrirlo en el buzón local/i)).toBeVisible()
  await page.getByRole('button', { name: 'Abrir enlace del buzón local' }).click()

  await expect(page).toHaveURL(/\/reset-password\?token=local-reset-token$/)
  await page.getByLabel('Nueva contraseña').fill('NuevaClaveSegura2026!')
  await page.getByLabel('Confirma la contraseña').fill('NuevaClaveSegura2026!')
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
  await expect(page.getByRole('status')).toContainText('Ya puedes iniciar sesión')
  expect(requests).toContain('/api/v1/dev/correos/restablecimiento')
  expect(requests).toContain('/api/v1/auth/password/reset')
})
