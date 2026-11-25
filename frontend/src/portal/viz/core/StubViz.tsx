/**
 * Marcador temporal de un componente del rediseño que su dueño todavía no termina.
 * Reserva el tamaño final para que las pantallas se maqueten desde el día 1
 * sin saltos de layout cuando llegue el componente real. Se borra cuando el
 * último stub sea reemplazado.
 */
export function StubViz({ nombre, dueno, alto }: { nombre: string; dueno: string; alto: number }) {
  return (
    <div
      role="img"
      aria-label={`${nombre}: en construcción`}
      data-stub={nombre}
      className="grid place-items-center rounded-lg border border-dashed border-line bg-surface/60 px-3 text-center"
      style={{ minHeight: alto }}
    >
      <span className="text-[12px] text-ink-500">
        {nombre} · {dueno}
      </span>
    </div>
  )
}
