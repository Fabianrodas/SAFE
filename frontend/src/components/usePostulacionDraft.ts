import { useContext } from 'react'
import { PostulacionDraftContext } from './postulacionDraftStore'

export function usePostulacionDraft() {
  const value = useContext(PostulacionDraftContext)
  if (!value) throw new Error('PostulacionPage must be inside PostulacionDraftProvider')
  return value
}
