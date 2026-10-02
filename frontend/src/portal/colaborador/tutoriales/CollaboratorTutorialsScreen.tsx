import { TutorialesScreen } from '@/portal/tutoriales/TutorialesScreen'

const CATEGORIAS_TUTORIAL_COLABORADOR = [
  'Todos',
  'Dashboard',
  'Perfil profesional',
  'Solicitudes y citas',
  'Configuración',
] as const

export function CollaboratorTutorialsScreen() {
  return (
    <TutorialesScreen
      audience="COLABORADOR"
      description="Aprende a usar SAFE con tutoriales prácticos y paso a paso para aprovechar al máximo tus herramientas como profesional."
      baseCategories={CATEGORIAS_TUTORIAL_COLABORADOR}
    />
  )
}
