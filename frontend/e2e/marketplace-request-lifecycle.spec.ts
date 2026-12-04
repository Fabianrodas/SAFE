import { expect, test, type Page } from '@playwright/test'

const collaboratorEmail = process.env.SAFE_E2E_COLLABORATOR_EMAIL
const collaboratorPassword = process.env.SAFE_E2E_COLLABORATOR_PASSWORD
const companyEmail = process.env.SAFE_E2E_COMPANY_EMAIL
const companyPassword = process.env.SAFE_E2E_COMPANY_PASSWORD
const lifecycleRequestId = process.env.SAFE_E2E_MARKETPLACE_LIFECYCLE_ID
const preReleaseCancelId = process.env.SAFE_E2E_MARKETPLACE_CANCEL_ID

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.locator('#login-password').fill(password)
  const response = page.waitForResponse((item) => item.url().includes('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await response).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\//)
}

function localAppointmentAfter(days: number) {
  const target = new Date()
  target.setDate(target.getDate() + days)
  const day = target.getDay() || 7
  const year = target.getFullYear()
  const month = String(target.getMonth() + 1).padStart(2, '0')
  const date = String(target.getDate()).padStart(2, '0')
  return { day, dateTime: `${year}-${month}-${date}T09:00` }
}

test('company and collaborator cancel, refund and reschedule through the real Marketplace workflow', async ({ browser, page }) => {
  test.skip(
    !collaboratorEmail || !collaboratorPassword || !companyEmail || !companyPassword
      || !lifecycleRequestId || !preReleaseCancelId,
    'run backend/tests/e2e/run_collaborator_browser.py',
  )

  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  const collaboratorContext = await browser.newContext()
  const collaboratorPage = await collaboratorContext.newPage()
  collaboratorPage.on('pageerror', (error) => pageErrors.push(error.message))
  await collaboratorPage.route('https://fonts.googleapis.com/**', (route) => route.abort())

  try {
    await login(page, companyEmail!, companyPassword!)

    await page.goto(`/app/marketplace/solicitudes/${preReleaseCancelId}`)
    await expect(page.getByText('Solicitud Marketplace', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar solicitud' }).click()
    await page.getByLabel('Motivo').fill('La empresa ya no necesita esta asesoría.')
    const cancelBeforeRelease = page.waitForResponse((response) =>
      response.url().endsWith(`/api/v1/marketplace/requests/${preReleaseCancelId}/cancel`),
    )
    await page.getByRole('button', { name: 'Confirmar cancelación' }).click()
    expect((await cancelBeforeRelease).status()).toBe(200)
    await expect(page.getByText('Cancelada', { exact: true })).toBeVisible()

    const cancelledBeforeReleaseResponse = await page.request.get(
      `/api/v1/marketplace/requests/${preReleaseCancelId}`,
    )
    expect(cancelledBeforeReleaseResponse.status()).toBe(200)
    const cancelledBeforeRelease = await cancelledBeforeReleaseResponse.json() as {
      estado: string
      pago: { estado: string } | null
    }
    expect(cancelledBeforeRelease.estado).toBe('CANCELADA')
    expect(cancelledBeforeRelease.pago?.estado).toBe('REEMBOLSADO')

    await login(collaboratorPage, collaboratorEmail!, collaboratorPassword!)
    await collaboratorPage.goto(`/app/solicitudes/${preReleaseCancelId}`)
    const cancelledRequest = collaboratorPage.getByRole('dialog')
    await expect(cancelledRequest).toContainText('Cancelada')
    await expect(cancelledRequest).toContainText('La empresa ya no necesita esta asesoría.')

    const schedule = localAppointmentAfter(14)
    const profileResponse = await collaboratorPage.request.get('/api/v1/collaborators/me/profile')
    expect(profileResponse.status()).toBe(200)
    const profile = await profileResponse.json() as { disponibilidad_version: number }
    const cookies = await collaboratorPage.context().cookies()
    const csrf = cookies.find((cookie) => cookie.name === 'safe_csrf')?.value ?? ''
    const scheduleResponse = await collaboratorPage.request.patch('/api/v1/collaborators/me/profile', {
      headers: { 'X-CSRF-Token': csrf },
      data: {
        modalidad_atencion: 'VIRTUAL',
        zona_horaria: 'America/Guayaquil',
        disponibilidad_version: profile.disponibilidad_version,
        horarios_disponibilidad: [{
          dia_semana: schedule.day,
          hora_inicio: '09:00',
          hora_fin: '11:00',
          modalidad: 'VIRTUAL',
        }],
      },
    })
    expect(scheduleResponse.status()).toBe(200)

    await page.goto(`/app/marketplace/solicitudes/${lifecycleRequestId}`)
    await expect(page.getByRole('button', { name: 'Proponer otro horario' })).toBeVisible()
    await page.getByRole('button', { name: 'Proponer otro horario' }).click()
    await page.getByLabel('Nueva fecha y hora').fill(schedule.dateTime)
    await page.getByLabel('Motivo del cambio').fill('La empresa necesita ajustar su agenda.')
    const proposalResponse = page.waitForResponse((response) =>
      response.url().endsWith(`/api/v1/marketplace/requests/${lifecycleRequestId}/reschedule`),
    )
    await page.getByRole('button', { name: 'Enviar propuesta' }).click()
    expect((await proposalResponse).status()).toBe(201)

    await collaboratorPage.goto(`/app/solicitudes/${lifecycleRequestId}`)
    const appointmentDetail = collaboratorPage.getByRole('dialog')
    await expect(appointmentDetail).toContainText('Propuesta de nuevo horario')
    const acceptProposal = collaboratorPage.waitForResponse((response) => {
      const url = new URL(response.url())
      return url.pathname.startsWith(`/api/v1/collaborators/me/requests/${lifecycleRequestId}/reschedule/`)
        && url.pathname.endsWith('/respond')
    })
    await appointmentDetail.getByRole('button', { name: 'Aceptar horario' }).click()
    expect((await acceptProposal).status()).toBe(200)

    await collaboratorPage.reload()
    await expect(appointmentDetail.getByRole('button', { name: 'Cancelar cita' })).toBeVisible()
    await appointmentDetail.getByRole('button', { name: 'Cancelar cita' }).click()
    const cancelAppointmentDialog = collaboratorPage.getByRole('dialog', { name: 'Cancelar cita' })
    await expect(cancelAppointmentDialog).toContainText('La empresa ya recibió tus datos de contacto')
    await cancelAppointmentDialog.getByLabel('Motivo').fill('No podré asistir en el horario acordado.')
    const cancelAppointment = collaboratorPage.waitForResponse((response) =>
      response.url().endsWith(`/api/v1/collaborators/me/requests/${lifecycleRequestId}/cancel`),
    )
    await cancelAppointmentDialog.getByRole('button', { name: 'Confirmar cancelación' }).click()
    expect((await cancelAppointment).status()).toBe(200)
    await expect(appointmentDetail).toContainText('No podré asistir en el horario acordado.')
    await expect(appointmentDetail.getByText('contacto@acme.example')).toBeVisible()

    await page.reload()
    await expect(page.getByText('Cancelada', { exact: true })).toBeVisible()
    const cancelledAppointmentResponse = await page.request.get(
      `/api/v1/marketplace/requests/${lifecycleRequestId}`,
    )
    expect(cancelledAppointmentResponse.status()).toBe(200)
    const cancelledAppointment = await cancelledAppointmentResponse.json() as {
      estado: string
      pago: { estado: string } | null
      cita: { estado: string } | null
      contacto_profesional: { correo: string | null } | null
    }
    expect(cancelledAppointment.estado).toBe('CANCELADA')
    expect(cancelledAppointment.cita?.estado).toBe('CANCELADA')
    expect(cancelledAppointment.pago?.estado).toBe('APROBADO')
    expect(cancelledAppointment.contacto_profesional).not.toBeNull()
    expect(pageErrors).toEqual([])
  } finally {
    await collaboratorContext.close()
  }
})
