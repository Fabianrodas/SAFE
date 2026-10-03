import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/auth/AuthContext'
import { usePortalData } from '@/portal/PortalDataContext'
import { Dialog } from '@/components/ui/dialog'

const TEXTO_CONFIRMACION = 'ELIMINAR'

export function EliminarCuentaColaboradorModal({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const { desactivarCuentaColaborador } = usePortalData()
  const [texto, setTexto] = useState('')

  if (!abierto) return null

  const confirmado = texto === TEXTO_CONFIRMACION

  const handleConfirmar = () => {
    if (!confirmado) return
    desactivarCuentaColaborador()
    onCerrar()
    logout()
    navigate('/')
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} title="Eliminar cuenta" className="max-w-[460px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        Se marcará tu cuenta profesional como inactiva y dejará de ser visible en el Marketplace. Tu
        historial de solicitudes, citas y reseñas se conserva. Escribe <strong>ELIMINAR</strong> para
        confirmar.
      </p>
      <div className="mt-4">
        <Label htmlFor="eliminar-texto">Escribe ELIMINAR</Label>
        <Input
          id="eliminar-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="ELIMINAR"
          className="mt-1.5"
        />
      </div>
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button variant="destructive" disabled={!confirmado} onClick={handleConfirmar}>
          Eliminar cuenta
        </Button>
      </div>
    </Dialog>
  )
}
