import type { PublicContactRequestInput } from '@/api/public'
import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'

export type ContactoDraft = {
  nombres: string
  apellidos: string
  empresa: string
  correo: string
  intereses: NonNullable<PublicContactRequestInput['intereses']>
  mensaje: string
  aceptaTratamiento: boolean
}

const BORRADOR_VACIO: ContactoDraft = {
  nombres: '',
  apellidos: '',
  empresa: '',
  correo: '',
  intereses: [],
  mensaje: '',
  aceptaTratamiento: false,
}

const actualizarVacio: Dispatch<SetStateAction<ContactoDraft>> = () => undefined
const actualizarClaveVacia: Dispatch<SetStateAction<string | null>> = () => undefined
const ContactoDraftContext = createContext({
  draft: BORRADOR_VACIO,
  setDraft: actualizarVacio,
  idempotencyKey: null as string | null,
  setIdempotencyKey: actualizarClaveVacia,
})

export function ContactoDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(BORRADOR_VACIO)
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null)
  return (
    <ContactoDraftContext.Provider value={{ draft, setDraft, idempotencyKey, setIdempotencyKey }}>
      {children}
    </ContactoDraftContext.Provider>
  )
}

export function useContactoDraft() {
  return useContext(ContactoDraftContext)
}
