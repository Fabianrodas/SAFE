import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'

type BoundaryProps = { children: ReactNode; resetKey: string }
type BoundaryState = { failed: boolean }

/**
 * Último recurso ante un error de render (PROD-17/18): sin esto la app queda en
 * blanco. No muestra el mensaje de la excepción: puede contener datos internos.
 */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false }

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error de interfaz no controlado', error, info.componentStack)
  }

  componentDidUpdate(previous: BoundaryProps) {
    // Navegar a otra ruta es la forma natural de salir del error.
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
        <section role="alert" className="max-w-md rounded-xl border border-line bg-card p-6 text-center">
          <h1 className="text-[22px] font-bold text-ink-900">Algo salió mal</h1>
          <p className="mt-2 text-sm text-ink-700">
            No pudimos mostrar esta pantalla. Tus datos guardados no se perdieron.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-11 rounded-lg bg-navy-700 px-4 text-sm font-semibold text-white"
            >
              Recargar la página
            </button>
            <Link to="/" className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-semibold text-navy-700">
              Ir al inicio
            </Link>
          </div>
        </section>
      </main>
    )
  }
}

export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation()
  return <Boundary resetKey={location.pathname}>{children}</Boundary>
}
