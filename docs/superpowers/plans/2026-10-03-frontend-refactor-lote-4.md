# Refactor del frontend — Lote 4: avisos de hooks y exports

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** eliminar 14 avisos de ESLint (`set-state-in-effect`, `exhaustive-deps`, `only-export-components`) en código que no depende de mocks, sin cambiar comportamiento.

**Arquitectura:** los efectos que solo reinician estado cuando cambia una prop pasan al patrón de React "ajustar el estado durante el render": se guarda la clave anterior en estado y se compara en el render. Las constantes exportadas junto a componentes pasan a archivos propios o dejan de exportarse si nadie las usa.

**Stack:** React 18, TypeScript, Vitest y Testing Library, ESLint 10 (`eslint-plugin-react-hooks` 7, `react-refresh`).

**Spec:** `docs/superpowers/specs/2026-10-03-frontend-refactor-design.md` (sección 3)

## Restricciones globales

- Las del plan de los lotes 1 y 2 siguen vigentes (`docs/superpowers/plans/2026-10-03-frontend-refactor-lotes-1-2.md`).
- **Fuera de este lote, por depender de semillas del portal** (`registrosFinancierosSemilla`, `simulacionesSemilla`, `historialPagosSemilla` en `PortalDataContext`): `FinancieroScreen`, `CompararPeriodosScreen`, `NuevaCargaScreen`, `SimuladorScreen`, `HistorialPagosScreen`.
- **Fuera por usar `useAdminData` (semilla admin):** `AdminSettingsScreen`, `AdminContentScreen`, `AdminCommunicationDialog`, `AdminEmailTemplateDialog`, `AdminRegistrationDialog`. El lote 3 se saltó: el archivo es código muerto atado al mock.
- **Fuera por ADM-S6-10:** `AdminAuditScreen`, `AdminIncidentDrawer`, `AdminSecurityAlertsContext`.
- **Fuera por decisión:** `auth/AuthContext.tsx`. Separar `AuthProvider` obliga a cambiar imports en tests del núcleo de auth y el aviso solo afecta el hot reload en desarrollo.
- Lint de partida: 0 errores / 70 avisos. Objetivo al cerrar el lote: 0 / 56.
- Commit: `refactor(frontend): corregir avisos de hooks y exports`, con las líneas `Co-Authored-By` y `Claude-Session` de la sesión.
- Comandos desde `frontend/`.

## Cómo se aplica TDD en un refactor

Para cada archivo, el "rojo" es el aviso de ESLint en ese archivo (`npx eslint <archivo>` lo muestra) y el "verde" es que desaparezca sin que fallen los tests. Donde el cambio toca lógica de estado (tareas 3 a 5), primero se escribe un **test de caracterización** que fija el comportamiento actual y pasa con el código viejo. Después se refactoriza y el test tiene que seguir en verde. Para comprobar que el test sirve, se rompe la lógica a propósito, se ve fallar y se restaura.

## Foco de revisión

1. **`AdminTutorialDialog` montado con `open=true` y un `tutorial`:** el formulario tiene que cargarse desde el tutorial en el primer render, como hacía el efecto al montar. Lo cubre la Tarea 4.
2. **`AdminDataTable`, al cambiar las filas** (filtro o recarga): vuelve a la página 1. Si las filas se reducen, la página se ajusta al máximo. Lo cubre la Tarea 3.
3. **`DestacadosCarousel` al reducirse la cantidad de profesionales:** el índice queda fijado en el máximo nuevo y no se recupera si después crece. Lo cubre la Tarea 2.
4. **`ServicioFormDialog` reabierto con otro servicio:** muestra los valores del servicio nuevo, no los del anterior. Lo cubre la Tarea 5.
5. **`AdminTutorialDialog`, reabrirlo después de guardar con éxito:** se puede volver a guardar, porque `savingRef` se reinicia. Lo cubre la Tarea 4.

---

### Tarea 1: exports que no son componentes

**Archivos:**
- Modificar: `src/components/ui/button.tsx:50`
- Modificar: `src/App.tsx:89`
- Crear: `src/components/auth-photos.ts`
- Modificar: `src/components/AuthPhotoPanel.tsx:3-17`, `src/components/LoginPage.tsx:3`, `src/components/SignupPage.tsx:3`, `src/components/ForgotPasswordPage.tsx:3`

- [ ] **Paso 1 (rojo):** `npx eslint src/components/ui/button.tsx src/App.tsx src/components/AuthPhotoPanel.tsx`. Esperado: 4 avisos `react-refresh/only-export-components`.
- [ ] **Paso 2:** en `button.tsx`, cambiar `export { Button, buttonVariants }` por `export { Button }`. `buttonVariants` no se importa en ningún otro lado (`grep -rn buttonVariants src` muestra solo `button.tsx`).
- [ ] **Paso 3:** en `App.tsx:89`, quitar `export` de `NAV_KEY_TO_PATH`. Solo se usa dentro de `App.tsx`.
- [ ] **Paso 4:** mover `LOGIN_PHOTOS` y `SIGNUP_PHOTOS` sin cambios de `AuthPhotoPanel.tsx` a `src/components/auth-photos.ts` (con `export const`). `AuthPhotoPanel.tsx` deja de exportarlas; si las usa internamente, las importa desde `./auth-photos`. En los tres consumidores:

```ts
import { AuthPhotoPanel } from '@/components/AuthPhotoPanel'
import { LOGIN_PHOTOS } from '@/components/auth-photos'   // SIGNUP_PHOTOS en SignupPage
```

- [ ] **Paso 5 (verde):** repetir el comando del paso 1 (esperado: 0 avisos), luego `npx tsc -b` y `npm run test:run:ci -- LoginPage SignupPage PasswordRecovery`. Esperado: PASS.

### Tarea 2: `useReveal`, `DemoModal`, `DestacadosCarousel`

**Archivos:** `src/hooks/useReveal.ts`, `src/components/DemoModal.tsx:29-33`, `src/portal/marketplace/DestacadosCarousel.tsx:50-52`

- [ ] **Paso 1 (rojo):** `npx eslint src/hooks/useReveal.ts src/components/DemoModal.tsx src/portal/marketplace/DestacadosCarousel.tsx`. Esperado: 4 avisos (3 de `set-state-in-effect` y 1 de `exhaustive-deps`).
- [ ] **Paso 2: `useReveal`.** El estado inicial ya contempla la falta de `IntersectionObserver`, y las opciones se leen una sola vez, igual que antes (el efecto tenía deps `[]`):

```ts
export function useReveal<T extends HTMLElement>(options?: IntersectionObserverInit) {
  const ref = useRef<T | null>(null)
  // Content must remain available even when the observer is unavailable.
  // Do not use the OS motion preference here: this landing has an explicit
  // animation design and must behave consistently across supported devices.
  const [inView, setInView] = useState(() => !('IntersectionObserver' in window))
  // Las opciones se leen solo al montar, como antes.
  const optionsRef = useRef(options)

  useEffect(() => {
    const node = ref.current
    if (!node || !('IntersectionObserver' in window)) return

    const revealFallback = window.setTimeout(() => setInView(true), 900)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          observer.disconnect()
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -15% 0px', ...optionsRef.current },
    )
    observer.observe(node)
    return () => {
      window.clearTimeout(revealFallback)
      observer.disconnect()
    }
  }, [])

  return { ref, inView }
}
```

- [ ] **Paso 3: `DemoModal`.** Reemplazar el efecto de las líneas 29-33 por un ajuste durante el render. `title` es `string`, así que comparar es seguro:

```tsx
  // Reinicia la reproducción al abrir o al cambiar de demo (antes: efecto con [open, title]).
  const resetKey = open ? title : null
  const [prevResetKey, setPrevResetKey] = useState(resetKey)
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey)
    if (resetKey !== null) {
      setProgress(0)
      setPlaying(true)
    }
  }
```

- [ ] **Paso 4: `DestacadosCarousel`.** Reemplazar el efecto de las líneas 50-52 por:

```tsx
  // Si el máximo baja (menos profesionales o más columnas), el índice queda fijado en él.
  if (indice > maximo) setIndice(maximo)
```

Va inmediatamente después de calcular `maximo` y antes del `return null`. Así se mantiene el comportamiento anterior: el índice queda fijado de forma permanente.

- [ ] **Paso 5 (verde):** comando del paso 1 (esperado: 0 avisos), `npx tsc -b` y `npm run test:run:ci -- Marketplace ComoFunciona Hero`. Esperado: PASS. Si `ComoFunciona` o `Hero` no tienen tests, se anota y se cubre en Playwright al cerrar el lote.

### Tarea 3: `AdminDataTable`

**Archivos:**
- Crear: `src/portal/admin/components/data/AdminDataTable.test.tsx`
- Modificar: `src/portal/admin/components/data/AdminDataTable.tsx:13-18`

- [ ] **Paso 1: test de caracterización** (pasa con el código actual):

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AdminDataTable } from './AdminDataTable'

type Row = { id: string }
const rows = (n: number, prefix = 'r') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}` }))
const columns = [{ id: 'id', header: 'ID', cell: (row: Row) => row.id }]

function Tabla({ data }: { data: Row[] }) {
  return <AdminDataTable rows={data} columns={columns} rowKey={(row) => row.id} pageSize={2} itemLabel="filas" />
}

describe('AdminDataTable paginación', () => {
  it('vuelve a la página 1 cuando cambian las filas', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Tabla data={rows(6)} />)
    await user.click(screen.getByRole('button', { name: 'Ir a la página 3' }))
    expect(screen.getByText('Mostrando 5 a 6 de 6 filas')).toBeInTheDocument()
    rerender(<Tabla data={rows(6, 'x')} />)
    expect(screen.getByText('Mostrando 1 a 2 de 6 filas')).toBeInTheDocument()
  })

  it('mantiene la página si las filas son las mismas aunque cambie la referencia', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Tabla data={rows(6)} />)
    await user.click(screen.getByRole('button', { name: 'Ir a la página 2' }))
    rerender(<Tabla data={rows(6)} />)
    expect(screen.getByText('Mostrando 3 a 4 de 6 filas')).toBeInTheDocument()
  })
})
```

- [ ] **Paso 2:** ejecutar `npm run test:run:ci -- AdminDataTable`. Esperado: PASS (2), porque fija el comportamiento actual. Para comprobar que el test sirve, comentar temporalmente `useEffect(() => { setPage(1) }, [rowIdentity])`, verlo fallar (FAIL en el primer test) y restaurarlo.
- [ ] **Paso 3: refactor.** Reemplazar el estado y los dos efectos (líneas 13-18):

```tsx
  // La página se reinicia cuando cambia el conjunto de filas y se ajusta al total de páginas.
  const rowIdentity = rows.map(rowKey).join('|')
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const [pageState, setPageState] = useState({ page: 1, rowIdentity })
  if (pageState.rowIdentity !== rowIdentity) setPageState({ page: 1, rowIdentity })
  else if (pageState.page > pageCount) setPageState({ page: pageCount, rowIdentity })
  const page = pageState.rowIdentity === rowIdentity ? Math.min(pageState.page, pageCount) : 1
  const setPage = (next: number) => setPageState({ page: next, rowIdentity })
```

Quitar `useEffect` del import si queda sin uso. `visibleRows` y el resto no cambian.

- [ ] **Paso 4 (verde):** `npx eslint src/portal/admin/components/data/AdminDataTable.tsx` (esperado: 0 avisos), `npx tsc -b` y `npm run test:run:ci -- AdminDataTable admin`. Esperado: AdminDataTable PASS y en admin solo los 8 fallos de la línea base.

### Tarea 4: `AdminTutorialDialog`

**Archivos:**
- Modificar: `src/portal/admin/tutoriales/AdminTutorialDialog.tsx:106-113, 168-170`
- Test: `src/portal/admin/tutoriales/AdminTutorialsScreen.test.tsx` (existente; solo se lee)

- [ ] **Paso 1:** revisar si `AdminTutorialsScreen.test.tsx` ya cubre editar un tutorial (formulario cargado con sus datos) y crear otro a continuación (formulario vacío). Si no lo cubre, agregar al final del `describe` existente un test que abra "Editar" en un tutorial, cierre, abra "Nuevo tutorial" y compruebe que el campo título está vacío. Debe seguir el estilo y los mocks del archivo. El test pasa con el código actual; para comprobar que sirve, comentar temporalmente `setForm(...)` en el efecto y verlo fallar.
- [ ] **Paso 2: refactor.** Reemplazar el efecto (líneas 106-113) por:

```tsx
  // Reinicia el formulario al abrir, al cambiar de tutorial o cuando cambia el módulo por
  // defecto con el diálogo abierto (antes: efecto con [defaultModule, open, tutorial]).
  // El valor inicial `null` fuerza el reinicio en el primer render si se monta abierto.
  const [prevReset, setPrevReset] = useState<{ open: boolean; tutorial: AdminTutorialDto | null; defaultModule: string } | null>(null)
  if (!prevReset || prevReset.open !== open || prevReset.tutorial !== tutorial || prevReset.defaultModule !== defaultModule) {
    setPrevReset({ open, tutorial, defaultModule })
    if (open) {
      setForm(tutorial ? fromTutorial(tutorial, defaultModule) : blankTutorial(defaultModule))
      setErrors({})
      setError('')
      setSaving(false)
    }
  }
```

`savingRef` no se puede tocar durante el render. En `save`, después de `onClose()` en la rama de éxito, agregar `savingRef.current = false`. La rama de error ya lo hace. Así, al reabrir, `savingRef` está en `false`, igual que con el efecto anterior.

- [ ] **Paso 3 (verde):** `npx eslint src/portal/admin/tutoriales` (esperado: 0 avisos en `AdminTutorialDialog.tsx`), `npx tsc -b` y `npm run test:run:ci -- AdminTutorials`. Esperado: PASS.

### Tarea 5: `ServicioFormDialog`

**Archivos:** `src/portal/colaborador/perfil/ServicioFormDialog.tsx:113-119`

- [ ] **Paso 1:** comprobar que `ServiciosEditor.test.tsx` cubre reabrir el diálogo con otro servicio (o crear después de editar). Si no, agregar un test en ese archivo con su estilo: editar el servicio A, cerrar, abrir "nuevo servicio" y comprobar que el nombre está vacío. Verlo fallar comentando `setValores(...)` en el efecto, y restaurar.
- [ ] **Paso 2: refactor.** Reemplazar el efecto con su `eslint-disable` por:

```tsx
  // Solo se reinicializa el formulario cuando el dialog se abre, no en cada cambio de props.
  const [prevAbierto, setPrevAbierto] = useState(abierto)
  if (abierto !== prevAbierto) {
    setPrevAbierto(abierto)
    if (abierto) {
      setValores(valoresIniciales(servicio, iconKeyInicial))
      setIntentoGuardar(false)
    }
  }
```

Al montar con `abierto=true`, el estado inicial ya es `valoresIniciales(servicio, iconKeyInicial)` (línea 102), así que no hace falta forzar el reinicio en el primer render.

- [ ] **Paso 3 (verde):** `npx eslint src/portal/colaborador/perfil/ServicioFormDialog.tsx` (esperado: 0 avisos), `npx tsc -b` y `npm run test:run:ci -- ServiciosEditor ServicioForm EditarPerfil`. Esperado: PASS. `ServiciosEditor › ambiguous creation` es intermitente bajo carga; si falla, se vuelve a correr aislado.

### Tarea 6: verificación, spec y commit

- [ ] **Paso 1: actualizar el spec.**
  - Sección 3: el lote 3 se saltó (`AdminRegistrationDialog` es código muerto desde ADM-S2-02 y escribe en la semilla admin).
  - Lista de archivos del lote 4 y exclusiones, como en las restricciones globales de este plan.
  - Fila 3 de la tabla de lotes marcada como "saltado".
- [ ] **Paso 2:** suite completa `npm run test:run:ci` (esperado: solo los 8 fallos de la línea base), lint (esperado: 0 errores / 56 avisos), `npm run build:ci`, `git diff --check`.
- [ ] **Paso 3:** Playwright de producción, con el backend en `:18000` y `npm run preview:ci` en `:15173` levantados a mano. Ejecutar con `SAFE_PLAYWRIGHT_EXTERNAL_SERVERS=1 SAFE_PLAYWRIGHT_PRODUCTION=1 SAFE_PLAYWRIGHT_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx playwright test`. Esperado: 34 pasan, 18 se saltan y falla solo `email-verification` (por el entorno).
- [ ] **Paso 4:** `git fetch origin`. Si `origin/main` tocó estos archivos, detenerse. Si no, hacer stage solo de los archivos de este lote, más el spec y este plan, y commitear.
