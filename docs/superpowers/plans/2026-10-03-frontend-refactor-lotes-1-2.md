# Refactor del frontend — Lotes 1 y 2: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** unificar la lógica de overlays en un hook y un `Dialog` compartidos, y reutilizar `Card` y los tonos de estado admin, sin cambios visuales ni de comportamiento.

**Arquitectura:** las utilidades de capas y scroll pasan a `src/components/ui/overlay/`. Un hook `useOverlay` reemplaza a los tres hooks y efectos copiados. Un componente `Dialog` (solo portal) reemplaza el markup idéntico de 7 modales. Los hooks viejos quedan como reexportaciones para no romper ramas en curso.

**Stack:** React 18, TypeScript, Tailwind 4, Vitest y Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-10-03-frontend-refactor-design.md`

**Alcance de este plan:** solo los lotes 1 y 2. Los lotes 3 a 6 tendrán cada uno su propio plan, escrito justo antes de ejecutarse y después de `git fetch`, porque tocan archivos que Fabián puede estar modificando y su código concreto quedaría desactualizado.

## Restricciones globales

- No tocar: `portal/data/semilla-portal.ts`, `portal/admin/data/semilla.json`, `PortalDataContext.tsx`, `AdminDataContext.tsx`, `ReservaModal.tsx`, `MetodosPagoScreen.tsx`, `plan/catalogo.ts`, `portal/indicadores/*`, `AdminAuditScreen.tsx`, `AdminIncidentDrawer.tsx`, `AdminSecurityAlertsContext.tsx`.
- Cero cambio visual: el árbol de clases renderizado debe ser equivalente al original.
- Los tests existentes no se modifican, salvo imports de archivos movidos.
- Cada commit va en español con el prefijo `refactor(frontend):` y termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No commitear `SAFE-backend-production-roadmap/STATUS_BOARD.md` (son cambios locales del usuario).
- Comandos desde `frontend/`. Tests: `npm run test:run:ci -- <filtro>`. Línea base de lint: 0 errores y 70 avisos.

## Foco de revisión

1. **Dos overlays anidados** (`DetalleSolicitudPanel` → `AceptarSolicitudDialog`): Escape cierra solo el de arriba, y el scroll sigue bloqueado hasta cerrar el último. Lo cubre el test de la Tarea 2.
2. **Escape mientras se envía** en Aceptar/Rechazar: no debe cerrar. Lo cubre la Tarea 5, que conserva la guarda en el `onClose` que se le pasa al hook.
3. **Aceptar en el paso `EXITO`:** Escape llama a `onExito`, no a `onCerrar`. Lo cubre la Tarea 5.
4. **Foco devuelto al disparador** después de cerrar un `Dialog`. Lo cubre la Tarea 2.
5. **Admin:** `AdminDialog` y `AdminDrawer` siguen cerrando con Escape y atrapando Tab tras el cambio de `window` a `document` como objetivo del listener. Lo cubren los tests admin existentes y el paso 4 de la Tarea 2.

---

## Lote 1: overlays

### Tarea 1: mover las utilidades de capas a `components/ui/overlay`

**Archivos:**
- Crear: `frontend/src/components/ui/overlay/layers.ts`
- Modificar: `frontend/src/portal/colaborador/solicitudes/dialogScrollLock.ts` (pasa a ser una reexportación)
- Modificar: `frontend/src/portal/components/MobileNavigationDrawer.tsx:7`
- Modificar: `frontend/src/portal/admin/components/ui/useAdminOverlay.ts:2` (temporal; la Tarea 2 lo reemplaza)

**Interfaces:**
- Produce: `acquireDialogLayer(): { id: number; esTope: () => boolean; release: () => void }` y `acquireBodyScrollLock(): () => void`, exportadas desde `@/components/ui/overlay/layers`.

- [ ] **Paso 1:** mover el archivo conservando el historial.

```bash
git mv src/portal/colaborador/solicitudes/dialogScrollLock.ts src/components/ui/overlay/layers.ts
```

- [ ] **Paso 2:** recrear `src/portal/colaborador/solicitudes/dialogScrollLock.ts` como reexportación:

```ts
// Movido a @/components/ui/overlay/layers. Se mantiene para no romper imports de ramas en curso.
export { acquireBodyScrollLock, acquireDialogLayer } from '@/components/ui/overlay/layers'
```

- [ ] **Paso 3:** cambiar el import en `MobileNavigationDrawer.tsx` y `useAdminOverlay.ts`:

```ts
import { acquireBodyScrollLock, acquireDialogLayer } from '@/components/ui/overlay/layers'
```

- [ ] **Paso 4:** verificar.

Ejecutar: `npm run test:run:ci -- solicitudes admin Topbar && npx tsc -b`
Esperado: PASS, sin errores de tipos.

(Sin commit: el lote 1 se commitea completo en la Tarea 5.)

### Tarea 2: hook `useOverlay`

**Archivos:**
- Crear: `frontend/src/components/ui/overlay/useOverlay.ts`
- Crear: `frontend/src/components/ui/overlay/useOverlay.test.tsx`
- Modificar: `frontend/src/portal/plan/useAccessibleDialog.ts` (reexportación)
- Modificar: `frontend/src/portal/admin/components/ui/useAdminOverlay.ts` (reexportación)

**Interfaces:**
- Consume: `acquireDialogLayer` y `acquireBodyScrollLock` (Tarea 1).
- Produce: `useOverlay<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void): { dialogRef: RefObject<T>; titleRef: RefObject<HTMLHeadingElement> }`.
  - `onClose` se lee desde una ref: puede cambiar en cada render sin reiniciar el efecto.
  - Escape siempre hace `preventDefault` y llama a `onClose`. Si el llamador necesita bloquear el cierre (por ejemplo, durante un envío), la guarda va dentro del `onClose`.

- [ ] **Paso 1: escribir el test que falla** (`useOverlay.test.tsx`):

```tsx
import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useOverlay } from './useOverlay'

function Overlay({ label, onClose, children }: { label: string; onClose: () => void; children?: React.ReactNode }) {
  const { dialogRef, titleRef } = useOverlay(true, onClose)
  return (
    <div ref={dialogRef} role="dialog" aria-label={label}>
      <h2 ref={titleRef} tabIndex={-1}>{label}</h2>
      <button type="button">{label} primero</button>
      <button type="button" aria-hidden="true">{label} oculto</button>
      <button type="button">{label} último</button>
      {children}
    </div>
  )
}

function Harness({ onCloseOuter = vi.fn(), onCloseInner = vi.fn() }) {
  const [outer, setOuter] = useState(false)
  const [inner, setInner] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOuter(true)}>abrir</button>
      {outer && (
        <Overlay label="externo" onClose={() => { onCloseOuter(); setOuter(false) }}>
          <button type="button" onClick={() => setInner(true)}>abrir interno</button>
          {inner && <Overlay label="interno" onClose={() => { onCloseInner(); setInner(false) }} />}
        </Overlay>
      )}
    </>
  )
}

describe('useOverlay', () => {
  it('enfoca el título al abrir y devuelve el foco al disparador al cerrar', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'abrir' })
    await user.click(trigger)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'externo' })).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('cicla Tab dentro del overlay e ignora elementos aria-hidden', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))
    // Esperar el foco inicial (requestAnimationFrame) para que no pise el foco manual.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'externo' })).toHaveFocus())
    const abrirInterno = screen.getByRole('button', { name: 'abrir interno' })
    abrirInterno.focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'externo primero' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(abrirInterno).toHaveFocus()
  })

  it('con overlays anidados, Escape cierra solo el superior y el scroll sigue bloqueado', async () => {
    const user = userEvent.setup()
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(<Harness onCloseOuter={onCloseOuter} onCloseInner={onCloseInner} />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))
    await user.click(screen.getByRole('button', { name: 'abrir interno' }))
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'externo' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(onCloseOuter).toHaveBeenCalledTimes(1)
    expect(document.body.style.overflow).toBe('')
  })

  it('no hace nada mientras open es false', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    function Cerrado() {
      const { dialogRef } = useOverlay(false, onClose)
      return <div ref={dialogRef} />
    }
    render(<Cerrado />)
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.style.overflow).toBe('')
  })
})
```

- [ ] **Paso 2: ejecutarlo y comprobar que falla.**

Ejecutar: `npm run test:run:ci -- useOverlay`
Esperado: FAIL, porque no se puede resolver `./useOverlay`.

- [ ] **Paso 3: implementar** `useOverlay.ts`. Es la lógica de los diálogos de `colaborador/solicitudes`, la más completa de las tres variantes: capas, filtro de `aria-hidden` y manejo del foco en el título.

```ts
import { useEffect, useRef, type RefObject } from 'react'
import { acquireBodyScrollLock, acquireDialogLayer } from './layers'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Comportamiento modal compartido: foco inicial en el título, trampa de Tab, Escape
 * (solo si este overlay es la capa superior), bloqueo de scroll con contador y foco
 * devuelto al cerrar. `onClose` se lee desde una ref; si el cierre debe bloquearse
 * (por ejemplo, durante un envío), la guarda va dentro de `onClose`.
 */
export function useOverlay<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void,
): { dialogRef: RefObject<T>; titleRef: RefObject<HTMLHeadingElement> } {
  const dialogRef = useRef<T>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    const focoAnterior = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const liberarScroll = acquireBodyScrollLock()
    const capa = acquireDialogLayer()
    const frame = window.requestAnimationFrame(() => titleRef.current?.focus())

    const manejarTeclado = (event: KeyboardEvent) => {
      // Cubierto por otra capa: no compite con el overlay superior por el foco ni por Escape.
      if (!capa.esTope()) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const dialog = dialogRef.current
      if (!dialog) return

      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (elemento) => !elemento.hasAttribute('disabled') && elemento.getAttribute('aria-hidden') !== 'true',
      )

      if (focusables.length === 0) {
        event.preventDefault()
        titleRef.current?.focus()
        return
      }

      const primero = focusables[0]
      const ultimo = focusables[focusables.length - 1]
      const activo = document.activeElement

      if (event.shiftKey && (activo === primero || activo === titleRef.current || !dialog.contains(activo))) {
        event.preventDefault()
        ultimo.focus()
      } else if (!event.shiftKey && (activo === ultimo || !dialog.contains(activo))) {
        event.preventDefault()
        primero.focus()
      }
    }

    document.addEventListener('keydown', manejarTeclado)

    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', manejarTeclado)
      capa.release()
      liberarScroll()
      if (focoAnterior?.isConnected) focoAnterior.focus()
    }
  }, [open])

  return { dialogRef, titleRef }
}
```

- [ ] **Paso 4: reemplazar los hooks viejos por reexportaciones** que conservan su firma.

`src/portal/plan/useAccessibleDialog.ts`:

```ts
import { useOverlay } from '@/components/ui/overlay/useOverlay'

// Reexportación: la lógica vive en useOverlay. Se mantiene para no romper imports existentes.
export function useAccessibleDialog(abierto: boolean, onCerrar: () => void) {
  return useOverlay<HTMLDivElement>(abierto, onCerrar)
}
```

`src/portal/admin/components/ui/useAdminOverlay.ts`:

```ts
import type { RefObject } from 'react'
import { useOverlay } from '@/components/ui/overlay/useOverlay'

// Reexportación: la lógica vive en useOverlay. Se mantiene para no romper imports existentes.
export function useAdminOverlay(open: boolean, onClose: () => void): { dialogRef: RefObject<HTMLElement>; titleRef: RefObject<HTMLHeadingElement> } {
  return useOverlay<HTMLElement>(open, onClose)
}
```

- [ ] **Paso 5: verificar el hook nuevo y todos los consumidores de los hooks viejos.**

Ejecutar: `npm run test:run:ci -- useOverlay admin tutoriales obligaciones plan configuracion && npx tsc -b`
Esperado: PASS. Si algún test admin falla por el cambio de `window` a `document`, se detiene la tarea y se reporta; no se cambian los tests.

### Tarea 3: componente `Dialog` del portal

**Archivos:**
- Crear: `frontend/src/components/ui/dialog.tsx`
- Crear: `frontend/src/components/ui/dialog.test.tsx`

**Interfaces:**
- Consume: `useOverlay` (Tarea 2).
- Produce: `Dialog({ open, onClose, title, className, children }: { open: boolean; onClose: () => void; title: ReactNode; className?: string; children: ReactNode })`.
  - `className` se aplica al panel (por ejemplo, `max-w-[440px]`).
  - Renderiza `null` si `open` es `false`.
  - El markup reproduce exactamente el de los 7 modales simples del portal.

> **Nota sobre el spec:** el spec preveía `variant: 'portal' | 'admin'`. El markup del admin (BEM de `admin.css`) no comparte nada con el del portal, así que una variante admin no eliminaría duplicación. `AdminDialog` y `AdminDrawer` ya reutilizan la lógica a través de `useAdminOverlay` → `useOverlay` (Tarea 2). `Dialog` queda solo para el portal. La Tarea 7 actualiza el spec.

- [ ] **Paso 1: escribir el test que falla** (`dialog.test.tsx`):

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './dialog'

describe('Dialog', () => {
  it('no renderiza nada cerrado', () => {
    render(<Dialog open={false} onClose={vi.fn()} title="Título">contenido</Dialog>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('expone un diálogo modal etiquetado por su título', () => {
    render(<Dialog open onClose={vi.fn()} title="Cancelar suscripción" className="max-w-[440px]">cuerpo</Dialog>)
    const dialog = screen.getByRole('dialog', { name: 'Cancelar suscripción' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveClass('max-w-[440px]', 'rounded-2xl', 'bg-card', 'p-5')
    expect(dialog).toHaveTextContent('cuerpo')
  })

  it('cierra con el botón Cerrar, con el fondo y con Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container } = render(<Dialog open onClose={onClose} title="T">cuerpo</Dialog>)
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await user.pointer({ keys: '[MouseLeft>]', target: container.querySelector('[aria-hidden="true"].absolute')! })
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
```

- [ ] **Paso 2: ejecutarlo y comprobar que falla.**

Ejecutar: `npm run test:run:ci -- components/ui/dialog`
Esperado: FAIL, porque no se puede resolver `./dialog`.

- [ ] **Paso 3: implementar** `dialog.tsx`. Las clases están copiadas literalmente de `CancelarSuscripcionModal.tsx:42-75`.

```tsx
import { useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useOverlay } from '@/components/ui/overlay/useOverlay'

/** Diálogo modal del portal: fondo difuminado, tarjeta centrada, título y botón Cerrar. */
export function Dialog({
  open,
  onClose,
  title,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  className?: string
  children: ReactNode
}) {
  const { dialogRef, titleRef } = useOverlay<HTMLDivElement>(open, onClose)
  const titleId = useId()

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/65 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={(event) => {
          event.preventDefault()
          onClose()
        }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'animate-safe-pop-in relative w-full rounded-2xl border border-line/70 bg-card p-5 shadow-[var(--shadow-float)]',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 ref={titleRef} id={titleId} tabIndex={-1} className="text-lg font-semibold text-ink-900 outline-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900"
            aria-label="Cerrar"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
```

- [ ] **Paso 4: ejecutar y comprobar que pasa.**

Ejecutar: `npm run test:run:ci -- components/ui/dialog`
Esperado: PASS (3 tests).

### Tarea 4: migrar los 7 modales simples a `Dialog`

**Archivos (modificar):**

| Archivo | `className` del panel |
|---|---|
| `src/portal/plan/CancelarSuscripcionModal.tsx` | `max-w-[440px]` |
| `src/portal/plan/CambiarPlanModal.tsx` | `max-w-[440px]` |
| `src/portal/plan/MetodoPagoModal.tsx` | `max-w-[420px]` |
| `src/portal/configuracion/EliminarCuentaModal.tsx` | `max-w-[460px]` |
| `src/portal/obligaciones/ConfigurarRecordatorioDialog.tsx` | `max-w-[420px]` |
| `src/portal/obligaciones/DesactivarRecordatorioDialog.tsx` | `max-w-[400px]` |
| `src/portal/colaborador/configuracion/EliminarCuentaColaboradorModal.tsx` | `max-w-[460px]` |

**Interfaces:**
- Consume: `Dialog` (Tarea 3). La API pública de cada modal (props) no cambia.

Para cada archivo, el patrón exacto es este (ejemplo con `DesactivarRecordatorioDialog.tsx`):

- [ ] **Paso 1:** quitar `import { X } from 'lucide-react'` (si `X` no se usa en otra parte del archivo), quitar el import de `useAccessibleDialog` y la línea `const { dialogRef, titleRef } = useAccessibleDialog(...)`. Agregar:

```tsx
import { Dialog } from '@/components/ui/dialog'
```

- [ ] **Paso 2:** reemplazar el bloque desde `<div className="fixed inset-0 …">` hasta el `</button>` del botón Cerrar (incluido el `<div className="flex items-start justify-between gap-3">` que lo contiene) por la apertura de `Dialog`. Cerrar con `</Dialog>` en lugar de los dos `</div>` finales. El contenido intermedio no cambia. Resultado en `DesactivarRecordatorioDialog.tsx`:

```tsx
  return (
    <Dialog open={abierto} onClose={onCerrar} title="Desactivar recordatorio" className="max-w-[400px]">
      <p className="mt-2 text-sm leading-relaxed text-ink-700">
        Dejarás de recibir avisos antes del vencimiento de esta obligación. ¿Deseas continuar?
      </p>
      {/* …resto del cuerpo sin cambios… */}
    </Dialog>
  )
```

El `if (!abierto) return null` del componente se puede dejar (es inofensivo); se quita solo si no hay hooks declarados después de él. En `MetodoPagoModal.tsx` el título es una expresión: `title={modo === 'editar' ? 'Editar expiración de la tarjeta' : 'Agregar método de pago'}`.

- [ ] **Paso 3:** después de cada archivo, ejecutar sus tests y los de su pantalla:

Ejecutar: `npm run test:run:ci -- plan obligaciones configuracion colaborador/configuracion`
Esperado: PASS sin cambios en los tests.

- [ ] **Paso 4:** comprobar que ningún test ni E2E dependía de los `id` fijos que desaparecen (`cancelar-modal-title`, `metodo-pago-modal-title`, etc.):

Ejecutar: `grep -rnE "modal-title|recordatorio-titulo|-titulo\"" src e2e | grep -v "\.tsx:.*id="`
Esperado: sin resultados. Si aparece alguno, se conserva ese `id` agregando la prop `titleId` a `Dialog` y se anota en el commit.

### Tarea 5: migrar los diálogos de solicitudes a `useOverlay` y commitear el lote 1

**Archivos (modificar):**
- `src/portal/colaborador/solicitudes/RechazarSolicitudDialog.tsx`
- `src/portal/colaborador/solicitudes/AceptarSolicitudDialog.tsx`
- `src/portal/colaborador/solicitudes/DetalleSolicitudPanel.tsx`

No se tocan `ServicioFormDialog.tsx` (tiene una restauración de foco de respaldo propia), `MobileNavigationDrawer.tsx` (cierre por media query y título por `data-drawer-title`), `DemoModal.tsx` ni `ReservaModal.tsx`. Su markup tampoco pasa a `Dialog`, porque usan layouts con scroll y `flex-col` distintos.

- [ ] **Paso 1: `DetalleSolicitudPanel.tsx`.** Borrar `FOCUSABLE_SELECTOR`, `onCerrarRef` con su efecto, y el `useEffect` completo de teclado y foco (líneas ~62-131). Borrar el import de `dialogScrollLock`. Reemplazar las refs por:

```tsx
import { useOverlay } from '@/components/ui/overlay/useOverlay'
// …
const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, onCerrar)
```

Ajustar `import { useEffect, useRef } from 'react'` según lo que siga en uso (ESLint lo indica).

- [ ] **Paso 2: `RechazarSolicitudDialog.tsx`.** Mismo borrado. La guarda de envío pasa al `onClose`:

```tsx
const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, () => {
  if (submittingRef.current) return
  onCerrar()
})
```

- [ ] **Paso 3: `AceptarSolicitudDialog.tsx`.** Mismo borrado, incluidos `onExitoRef` y `pasoRef` con sus efectos, si no se usan en otro lado del archivo (comprobar con grep antes de borrar):

```tsx
const { dialogRef, titleRef: dialogTitleRef } = useOverlay<HTMLDivElement>(true, () => {
  if (submittingRef.current) return
  if (paso === 'CONFIRMAR') onCerrar()
  else onExito()
})
```

- [ ] **Paso 4: verificar.**

Ejecutar: `npm run test:run:ci -- solicitudes`
Esperado: PASS. Estos tests ya cubren Escape durante el envío, Escape en `EXITO` y los diálogos anidados sobre el panel.

- [ ] **Paso 5: verificación completa del lote 1.**

Ejecutar en orden:
```bash
npm run test:run:ci
npm run lint
npm run build:ci
git diff --check
```
Esperado: todos los tests pasan; lint con 0 errores y ≤ 70 avisos; `build:ci` PASS (puede persistir el aviso conocido del chunk).

Después, Playwright de producción, como se documenta en `CURRENT_STATE.md` (preview y API real):
```bash
npm run test:e2e
```
Esperado: los mismos resultados que la línea base registrada. Los tests omitidos por credenciales o fixtures ausentes no cuentan como fallo, pero se informan.

- [ ] **Paso 6: commit del lote 1.**

```bash
git fetch origin
git status -sb   # si origin/main avanzó y toca estos archivos: detenerse e informar
git add src/components/ui/overlay src/components/ui/dialog.tsx src/components/ui/dialog.test.tsx \
  src/portal/colaborador/solicitudes src/portal/plan src/portal/obligaciones src/portal/configuracion \
  src/portal/colaborador/configuracion src/portal/components/MobileNavigationDrawer.tsx \
  src/portal/admin/components/ui/useAdminOverlay.ts
git status   # confirmar que STATUS_BOARD.md NO está en stage
git commit -m "refactor(frontend): unificar overlays en useOverlay y Dialog

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Lote 2: Card y tonos de estado

### Tarea 6: extraer `getAdminStatusTone`

**Archivos:**
- Crear: `frontend/src/portal/admin/lib/status-tone.ts`
- Crear: `frontend/src/portal/admin/lib/status-tone.test.ts`
- Modificar: `frontend/src/portal/admin/components/ui/AdminStatusBadge.tsx`

**Interfaces:**
- Produce: `getAdminStatusTone(status: string): Tone` en `@/portal/admin/lib/status-tone`, con `Tone` de `@/portal/admin/types`.

- [ ] **Paso 1: escribir el test que falla** (`status-tone.test.ts`):

```ts
import { describe, expect, it } from 'vitest'
import { getAdminStatusTone } from './status-tone'

describe('getAdminStatusTone', () => {
  it.each([
    ['ACTIVO', 'success'],
    ['publicado', 'success'],
    ['EN_REVISION', 'warning'],
    ['BORRADOR', 'warning'],
    ['SUSPENDIDA', 'danger'],
    ['DEROGADA', 'danger'],
    ['ABIERTA', 'info'],
    ['OCULTO', 'info'],
    ['DESCONOCIDO', 'neutral'],
  ])('%s → %s', (status, tone) => {
    expect(getAdminStatusTone(status)).toBe(tone)
  })

  it('INACTIVO resulta success porque contiene ACTIVO (se conserva el orden actual de reglas)', () => {
    // Documenta el comportamiento existente: success se evalúa primero y "INACTIVO" contiene "ACTIVO".
    expect(getAdminStatusTone('INACTIVO')).toBe('success')
  })
})
```

> El último caso fija el comportamiento **actual** (posiblemente un bug: `INACTIVO` → `success`). El refactor no lo cambia. Se reporta al usuario como hallazgo aparte.

- [ ] **Paso 2: ejecutarlo y comprobar que falla.**

Ejecutar: `npm run test:run:ci -- status-tone`
Esperado: FAIL, porque no se puede resolver `./status-tone`.

- [ ] **Paso 3: implementar.** Se mueve la función sin cambios desde `AdminStatusBadge.tsx:4-11`:

```ts
import type { Tone } from '@/portal/admin/types'

export function getAdminStatusTone(status: string): Tone {
  const normalized = status.toUpperCase()
  if (['ACTIVO', 'ACTIVA', 'PUBLICADO', 'APROBADA', 'APROBADO', 'RESUELTA', 'EXITO', 'VALIDADA', 'VIGENTE', 'DISPONIBLE'].some((value) => normalized.includes(value))) return 'success'
  if (['PENDIENTE', 'PROGRAMADA', 'EN_REVISION', 'REVISADA', 'BORRADOR', 'MEDIA'].some((value) => normalized.includes(value))) return 'warning'
  if (['SUSPENDIDO', 'SUSPENDIDA', 'BLOQUEADO', 'INACTIVO', 'INACTIVA', 'RECHAZADA', 'CRITICA', 'ALTA', 'FALLIDO', 'DEROGADA'].some((value) => normalized.includes(value))) return 'danger'
  if (['ABIERTA', 'OCULTO', 'OCULTA'].some((value) => normalized.includes(value))) return 'info'
  return 'neutral'
}
```

`AdminStatusBadge.tsx` queda así:

```tsx
import { cn } from '@/lib/utils'
import { getAdminStatusTone } from '@/portal/admin/lib/status-tone'
import type { Tone } from '@/portal/admin/types'

export function AdminStatusBadge({ status, tone }: { status: string; tone?: Tone }) {
  return <span className={cn('admin-status-badge', `admin-status-badge--${tone ?? getAdminStatusTone(status)}`)}>{status.replace(/_/g, ' ')}</span>
}
```

- [ ] **Paso 4: ejecutar y comprobar que pasa.**

Ejecutar: `npm run test:run:ci -- status-tone admin`
Esperado: PASS.

### Tarea 7: adoptar `Card` donde el resultado es idéntico, actualizar el spec y commitear el lote 2

**Archivos (modificar).** Son las 9 coincidencias exactas encontradas con `grep -rnoE '<(div|section|article) className="rounded-xl border border-line bg-card[^"]*"' src`:

| Archivo:línea | Elemento original | Reemplazo |
|---|---|---|
| `portal/configuracion/EditarCuentaScreen.tsx:76` | `<section className="rounded-xl border border-line bg-card p-5">` | `<Card as="section" className="p-5">` |
| `portal/configuracion/EditarCuentaScreen.tsx:132` | igual | igual |
| `portal/empresa/EmpresaEditarScreen.tsx:103` | igual | igual |
| `portal/empresa/EmpresaRegistrarScreen.tsx:303` | igual | igual |
| `portal/financiero/NuevaCargaScreen.tsx:383` | igual | igual |
| `portal/plan/AdministrarSuscripcionScreen.tsx:74` | igual | igual |
| `portal/simulador/SimuladorScreen.tsx:198` | igual | igual |
| `portal/simulador/SimuladorScreen.tsx:275` | igual | igual |
| `portal/colaborador/solicitudes/HistorialSolicitudes.tsx:112` | `<div className="rounded-xl border border-line bg-card p-6 text-center">` | `<Card className="p-6 text-center">` |

Equivalencia: `Card` renderiza `cn('rounded-xl border border-line bg-card', 'p-4', className)`. `twMerge` descarta `p-4` frente a `p-5` o `p-6`, así que el resultado es `rounded-xl border border-line bg-card p-5`, idéntico al original. El resto de tarjetas en línea (borde `border-line/70`, otro radio, etc.) **no se tocan**.

- [ ] **Paso 1:** en cada archivo, agregar `import { Card } from '@/portal/components/Card'` (si no está ya), aplicar el reemplazo y cambiar la etiqueta de cierre correspondiente (`</section>` o `</div>`) por `</Card>`. Antes de cada reemplazo, confirmar la línea con `grep -n` porque los números pueden haber cambiado.

- [ ] **Paso 2: verificar la equivalencia de clases** con un test rápido, que se borra después y no se commitea:

```bash
cat > src/components/card-equivalencia.test.tsx <<'EOF'
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Card } from '@/portal/components/Card'
it('Card p-5 equivale al markup original', () => {
  const { container } = render(<Card as="section" className="p-5">x</Card>)
  expect(container.firstElementChild!.className).toBe('rounded-xl border border-line bg-card p-5')
  const { container: c2 } = render(<Card className="p-6 text-center">x</Card>)
  expect(c2.firstElementChild!.className).toBe('rounded-xl border border-line bg-card p-6 text-center')
})
EOF
npm run test:run:ci -- card-equivalencia
rm src/components/card-equivalencia.test.tsx
```
Esperado: PASS. Si falla, se revierte el paso 1 para los casos que no coincidan.

- [ ] **Paso 3: actualizar el spec** (`docs/superpowers/specs/2026-10-03-frontend-refactor-design.md`) para reflejar lo decidido en este plan:
  - Sección 1: `Dialog` es solo del portal (sin `variant`); `AdminDialog` y `AdminDrawer` reutilizan la lógica a través de `useOverlay`. Los modales migrados a `Dialog` son los 7 simples; `RechazarSolicitudDialog`, `AceptarSolicitudDialog` y `DetalleSolicitudPanel` pasan solo al hook; `ServicioFormDialog`, `MobileNavigationDrawer`, `DemoModal` y `ReservaModal` no cambian.
  - Sección 2: la adopción de `Card` cubre las 9 coincidencias exactas, no ~60.

- [ ] **Paso 4: verificación completa del lote 2.** Los mismos comandos que en la Tarea 5, paso 5: Vitest completo, lint ≤ avisos del lote 1, `build:ci`, `git diff --check` y Playwright.

- [ ] **Paso 5: commit del lote 2.**

```bash
git fetch origin
git status -sb   # si origin/main avanzó y toca estos archivos: detenerse e informar
git add src/portal/admin/lib/status-tone.ts src/portal/admin/lib/status-tone.test.ts \
  src/portal/admin/components/ui/AdminStatusBadge.tsx \
  src/portal/configuracion/EditarCuentaScreen.tsx src/portal/empresa/EmpresaEditarScreen.tsx \
  src/portal/empresa/EmpresaRegistrarScreen.tsx src/portal/financiero/NuevaCargaScreen.tsx \
  src/portal/plan/AdministrarSuscripcionScreen.tsx src/portal/simulador/SimuladorScreen.tsx \
  src/portal/colaborador/solicitudes/HistorialSolicitudes.tsx \
  ../docs/superpowers/specs/2026-10-03-frontend-refactor-design.md
git status   # confirmar que STATUS_BOARD.md NO está en stage
git commit -m "refactor(frontend): reutilizar Card y extraer tonos de estado admin

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

No se hace push sin que el usuario lo pida.
