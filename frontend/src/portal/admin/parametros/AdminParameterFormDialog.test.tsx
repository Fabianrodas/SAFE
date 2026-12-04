import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AdminData } from '@/portal/admin/types'
import { AdminParameterFormDialog } from './AdminParameterFormDialog'
import { parameterGroups } from './schemas'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const ruleSchema = parameterGroups.flatMap((group) => group.entities)
  .find((schema) => schema.id === 'obligationRules')!

describe('AdminParameterFormDialog', () => {
  it('shows a localized company-size label while preserving the API value', () => {
    render(
      <AdminParameterFormDialog
        open
        onClose={vi.fn()}
        schema={ruleSchema}
        record={{ id: 'rule-1', tamano_empresa: 'PEQUENA' }}
        data={{
          industryClusters: [],
          economicActivities: [],
          corporateStructures: [],
          taxpayerTypes: [],
          obligations: [],
          norms: [],
        } as unknown as AdminData}
        onSave={vi.fn()}
      />,
    )

    expect(screen.getByRole('option', { name: 'Pequeña empresa' })).toHaveValue('PEQUENA')
    expect(screen.getByLabelText('Tamaño de empresa')).toHaveValue('PEQUENA')
  })

  it('preserves Sí, No and Cualquiera when editing rule applicability', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(
      <AdminParameterFormDialog
        open
        onClose={vi.fn()}
        schema={ruleSchema}
        record={{
          id: 'rule-tristate',
          obligacion_id: 'obligation-1',
          nombre: 'Regla aplicable',
          vigente_desde: '2027-01-01',
          requiere_contabilidad: null,
          requiere_declaracion_impuestos: false,
          requiere_agente_retencion: true,
          activo: true,
        }}
        data={{
          norms: [],
          obligations: [{ id: 'obligation-1', nombre: 'Obligación de prueba' }],
          taxpayerTypes: [],
          corporateStructures: [],
          economicActivities: [],
          industryClusters: [],
        } as unknown as AdminData}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog')
    const accounting = within(dialog).getByRole('combobox', { name: 'Requiere contabilidad' })
    const taxes = within(dialog).getByRole('combobox', { name: 'Requiere declaración de impuestos' })
    const withholding = within(dialog).getByRole('combobox', { name: 'Requiere agente de retención' })
    expect(accounting).toHaveValue('')
    expect(within(accounting).getByRole('option', { name: 'Cualquiera' })).toBeInTheDocument()
    expect(taxes).toHaveValue('false')
    expect(withholding).toHaveValue('true')

    await user.selectOptions(accounting, 'false')
    await user.selectOptions(withholding, '')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      requiere_contabilidad: false,
      requiere_declaracion_impuestos: false,
      requiere_agente_retencion: null,
    }))
  })
})
