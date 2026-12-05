import { createContext, type Dispatch, type SetStateAction } from 'react'
import type { ProfessionalApplicationInput } from '@/api/public'

export type DraftValues = Required<ProfessionalApplicationInput> & {
  cv: File | null
  credencial: File | null
  foto: File | null
}

export type ApplicationFieldErrors = Record<string, string[]>

export type DraftContextValue = {
  draft: DraftValues
  paso: number
  setPaso: Dispatch<SetStateAction<number>>
  update: <K extends keyof DraftValues>(field: K, value: DraftValues[K]) => void
  updateDays: (day: number, checked: boolean) => void
  fieldErrors: ApplicationFieldErrors
  setFieldErrors: Dispatch<SetStateAction<ApplicationFieldErrors>>
  resetDraft: () => void
}

export const PostulacionDraftContext = createContext<DraftContextValue | null>(null)
