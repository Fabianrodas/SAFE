import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it } from 'vitest'
import { empresaRoutes } from './empresa'

it('lleva los enlaces guardados de Caja al dashboard mientras está oculta', () => {
  render(
    <MemoryRouter initialEntries={['/app/caja']}>
      <Routes>
        <Route path="/app">
          <Route path="dashboard" element={<p>Dashboard</p>} />
          {empresaRoutes}
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByText('Dashboard')).toBeInTheDocument()
})
