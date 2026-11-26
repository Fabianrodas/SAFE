import { IndiceSecciones, type SeccionIndice } from '@/portal/components/IndiceSecciones'

export type { SeccionIndice }

/** Índice de Editar perfil: el componente compartido con la etiqueta por defecto del perfil. */
export function IndiceEdicion({ secciones, etiqueta = 'Secciones del perfil' }: { secciones: SeccionIndice[]; etiqueta?: string }) {
  return <IndiceSecciones secciones={secciones} etiqueta={etiqueta} />
}
