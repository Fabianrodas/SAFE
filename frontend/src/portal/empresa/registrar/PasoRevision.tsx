import type { FormDraft } from './wizard'

function ReviewGroup({ titulo, items }: { titulo: string; items: { label: string; valor: string }[] }) {
  return (
    <div className="rounded-lg border border-line/70 bg-surface p-4">
      <h3 className="text-sm font-semibold text-navy-700">{titulo}</h3>
      <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {items.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{i.label}</dt>
            <dd className="mt-1 break-words text-[13.5px] leading-relaxed">{i.valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function PasoRevision({ draft }: { draft: FormDraft }) {
  const sales = draft.general.ventasAnuales.trim()
  const salesDeclared = sales !== ''
  const normalizedSales = sales.replace(',', '.')
  const criterioTamano = salesDeclared && Number(normalizedSales) > 0
    ? `Ventas declaradas del ejercicio ${draft.general.periodoVentasAnuales}`
    : 'Personal registrado (ventas vacías o en cero)'
  return (
    <div className="mt-4 flex flex-col gap-4">
      <ReviewGroup
        titulo="Datos generales"
        items={[
          { label: 'Razón social', valor: draft.general.razonSocial },
          { label: 'Nombre comercial', valor: draft.nombre },
          { label: 'RUC', valor: draft.ruc },
          { label: 'Tipo de contribuyente', valor: draft.general.tipoContribuyente },
          { label: 'Fecha de constitución', valor: draft.general.fechaConstitucion },
          { label: 'Número de empleados', valor: draft.general.numeroEmpleados },
          { label: 'Ventas anuales', valor: salesDeclared ? `USD ${normalizedSales} · ${draft.general.periodoVentasAnuales}` : 'No registradas' },
          { label: 'Base del tamaño estimado', valor: criterioTamano },
        ]}
      />
      <ReviewGroup
        titulo="Datos fiscales"
        items={[
          { label: 'Régimen tributario', valor: draft.fiscal.regimenTributario },
          { label: 'Actividad económica', valor: draft.fiscal.actividadEconomica },
          { label: 'Obligado a llevar contabilidad', valor: draft.fiscal.obligadoContabilidad },
          { label: 'Agente de retención', valor: draft.fiscal.agenteRetencion },
        ]}
      />
      <ReviewGroup
        titulo="Contacto y ubicación"
        items={[
          { label: 'Correo', valor: draft.contacto.correo },
          { label: 'Teléfono', valor: draft.contacto.telefono },
          { label: 'Sitio web', valor: draft.contacto.sitioWeb || 'No registrado' },
          { label: 'Provincia', valor: draft.ubicacion.provincia },
          { label: 'Ciudad', valor: draft.ubicacion.ciudad },
          { label: 'Dirección', valor: draft.ubicacion.direccion },
        ]}
      />
      <ReviewGroup
        titulo="Representante legal"
        items={[
          { label: 'Nombre', valor: draft.representante.nombre },
          { label: 'Cédula', valor: draft.representante.cedula },
        ]}
      />
    </div>
  )
}
