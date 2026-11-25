import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { useAuth } from '@/auth/AuthContext'

/** En Configuración, las ayudas de este flujo solo se muestran a cuentas de empresa. */
export function AyudaConfiguracionEmpresa({ tema, texto }: { tema: string; texto: string }) {
  const { user } = useAuth()
  return user?.role === 'EMPRESA' ? <AyudaInfo tema={tema} texto={texto} /> : null
}
