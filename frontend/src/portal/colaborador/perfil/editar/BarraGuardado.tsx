import { Button } from '@/components/ui/button'

export function BarraGuardado({
  seccionesBloqueando,
  errorGuardado,
  guardando,
  onCancelar,
  onGuardar,
}: {
  seccionesBloqueando: string[]
  errorGuardado: string | null
  guardando: boolean
  onCancelar: () => void
  onGuardar: () => void
}) {
  return (
    <div className="sticky bottom-0 flex flex-col gap-2.5 border-t border-line bg-background py-3.5">
      {seccionesBloqueando.length > 0 && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
          No se pudo guardar. Revisa: {seccionesBloqueando.join(', ')}.
        </p>
      )}
      {errorGuardado && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
          No se guardaron los cambios. {errorGuardado}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="button" onClick={onGuardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </div>
    </div>
  )
}
