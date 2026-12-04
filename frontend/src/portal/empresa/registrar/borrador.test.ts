import { beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_DRAFT } from './wizard'
import {
  borrarBorradorRegistroEmpresa,
  claveBorradorRegistroEmpresa,
  guardarBorradorRegistroEmpresa,
  leerBorradorRegistroEmpresa,
} from './borrador'

describe('borrador temporal del registro de empresa', () => {
  beforeEach(() => sessionStorage.clear())

  it('guarda por cuenta y pestaña, recupera el paso y excluye identificadores personales', () => {
    const draft = {
      ...EMPTY_DRAFT,
      nombre: 'Andes Contables',
      ruc: '1790012345001',
      representante: { nombre: 'Ana Andrade', cedula: '1712345678' },
    }
    guardarBorradorRegistroEmpresa('empresa-1', draft, 3, 'estructura-1', 1_000)

    const raw = sessionStorage.getItem(claveBorradorRegistroEmpresa('empresa-1'))
    expect(raw).not.toContain('1790012345001')
    expect(raw).not.toContain('1712345678')
    expect(localStorage.length).toBe(0)
    expect(leerBorradorRegistroEmpresa('empresa-1', 1_001)).toMatchObject({
      step: 3,
      structureId: 'estructura-1',
      draft: { nombre: 'Andes Contables', ruc: '', representante: { nombre: 'Ana Andrade', cedula: '' } },
    })
    expect(leerBorradorRegistroEmpresa('empresa-2', 1_001)).toBeNull()
  })

  it('descarta entradas expiradas o dañadas sin interrumpir el registro', () => {
    guardarBorradorRegistroEmpresa('empresa-1', { ...EMPTY_DRAFT, nombre: 'Andes' }, 1, '', 1_000)
    expect(leerBorradorRegistroEmpresa('empresa-1', 1_000 + 24 * 60 * 60 * 1000 + 1)).toBeNull()
    expect(sessionStorage.getItem(claveBorradorRegistroEmpresa('empresa-1'))).toBeNull()

    sessionStorage.setItem(claveBorradorRegistroEmpresa('empresa-2'), '{inválido')
    expect(leerBorradorRegistroEmpresa('empresa-2', 1_001)).toBeNull()
    expect(sessionStorage.getItem(claveBorradorRegistroEmpresa('empresa-2'))).toBeNull()
  })

  it('no crea un borrador si los únicos datos ingresados son identificadores excluidos por privacidad', () => {
    guardarBorradorRegistroEmpresa('empresa-1', {
      ...EMPTY_DRAFT,
      ruc: '1790012345001',
      representante: { nombre: '', cedula: '1712345678' },
    }, 1, '', 1_000)

    expect(leerBorradorRegistroEmpresa('empresa-1', 1_001)).toBeNull()
    expect(sessionStorage.getItem(claveBorradorRegistroEmpresa('empresa-1'))).toBeNull()
  })

  it('solo limpia el borrador de la cuenta que completó o descartó su registro', () => {
    guardarBorradorRegistroEmpresa('empresa-1', { ...EMPTY_DRAFT, nombre: 'Uno' }, 1, '', 1_000)
    guardarBorradorRegistroEmpresa('empresa-2', { ...EMPTY_DRAFT, nombre: 'Dos' }, 2, '', 1_000)

    borrarBorradorRegistroEmpresa('empresa-1')

    expect(leerBorradorRegistroEmpresa('empresa-1', 1_001)).toBeNull()
    expect(leerBorradorRegistroEmpresa('empresa-2', 1_001)?.draft.nombre).toBe('Dos')
  })

  it('migra borradores de la versión anterior y conserva el paso sin datos de ventas', () => {
    const previousDraft = structuredClone(EMPTY_DRAFT) as Record<string, unknown>
    const general = previousDraft.general as Record<string, unknown>
    delete general.ventasAnuales
    delete general.periodoVentasAnuales
    sessionStorage.setItem(claveBorradorRegistroEmpresa('empresa-antigua'), JSON.stringify({
      version: 1,
      draft: { ...previousDraft, nombre: 'Empresa anterior' },
      step: 2,
      structureId: 'estructura-antigua',
      savedAt: 1_000,
    }))

    expect(leerBorradorRegistroEmpresa('empresa-antigua', 1_001)).toMatchObject({
      step: 2,
      structureId: 'estructura-antigua',
      draft: {
        nombre: 'Empresa anterior',
        general: { ventasAnuales: '', periodoVentasAnuales: '' },
      },
    })
  })
})
