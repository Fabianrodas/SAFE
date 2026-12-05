import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'

export type ContactoDraft = {
  nombres: string
  apellidos: string
  empresa: string
  correo: string
  intereses: string[]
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
const ContactoDraftContext = createContext({ draft: BORRADOR_VACIO, setDraft: actualizarVacio })

export function ContactoDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(BORRADOR_VACIO)
  return (
    <ContactoDraftContext.Provider value={{ draft, setDraft }}>
      {children}
    </ContactoDraftContext.Provider>
  )
}

export function useContactoDraft() {
  return useContext(ContactoDraftContext)
}
