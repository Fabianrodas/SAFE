# Refactor del frontend: componentes compartidos y buenas prácticas

- **Fecha:** 2026-10-03
- **Alcance:** `frontend/src`
- **Tipo:** refactor sin cambios de comportamiento ni visuales

## Objetivo

Reducir duplicación y corregir malas prácticas del frontend sin alterar lo que ve o hace el usuario:

1. Una sola base para diálogos y drawers (lógica de foco, Escape, capas y scroll).
2. Adoptar los componentes compartidos que ya existen donde hoy se copia el markup.
3. Eliminar los avisos de ESLint corregibles fuera de las zonas excluidas.
4. Partir los archivos más grandes y dividir el bundle por portal.

**Criterio de éxito:** cada lote pasa Vitest, ESLint (sin avisos nuevos y con menos avisos que antes), `npm run build:ci` y Playwright de producción, sin modificar los tests existentes salvo imports movidos.

## Restricciones

- **No tocar mocks ni semillas:** `portal/data/semilla-portal.ts`, `portal/admin/data/semilla.json`, `PortalDataContext.tsx`, `AdminDataContext.tsx` y la lógica `SAFE_MOCK` (paso de pago de `ReservaModal.tsx`, `MetodosPagoScreen.tsx`, `plan/catalogo.ts`). Las fases del roadmap los reemplazan.
- **No tocar la fase en curso ADM-S6-10:** `AdminAuditScreen.tsx`, `AdminIncidentDrawer.tsx`, `AdminSecurityAlertsContext.tsx`.
- **No tocar Indicadores** (`portal/indicadores/*`): sigue con datos mock según el roadmap.
- **Cero cambio visual:** las clases finales renderizadas deben ser equivalentes. El admin conserva `admin.css`; el portal conserva sus clases Tailwind.
- **No tocar `src/components/ui` (shadcn)**, salvo mover `buttonVariants` a su propio archivo (lote 4).
- **Lotes chicos:** un commit por lote, `git fetch` antes de cada uno. Si Fabián modificó un archivo del lote, se rebasa primero y se revalida.

## Diseño

### 1. Base de overlays

**Situación actual:**
- `portal/plan/useAccessibleDialog.ts` (8 modales) modifica `body.style.overflow` directamente, sin contador ni pila de capas. Con dos diálogos anidados, Escape cierra ambos y cerrar uno libera el scroll aunque el otro siga abierto.
- `portal/admin/components/ui/useAdminOverlay.ts` hace lo mismo, pero con contador de scroll y pila de capas.
- `portal/colaborador/solicitudes/dialogScrollLock.ts` contiene esas utilidades compartidas, aunque vive dentro de un módulo de feature.

**Cambios:**
- `src/components/ui/overlay/layers.ts`: se mueve `dialogScrollLock.ts` sin cambios de lógica (`acquireDialogLayer`, `acquireBodyScrollLock`). El archivo viejo se reduce a una reexportación.
- `src/components/ui/overlay/useOverlay.ts`: un hook `useOverlay(open, onClose) → { dialogRef, titleRef }` que unifica ambos hooks:
  - foco inicial en el título;
  - trampa de Tab que ignora elementos `disabled` y `aria-hidden="true"`;
  - Escape solo si el overlay es la capa superior;
  - bloqueo de scroll con contador;
  - devolución del foco al cerrar;
  - `onClose` leído desde ref.
- `useAccessibleDialog` y `useAdminOverlay` quedan como reexportaciones de una línea para no romper ramas en curso. Se eliminan en un lote posterior, cuando no queden imports.
- `src/components/ui/dialog.tsx`: componente `Dialog` **solo del portal** con `open`, `onClose`, `title`, `className?` (ancho del panel) y `children`. Reproduce exactamente el markup y las clases que copiaban los modales del portal (fondo `bg-navy-900/65 backdrop-blur-sm`, panel `rounded-2xl … shadow-[var(--shadow-float)]`, botón de cerrar con `aria-label="Cerrar"`).
  - *Decisión del plan:* no hay variante `admin`. El markup BEM de `admin.css` no comparte nada con el del portal, así que una variante no eliminaría duplicación. `AdminDialog` y `AdminDrawer` conservan su markup y reutilizan la lógica a través de `useAdminOverlay` → `useOverlay`.
- **Migración a `<Dialog>`:** `CancelarSuscripcionModal`, `MetodoPagoModal`, `CambiarPlanModal`, `EliminarCuentaModal`, `ConfigurarRecordatorioDialog`, `DesactivarRecordatorioDialog`, `EliminarCuentaColaboradorModal`.
- **Solo hook, sin `Dialog`** (layouts con scroll y `flex-col` distintos): `RechazarSolicitudDialog`, `AceptarSolicitudDialog`, `DetalleSolicitudPanel`; `VideoModal` ya lo usa vía `useAccessibleDialog`.
- **Sin cambios:** `ServicioFormDialog` (restauración de foco de respaldo propia), `MobileNavigationDrawer` (cierre por media query; solo cambia el import de `layers`), `DemoModal` (landing pública) y `ReservaModal` (por `SAFE_MOCK`).

**Pruebas (TDD):** `useOverlay.test.tsx` con foco inicial, Escape solo en la capa superior con dos overlays anidados, ciclo de Tab en ambos sentidos, el scroll se mantiene bloqueado hasta cerrar el último y el foco vuelve al disparador. `dialog.test.tsx` cubre rol, `aria-labelledby`, clases del panel y cierre por fondo, botón y Escape. Los tests existentes de cada modal deben pasar sin cambios.

### 2. Card y tonos de estado

- `Card`/`AdminCard` y `KpiCard`/`AdminKpiCard` **se mantienen separados**: no comparten lógica y pertenecen a sistemas visuales distintos.
- **Adopción de `<Card>`:** de las tarjetas en línea del portal, solo 9 coinciden exactamente con lo que renderiza `Card` (`rounded-xl border border-line bg-card` + `p-5`/`p-6`). Esas se reemplazan por `<Card>` y se verifica que el resultado de `cn(...)` es idéntico. El resto (borde `border-line/70`, otro radio o padding) se deja como está.
- `portal/admin/lib/status-tone.ts`: se extrae `getAdminStatusTone` como función pura exportada y `AdminStatusBadge` la importa. No se aplica al portal, porque sus mapas de color por módulo (por ejemplo, `obligaciones/estado-estilo.ts`) son decisiones de diseño deliberadas.

**Pruebas:** `status-tone.test.ts`, con un caso por grupo de tono y el valor por defecto `neutral`. Para las tarjetas, los tests existentes de cada pantalla tocada y una revisión del diff de clases.

### 3. Avisos de ESLint

**Línea base:** 0 errores y 70 avisos.

- **`AdminRegistrationDialog.tsx`, 33 avisos "Cannot create components during render":** los componentes internos se mueven a nivel de módulo y reciben por props lo que hoy toman del cierre. Esto también corrige la pérdida de foco y estado que causa recrearlos en cada render.
- **`setState` síncrono en efectos (fuera de las zonas excluidas):** `DemoModal`, `useReveal`, `AdminDataTable`, `AdminSettingsScreen`, `AdminCommunicationDialog`, `AdminContentScreen`, `AdminEmailTemplateDialog`, `AdminTutorialDialog`, `AdminRegistrationDialog`, `ServicioFormDialog`, `CompararPeriodosScreen`, `FinancieroScreen`, `NuevaCargaScreen`, `DestacadosCarousel`, `HistorialPagosScreen` y `SimuladorScreen`. En cada caso se aplica lo que corresponda: estado derivado en el render, reset mediante `key`, o mover la actualización al manejador del evento. Si un caso no admite una corrección limpia sin cambiar el comportamiento, se deja con un comentario que explique por qué.
- **`react-refresh/only-export-components`:** mover a archivos propios las constantes y hooks exportados junto a componentes (`components/ui/button.tsx` → `buttonVariants`; `auth/AuthContext.tsx` → `useAuth` y similares; `components/AuthPhotoPanel.tsx`; `App.tsx`). Los imports se actualizan en todo el código.
- **`exhaustive-deps`** en `useReveal` y `FinancieroScreen`: se corrigen las dependencias.

**Se mantienen los avisos de:** `PortalDataContext`, `AdminDataContext`, `ReservaModal`, `IndicadoresPrincipalesScreen`, `AdminAuditScreen`, `AdminIncidentDrawer` y `AdminSecurityAlertsContext`.

### 4. Archivos grandes y división del bundle

En todos los casos se mantienen las props públicas, las rutas, los textos y los `data-testid`.

- **`App.tsx` (632 líneas):** las rutas se mueven a `src/routes/` en un archivo por portal (`public`, `empresa`, `colaborador`, `admin`). Las pantallas se cargan con `React.lazy` y un `Suspense` con el fallback de carga existente. Los guards (`RequireAuth`, `AdminMfaRouteGuard`) conservan su orden. Objetivo: que desaparezca el aviso del chunk principal de ~1.27 MB.
- **`EditarPerfilScreen.tsx` (1066):** cada sección del formulario pasa a un componente en `colaborador/perfil/editar/`. El estado, la validación y el guardado se quedan en la pantalla y se pasan por props.
- **`EmpresaRegistrarScreen.tsx` (648):** separar pasos y secciones del formulario con el mismo criterio.
- **`ReservaModal.tsx` (1108):** extraer solo las vistas de los pasos que no son pago. El paso de pago `SAFE_MOCK` y su lógica no cambian.

**Pruebas:** los tests existentes de cada pantalla y Playwright de producción sobre los flujos de perfil, registro, reserva y navegación entre portales.

## Lotes y orden

| # | Lote | Commit |
|---|------|--------|
| 1 | Overlay compartido y migración de modales | `refactor(frontend): unificar overlays en useOverlay y Dialog` |
| 2 | `status-tone` y adopción de `Card` | `refactor(frontend): reutilizar Card y extraer tonos de estado admin` |
| 3 | `AdminRegistrationDialog` | `refactor(frontend): sacar componentes internos del registro admin` |
| 4 | `setState` en efectos, `only-export-components`, dependencias | `refactor(frontend): corregir avisos de hooks y exports` |
| 5 | Rutas y carga diferida | `refactor(frontend): separar rutas por portal con carga diferida` |
| 6 | Partir pantallas grandes | `refactor(frontend): dividir pantallas grandes en subcomponentes` |

**Verificación por lote:** `npm run test:run:ci`, `npm run lint` (avisos ≤ los del lote anterior), `npm run build:ci`, Playwright de producción y `git diff --check`.

## Fuera de alcance

- Cambios visuales, de copy o de comportamiento.
- Migrar el admin a Tailwind o quitar `admin.css`.
- Remediar vulnerabilidades de dependencias de npm.
- Las zonas excluidas en "Restricciones".
