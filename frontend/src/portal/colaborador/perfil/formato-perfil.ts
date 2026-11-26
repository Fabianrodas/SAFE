/**
 * Zona horaria legible: "America/Guayaquil" → "Guayaquil (GMT-5)".
 * Si el navegador no conoce la zona, devuelve el identificador tal cual.
 */
export function formatZonaHoraria(zona: string): string {
  const ciudad = zona.split('/').pop()?.replace(/_/g, ' ') ?? zona
  try {
    const partes = new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeZoneName: 'shortOffset' }).formatToParts(new Date())
    const desfase = partes.find((p) => p.type === 'timeZoneName')?.value
    return desfase ? `${ciudad} (${desfase})` : ciudad
  } catch {
    return zona
  }
}

export type PasoCompletitud = { id: string; etiqueta: string; hecho: boolean; enlace: string }

/** Pasos que hacen que un perfil se vea completo para las empresas. */
export function pasosCompletitud(datos: {
  tieneFoto: boolean
  descripcion: string
  serviciosActivos: number
  diasConHorario: number
  tieneEspecialidadPrincipal: boolean
  tieneCv: boolean
  tieneCredencial: boolean
  tieneExperiencia: boolean
}): PasoCompletitud[] {
  const editar = '/app/perfil/editar'
  return [
    { id: 'foto', etiqueta: 'Foto de perfil', hecho: datos.tieneFoto, enlace: editar },
    { id: 'descripcion', etiqueta: 'Descripción de al menos 80 caracteres', hecho: datos.descripcion.trim().length >= 80, enlace: editar },
    { id: 'especialidad', etiqueta: 'Especialidad principal', hecho: datos.tieneEspecialidadPrincipal, enlace: editar },
    { id: 'experiencia', etiqueta: 'Años de experiencia', hecho: datos.tieneExperiencia, enlace: editar },
    { id: 'servicios', etiqueta: 'Al menos un servicio activo', hecho: datos.serviciosActivos > 0, enlace: editar },
    { id: 'horario', etiqueta: 'Horario de atención', hecho: datos.diasConHorario > 0, enlace: `${editar}?seccion=disponibilidad` },
    { id: 'cv', etiqueta: 'Hoja de vida cargada', hecho: datos.tieneCv, enlace: editar },
    { id: 'credencial', etiqueta: 'Credencial profesional', hecho: datos.tieneCredencial, enlace: editar },
  ]
}
