# BOOT-01 — Reconnaissance y baseline reproducible

## Alcance y procedencia

Snapshot capturado el 2026-09-01 contra el commit base `5c92495`. Esta fase describe el frontend existente; no convierte sus mocks en contratos definitivos ni resuelve decisiones de producto.

Comandos reproducibles:

```bash
node scripts/reconnaissance.mjs
node --test scripts/reconnaissance.test.mjs
cd frontend
npm run build
```

Entorno observado: Node.js `v24.18.0`, npm `11.16.0`. El frontend declara solo `dev`, `build` y `preview`; lint y suite frontend aún no están disponibles.

## Forma del repositorio

- Frontend rastreado: 248 archivos; 241 están bajo `src/` o `public/`.
- Backend rastreado: 0 archivos.
- Rutas React únicas: 56, incluidas 12 públicas explícitas, `/app`, sus rutas hijas y fallbacks. El conjunto completo está versionado en `references/FRONTEND_ROUTES.json`; el checker termina con código 1 si la implementación diverge.
- Superficies críticas comprobadas por el script: 16; no falta ninguna.
- El build base procesa 2.095 módulos y genera un chunk JavaScript principal de aproximadamente 1,14 MB.

Los artefactos originales `SAFE-main.zip`, `SAFE_dump(3).sql`, `SAFE_ERD(2).pdf` y `SAFE_ERD_explicacion(2).pdf` no están presentes en el checkout. Los inventarios SQL y SRS del roadmap son evidencia derivada y no pueden cotejarse nuevamente contra los binarios originales hasta que esos artefactos estén disponibles. Esto no bloquea `BOOT-01`, pero sí debe resolverse antes del baseline Alembic que dependa del dump.

## Rutas y autorización visible

- Públicas: `/`, `/como-funciona`, `/planes`, `/acerca`, `/trabaja-con-safe`, `/postulacion`, `/contacto`, `/terminos`, `/privacidad`, `/login`, `/recuperar` y `/signup`.
- Protegidas: `/app` usa `RequireAuth`; una sesión ausente redirige a `/login` conservando el origen.
- Por rol: rutas Admin, Colaborador y Empresa se filtran con `RoleRoute` en el cliente.
- Fallbacks: una ruta pública desconocida vuelve a `/`; una ruta hija desconocida de `/app` vuelve a `dashboard`.

Estos guards son UX, no autorización. El backend futuro debe validar sesión, rol, permiso y ownership en cada caso de uso.

## Estado, mocks y contratos actuales

| Superficie | Fuente actual | Happy path | Vacío/error observable | Frontera mínima futura |
|---|---|---|---|---|
| Identidad | `auth/AuthContext.tsx` | `login`, `logout`, actualización de perfil y MFA | ausencia de usuario redirige; hook fuera del provider lanza error | credenciales → sesión opaca + proyección de usuario; `401/403`; rotación/revocación transaccional |
| Empresa y finanzas | `PortalDataContext.tsx`, `types.ts`, `semilla-portal.ts` | empresa activa, altas/parches, registros versionados e indicadores | empresa sin registros; estados `BORRADOR/VIGENTE/REEMPLAZADO`; IDs inexistentes hoy pueden no producir error estable | comandos separados por caso de uso; autorización por empresa; conflictos/validación estables; transacción por versión |
| Obligaciones y simulaciones | seeds + `obligaciones/calculo.ts` + `simulador/calculo.ts` | calendario, cumplimiento y ejecución de escenarios | catálogos no aplicables, registro vigente ausente, fechas/entradas inválidas | DTO agregado, reglas autoritativas y error de estado; escritura atómica de resultado y entradas |
| Suscripción y pagos | `PortalDataContext.tsx`, `plan/calculo.ts` | cambio/cancelación de plan y métodos de pago | método inválido o único no eliminable; pagos `PAGADO/RECHAZADO` | tokenización, idempotencia, precios server-side y transacción; nunca aceptar totales del navegador |
| Marketplace | catálogos, `marketplace/calculo.ts`, solicitudes en Portal context | filtro, slots y envío de solicitud | perfil ausente, lista vacía o solicitud rechazada devuelve estado recuperable | búsqueda paginada; ownership, disponibilidad y transición de estado validadas; reserva atómica |
| Colaborador | `colaborador/semilla.ts`, Portal context y `colaborador/calculo.ts` | perfil, servicios, disponibilidad, aceptar/rechazar y citas | solapamientos, rango inválido, solicitud ya respondida, colecciones vacías | comandos específicos con role/ownership; exclusión de solapamientos y cita en una transacción |
| Administración | `admin/data/AdminDataContext.tsx`, `semilla.json`, `admin/types.ts` | colecciones, revisión, estados y configuración | validaciones locales; operaciones genéricas pueden silenciar ID ausente | endpoints de dominio específicos, step-up para acciones sensibles y auditoría; nunca CRUD arbitrario por nombre de colección |

Se detectaron dos persistencias en navegador: la sesión mock usa `localStorage` (`safe.auth.user`) y la preferencia visual del portal usa `localStorage` (`safe.portal.tema`). Los datos de negocio del portal y administración viven en memoria: un refresh reinicia sus mutaciones a las semillas, mientras conserva esas dos preferencias locales.

## Lógica que debe abandonar el navegador

- `financiero/calculo.ts`: balances, indicadores, diagnóstico y salud financiera.
- `obligaciones/calculo.ts`: vencimientos y estado tributario.
- `simulador/calculo.ts`: registro vigente y ejecución de escenarios.
- `marketplace/calculo.ts`: filtros, orden, paginación y slots.
- `plan/calculo.ts`: módulos, uso, validación de métodos y paginación de pagos.
- `colaborador/calculo.ts`: KPIs, aceptación, disponibilidad y solapamientos.

El frontend puede conservar formato y estado de presentación. Dinero, fórmulas, límites, ownership, disponibilidad, transiciones e idempotencia pasan a backend en sus fases propietarias.

## Hotspots Git normalizados

El script normaliza las rutas anteriores a la mudanza (`src/`, `public/`) con las actuales (`frontend/...`). Principales archivos presentes:

| Archivo | Commits observados |
|---|---:|
| `frontend/src/App.tsx` | 51 |
| `frontend/src/portal/PortalDataContext.tsx` | 17 |
| `frontend/src/portal/types.ts` | 14 |
| `frontend/src/components/Hero.tsx` | 11 |
| `frontend/src/portal/indicadores/IndicadoresScreen.tsx` | 10 |
| `frontend/src/portal/obligaciones/ObligacionesScreen.tsx` | 10 |
| `frontend/src/index.css` | 9 |
| `frontend/src/portal/dashboard/DashboardScreen.tsx` | 9 |
| `frontend/src/portal/plan/PlanScreen.tsx` | 9 |
| `frontend/src/portal/simulador/SimuladorScreen.tsx` | 9 |

`frontend/src/portal/data/mock-portal-data.ts` aparece con 17 commits históricos, pero ya no existe; su responsabilidad fue absorbida por las semillas y contexts actuales. El reporte marca cada hotspot con `present: true/false` para evitar confundir historia con superficie vigente.

## Riesgos y gates posteriores

- `AuthContext` permite que el llamador entregue un `AuthUser` completo y lo persiste en `localStorage`; no es una frontera confiable.
- `Partial<...>` y mutaciones genéricas de Admin no deben traducirse a mass assignment en API.
- Fechas `HOY_*` están fijadas a `2026-08-13`; backend deberá usar reloj inyectable y UTC, mostrando `America/Guayaquil` donde corresponda.
- Seeds usan `crypto.randomUUID()` y estado en memoria; sirven para UX, no para fixtures deterministas de integración.
- El bundle supera 500 kB; queda como baseline para fases de performance, sin optimización prematura.
- Las discrepancias ya registradas en `04_DATABASE_RECONCILIATION.md` permanecen abiertas para sus fases propietarias; `BOOT-01` no tomó decisiones funcionales.
