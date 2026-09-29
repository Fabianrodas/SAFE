import { expect, test } from '@playwright/test'

test('la página de planes presenta precios y límites del catálogo del backend', async ({ page }) => {
  const runtimeErrors: string[] = []
  const planRequests: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/public/plans') planRequests.push(request.url())
  })
  const plansResponse = page.waitForResponse('**/api/v1/public/plans')
  await page.goto('/planes')
  const response = await plansResponse
  expect(response.status()).toBe(200)

  await expect(page.getByRole('heading', { name: 'Plan Esencial' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Plan Crecimiento' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Plan Corporativo' })).toBeVisible()
  await expect(page.getByText('1 empresa', { exact: true })).toBeVisible()
  await expect(page.getByText('3 empresas', { exact: true })).toBeVisible()
  await expect(page.getByText('10 empresas', { exact: true })).toBeVisible()
  await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Plan Esencial' }) })).toContainText('$29 /mes')
  await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Plan Crecimiento' }) })).toContainText('$59 /mes')
  await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Plan Corporativo' }) })).toContainText('$119 /mes')
  expect(planRequests).toHaveLength(1)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Plan Esencial' })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})

test('el catálogo informa un fallo recuperable sin presentar precios estáticos', async ({ page }) => {
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await page.route('**/api/v1/public/plans', (route) =>
    route.fulfill({ status: 503, json: { error: { code: 'CATALOG_UNAVAILABLE' } } }),
  )
  await page.goto('/planes')

  await expect(page.getByRole('status').getByText(/No pudimos cargar los planes/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Plan Esencial' })).toHaveCount(0)
  expect(runtimeErrors).toEqual([])
})
