import { Suspense, type ReactNode } from 'react'

export function LazyBoundary({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div role="status" className="sr-only">Cargando…</div>}>
      {children}
    </Suspense>
  )
}
