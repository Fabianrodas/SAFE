import { etiqueta } from '@/portal/admin/lib/etiquetas'

/** Las opciones pueden ser códigos del backend ("SUSPENDIDA"); se muestran en lenguaje natural. */
export function AdminSelectFilter({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return <label className="admin-select-control"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option} value={option}>{etiqueta(option)}</option>)}</select></label>
}
