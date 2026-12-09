import { useEffect, useState } from 'react'

export function useConsultaEmpresa<T>(
  habilitada: boolean,
  consultar: (empresaId: string, primerRegistroId: string, segundoRegistroId: string) => Promise<T>,
  empresaId: string,
  primerRegistroId = '',
  segundoRegistroId = '',
) {
  const [intento, setIntento] = useState(0)
  const clavePeticion = habilitada ? JSON.stringify([empresaId, primerRegistroId, segundoRegistroId, intento]) : null
  const [carga, setCarga] = useState<{ clave: string; datos: T | null } | null>(null)

  useEffect(() => {
    if (clavePeticion === null) return
    let vigente = true
    void consultar(empresaId, primerRegistroId, segundoRegistroId)
      .then((datos) => { if (vigente) setCarga({ clave: clavePeticion, datos }) })
      .catch(() => { if (vigente) setCarga({ clave: clavePeticion, datos: null }) })
    return () => { vigente = false }
  }, [clavePeticion, consultar, empresaId, primerRegistroId, segundoRegistroId])

  const actual = carga?.clave === clavePeticion ? carga : null
  return {
    datos: actual?.datos ?? null,
    cargando: clavePeticion !== null && !actual,
    error: actual?.datos === null,
    reintentar: () => setIntento((valor) => valor + 1),
  }
}
