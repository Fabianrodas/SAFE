import { useState, type PropsWithChildren } from 'react'
import type { DraftValues } from './postulacionDraftStore'
import { PostulacionDraftContext } from './postulacionDraftStore'

const INITIAL_DRAFT: DraftValues = {
  nombres: '',
  apellidos: '',
  correo: '',
  telefono: '',
  pais: 'Ecuador',
  ciudad: '',
  area_especializacion: 'Contabilidad y tributación',
  especialidad_principal: '',
  trabajo_actual: '',
  numero_licencia: '',
  entidad_emisora: '',
  como_llego_safe: 'Referido',
  descripcion_profesional: '',
  modalidad_atencion: 'AMBAS',
  tarifa_referencial: '',
  dias_disponibles: [1, 2, 3, 4, 5],
  hora_inicio_referencial: '09:00',
  hora_fin_referencial: '17:00',
  acepta_validacion: false,
  acepta_terminos: false,
  cv: null,
  credencial: null,
  foto: null,
}

function createInitialDraft(): DraftValues {
  return { ...INITIAL_DRAFT, dias_disponibles: [...INITIAL_DRAFT.dias_disponibles] }
}

export function PostulacionDraftProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState<DraftValues>(createInitialDraft)
  const [paso, setPaso] = useState(0)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  function update<K extends keyof DraftValues>(field: K, value: DraftValues[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function updateDays(day: number, checked: boolean) {
    setDraft((current) => ({
      ...current,
      dias_disponibles: checked
        ? [...new Set([...current.dias_disponibles, day])].sort((left, right) => left - right)
        : current.dias_disponibles.filter((currentDay) => currentDay !== day),
    }))
    setFieldErrors((current) => {
      if (!current.dias_disponibles) return current
      const next = { ...current }
      delete next.dias_disponibles
      return next
    })
  }

  function resetDraft() {
    setDraft(createInitialDraft())
    setPaso(0)
    setFieldErrors({})
  }

  return (
    <PostulacionDraftContext.Provider value={{ draft, paso, setPaso, update, updateDays, fieldErrors, setFieldErrors, resetDraft }}>
      {children}
    </PostulacionDraftContext.Provider>
  )
}
