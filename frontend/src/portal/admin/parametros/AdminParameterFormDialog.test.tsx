import { render, screen } from '@testing-library/react'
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
})
