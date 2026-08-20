# Plan de implementación del backend de SAFE

> **Para agentes implementadores:** ejecutar fase por fase, con revisión al cerrar cada corte vertical. Usar `superpowers:subagent-driven-development` o `superpowers:executing-plans` durante la implementación futura; este documento no autoriza implementar backend ni retirar mocks ahora.

**Meta:** convertir el prototipo React en un sistema con FastAPI y PostgreSQL mediante cortes verticales autorizados, compatibles con el contrato HTTP y desplegables en el orden de sus dependencias.

**Arquitectura:** monolito modular con capas `Presentation/API → Application → Domain → Infrastructure`, ocho módulos propietarios (`identity`, `company`, `billing`, `finance`, `tax`, `diagnostics`, `marketplace`, `notifications`) y una superficie `admin` que solo orquesta sus casos de uso públicos. API, worker y scheduler comparten módulos; las reacciones asíncronas nacen del Outbox escrito dentro de la transacción de negocio.

**Stack previsto:** Python, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, PostgreSQL, OpenAPI y cliente TypeScript generado.

**Especificaciones autoritativas:** `backend/ARCHITECTURE.md` y `backend/API_CONTRACT.md` (195 operaciones respaldadas por pantallas/evidencia y ocho gates contractuales).

## Reglas de ejecución

1. El orden Fase 0 → Fase 13 es obligatorio. Una fase puede preparar interfaces para otra, pero no habilitar en producción una operación cuyo gate o dependencia siga abierto.
2. El corte de migración es `Screen → frontend data layer → cliente TypeScript generado → FastAPI`. La data layer selecciona una fuente explícita por flujo o widget; nunca mezcla silenciosamente registros mock y reales.
3. Un mock solo deja el runtime cuando la ruta equivalente está implementada, autorizada por actor y recurso, cubierta por pruebas unitarias/integración/contrato, integrada en la pantalla y validada E2E con errores y concurrencia relevantes. Un `GET` aislado no reemplaza un flujo que también escribe.
4. Las semillas se conservan como golden fixtures durante la migración. Retirarlas del runtime no obliga a perderlas como fixtures de prueba; tampoco se importan a producción sin revisar identificadores, vigencias y calidad de datos.
5. Las rutas detrás de un gate no entran al OpenAPI de producción o responden `404 CONTRACT_GATE_CLOSED` en prototipo hasta que exista decisión escrita, migración y pruebas. Cerrar un gate exige una decisión versionada, no una suposición del equipo.
6. Cada fase mantiene `Decimal`, reloj/UUID inyectables, errores estables, auditoría, ETags/`If-Match`, claves de idempotencia, alcance por empresa y redacción desde su primer caso de uso. La Fase 13 amplía y verifica estas bases; no las introduce tarde.
7. Cada corte termina con OpenAPI sin drift, cliente TypeScript regenerado, pruebas de paridad contra fixtures válidos, feature flag/fuente explícita, E2E de la pantalla y un rollback que vuelve al mock sin contaminar datos reales.

## Gates y momento límite de cierre

| Gate | Debe cerrarse antes de |
|---|---|
| `GATE-ROL` | Habilitar el vocabulario de roles/permisos de Fase 2 y cualquier alta, aprobación o matriz administrativa de Fase 11. |
| `GATE-PLAN` | Activar catálogo autoritativo, administración o cobro de Fase 8; también los entitlements usados por marketplace. |
| `GATE-MARKETPLACE-PAGO` | Habilitar solicitud/reserva, aceptación, liberación de contacto, pago/comisión, cancelación o reembolso de Fase 9. |
| `GATE-FINANZAS` | Crear/editar/publicar/reemplazar registros de Fase 4 y derivar resultados autoritativos en Fases 5 y 7. |
| `GATE-AUDIENCIA` | Publicar/servir tutoriales por audiencia en Fase 10 y administrarlos en Fase 11. |
| `GATE-ARCHIVOS` | Subir/confirmar/servir archivos de postulación, perfil o tutoriales en Fases 9–11. |
| `GATE-CONTACTO` | Persistir o entregar el formulario público de contacto en Fase 10. |
| `GATE-ESTADO-OPERATIVO` | Mostrar telemetría como estado real o habilitar su superficie administrativa en Fases 11 y 13. |

## Orden de dependencias

`fundación → identity → company/autorización → finance → dashboard empresa → tax → diagnostics → billing → marketplace → notifications/jobs → admin → retiro final de mocks → hardening`

Las dependencias decisivas son: identidad antes de autorizar empresas; empresa y finanzas antes del dashboard; finanzas antes de diagnóstico; billing antes de cualquier marketplace pagado; el núcleo transaccional antes de worker/scheduler y entregas; admin llama a módulos propietarios; hardening queda al final, aunque seguridad y pruebas nacen en Fase 1.

## Fase 0 — Preparación del repositorio y decisiones

### Objetivo

Convertir arquitectura y contrato en una cola ejecutable, fijar ownership y cerrar las decisiones necesarias para iniciar sin escribir todavía lógica de negocio.

### Dependencias

- Ninguna fase previa.
- Leer completos `backend/ARCHITECTURE.md` y `backend/API_CONTRACT.md`; registrar sus 195 operaciones como baseline inmutable salvo cambio contractual versionado.
- Crear un registro de decisiones con responsable, fecha límite, rutas afectadas y estrategia de migración para los ocho gates. Priorizar `GATE-ROL` para Fase 2 y `GATE-FINANZAS` para Fase 4; los demás pueden cerrarse antes de su fase límite.

### Backend work

- Definir el layout futuro `backend/app/{bootstrap,shared,modules,admin}`, `backend/tests/{unit,integration,contract,e2e}` y entrypoints API/worker/scheduler sin crearlos en esta fase documental.
- Descomponer las tablas del inventario de endpoints en slices verticales, asignar cada operación a su módulo propietario y prohibir un CRUD administrativo genérico.
- Acordar estrategia de entornos, migraciones forward-only, secretos, ramas/PR, feature flags, despliegue y rollback; definir cómo una ruta gated se excluye del OpenAPI productivo.
- Documentar decisiones de camelCase/snake_case, DTO/ORM separados, IDs, zonas horarias, `DecimalString`, `Money`, `ROUND_HALF_EVEN`, reloj y versionado de eventos.

### Frontend integration

- Inventariar consumidores desde `frontend/src/App.tsx`, `frontend/src/auth/AuthContext.tsx`, `frontend/src/portal/PortalDataContext.tsx`, `frontend/src/portal/admin/data/AdminDataContext.tsx`, `frontend/src/portal/types.ts` y `frontend/src/portal/admin/types.ts`.
- Diseñar una data layer por módulo con fuente `mock|api` explícita y flags por flujo/widget; preparar el mapeo DTO generado → view model sin cambiar pantallas aún.
- Registrar las 12 rutas públicas y 40 protegidas citadas por el contrato como matriz pantalla → operación → fase → E2E.

### Mocks reemplazados

- Ninguno. `semilla-portal.ts`, `colaborador/semilla.ts`, `admin/data/semilla.json`, catálogos, Contexts y login demo permanecen intactos.

### Pruebas

- Validación documental: cada operación del contrato tiene módulo, fase y consumidor; cada gate tiene dueño y criterio de cierre.
- Prueba estática de la matriz: ninguna operación de admin posee datos de otro módulo y ninguna ruta gated está marcada como productiva.
- Baseline de fixtures y screenshots/estados de las pantallas que permita comprobar paridad en fases posteriores.

### Definition of Done

- Existe backlog trazable de las 195 operaciones, los ocho gates y todos los mocks inventariados.
- Ownership, estrategia de gates, despliegue, rollback y fuentes frontend están aprobados.
- No se creó código backend, no se alteró el contrato y no se retiró ningún mock.

## Fase 1 — Fundación del backend, seguridad y pruebas

### Objetivo

Entregar un esqueleto desplegable y testeable que haga obligatorias desde el inicio las fronteras modulares, el contrato, la seguridad transversal y la observabilidad técnica mínima.

### Dependencias

- Fase 0 completa; convenciones y backlog aprobados.
- No requiere gates de producto cerrados, pero debe poder excluir rutas gated del OpenAPI.

### Backend work

- Crear configuración y bootstrap de FastAPI, SQLAlchemy 2, Alembic y PostgreSQL; separar `api.py`, `worker.py`, `scheduler.py` y `dependencies.py`.
- Crear primitivas compartidas: UUID, `Decimal`, `Money`, reloj, unidad de trabajo, errores/envoltorios, paginación, ETag/version técnica, idempotencia, auditoría, Outbox y puertos de adapters. El worker todavía no procesa negocio.
- Implementar health técnico mínimo sin afirmar servicios inexistentes, logging estructurado con correlation/request ID, redacción, métricas y tracing básico. `GATE-ESTADO-OPERATIVO` mantiene estados públicos en `UNKNOWN`.
- Establecer cookies seguras, CORS/origen, CSRF, headers, Argon2id, gestión de secretos, rate-limit interface y dependencias de autenticación/autorización aunque los casos identity lleguen en Fase 2.
- Generar OpenAPI determinista y cliente TypeScript; fijar CI para lint, typecheck, migraciones, unitarias, integración PostgreSQL, contrato y detección de drift.

### Frontend integration

- Introducir en la implementación futura un cliente HTTP común y data layer tipada detrás de los Contexts; normalizar `ApiError`, `401`, `403`, `409`, `412`, `422`, `429` y correlation ID.
- Conectar solo una comprobación técnica no funcional; `App.tsx`, `PortalDataContext.tsx` y `AdminDataContext.tsx` siguen sirviendo datos mock.
- Mantener `frontend/src/portal/configuracion/useTemaPreferencia.ts` en `localStorage`: es una preferencia local, no deuda de backend.

### Mocks reemplazados

- Ninguno de producto. La fundación no justifica retirar semillas, Contexts ni catálogos.

### Pruebas

- Smoke de arranque, migración arriba/abajo en base efímera, rollback de despliegue y health técnico.
- Tests de contrato para sobres, fechas, `DecimalString`, `Money`, paginación, errores, cookies, CSRF, idempotencia, ETags y cliente generado sin drift.
- Tests base de seguridad: origen/CSRF, redacción de secretos, configuración insegura rechazada y límites de request; adapters deterministas de reloj/UUID.
- Test arquitectónico que impide imports de Infrastructure/API desde Domain y acceso a repositorios ajenos.

### Definition of Done

- API vacía de negocio, migraciones y pipeline se despliegan de forma reproducible; OpenAPI/cliente se generan sin drift.
- Las bases de seguridad, auditoría, idempotencia, Outbox y pruebas son reutilizables por todas las fases.
- Ninguna ruta gated se publica y ningún mock de producto se ha retirado.

## Fase 2 — Identidad, sesión y cuenta

### Objetivo

Hacer al servidor autoritativo para usuarios, credenciales, sesión opaca, recuperación, MFA, roles/permisos, perfil y ciclo de acceso.

### Dependencias

- Fase 1 completa.
- Cerrar `GATE-ROL` antes de habilitar roles, permisos, registro y guards basados en servidor; definir mapping de seeds y regla de último admin.

### Backend work

- Implementar el subconjunto identity del área “Público e identidad”: legal de solo lectura, alta, login, logout, `GET /api/v1/auth/me`, recuperación/cambio de contraseña, MFA, preferencias/cuenta y aceptaciones legales según las operaciones exactas del contrato. Excluir expresamente `GET /api/v1/plans`: las páginas públicas conservan el contenido estático vigente y el catálogo contractual se implementa en Fase 8, después de cerrar `GATE-PLAN`.
- Persistir sesiones opacas revocables; rotar al autenticar o cambiar privilegios; aplicar expiración absoluta/inactiva, Argon2id, anti-enumeración, autenticación reciente y rate limits de riesgo.
- Autorizar cada request con rol y permiso efectivos del servidor; auditar login, recuperación, MFA, cambios de cuenta y desactivación sin registrar secretos.
- Implementar estados e idempotencia/ETags indicados por contrato; diferir correo real a un adapter determinista hasta Fase 10 sin fingir entrega.

### Frontend integration

- Reemplazar en `frontend/src/auth/AuthContext.tsx` la hidratación de `safe.auth.user` por cache de `auth/me`; integrar `LoginPage.tsx`, `SignupPage.tsx`, `ForgotPasswordPage.tsx` y logout.
- Mantener `RequireAuth.tsx` y `RoleRoute`/resolutores de `App.tsx` solo como UX; reaccionar a `401/403` sin usarlos como control de seguridad.
- Integrar edición/MFA/desactivación de `portal/configuracion/` y `portal/colaborador/configuracion/` únicamente para comandos identity ya completos; las preferencias de notifications esperan Fase 10.

### Mocks reemplazados

- Identidades demo y selección por correo de `frontend/src/App.tsx`.
- Sesión `safe.auth.user`, `login`, `logout`, `updateUser` y `toggleMfa` locales de `frontend/src/auth/AuthContext.tsx`.
- Éxitos locales de login, signup y recuperación; no se retira todavía el éxito local de contacto/postulación.

### Pruebas

- Unitarias/integración de credenciales, sesión, rotación/revocación, recuperación one-shot, MFA/códigos de recuperación, último admin, roles y permisos.
- Contrato de cookies, CSRF, DTO `AuthUserDto`, `401/403/409/422/429`, anti-enumeración y cliente TypeScript.
- E2E de registro, login, logout, expiración, recuperación, MFA, perfil y desactivación; manipular cache/rol cliente no concede acceso.

### Definition of Done

- Ningún privilegio procede de `localStorage`; la sesión y los permisos son servidor y sobreviven/revocan según contrato.
- Flujos identity están autorizados, auditados, contract-tested e integrados antes de retirar sus mocks.
- Company puede confiar en actor, rol y permiso efectivos en Fase 3.

## Fase 3 — Empresa activa, membresía y autorización de recursos

### Objetivo

Persistir empresas y membresías, resolver empresa activa como preferencia y aplicar alcance anti-IDOR antes de cualquier dato financiero o hijo.

### Dependencias

- Fase 2 completa y `GATE-ROL` cerrado.
- Catálogos corporativos versionados y política de estado/entitlement definidos; billing todavía puede exponer entitlement de prueba determinista, nunca decidido por el cliente.

### Backend work

- Implementar “Empresa y contexto activo”: `GET /api/v1/company-catalogs`, `GET/POST /api/v1/companies`, `GET/PATCH /api/v1/companies/{company_id}` y selección de empresa activa según el contrato.
- Construir `CompanyCatalogsDto` como una lectura agregada autenticada de opciones activas/versionadas (ID, code, label) para actividad económica, cluster industrial, estructura societaria, tipo de contribuyente y régimen tributario; cada régimen declara los tipos válidos. No es company-scoped porque onboarding la consume antes de que exista la primera empresa, y no expone comandos ni superficies admin.
- Modelar empresa, membresía y acceso; validar RUC/unicidad, estado, plan_code y concurrencia. En `CompanyCreate`, actividad/tipo/régimen son obligatorios y compatibles, el cluster no entra en el body y se deriva server-side de la actividad; `corporate_structure_id` es opcional/nullable, solo se deriva con un default único y, si falta, deja onboarding incompleto para edición posterior. `company_id` solicitado nunca equivale a autorización.
- En cada repositorio/caso de uso filtrar actor + empresa + recurso hijo; devolver respuesta no reveladora para IDs fuera de alcance y auditar comandos.
- Exponer una policy reutilizable de membresía/entitlement para finance, tax, diagnostics, marketplace y dashboard.

### Frontend integration

- Integrar `CompanySwitcher.tsx`, identidad de empresa y el slice de empresas/empresa activa de `PortalDataContext.tsx`.
- Conectar `EmpresaScreen.tsx`, `EmpresaRegistrarScreen.tsx` y `EmpresaEditarScreen.tsx`; mapear actividad, régimen y tipo de contribuyente a IDs/códigos estables de `CompanyCatalogsDto`. Mantener `PROVINCIA_OPTIONS` y `SI_NO_OPTIONS` como presentación local.
- Mantener los demás slices de `semilla-portal.ts` detrás de sus fuentes explícitas; cambiar empresa invalida caches por `company_id` y nunca fusiona datos.

### Mocks reemplazados

- `empresasSemilla`, `empresaSemilla` y `empresaActivaId` del slice company en `semilla-portal.ts`/`PortalDataContext.tsx`.
- IDs, iniciales, unicidad RUC y reloj generados por las pantallas de empresa.
- Retirar únicamente `ACTIVIDAD_ECONOMICA_OPTIONS`, `REGIMEN_TRIBUTARIO_OPTIONS` y `TIPO_CONTRIBUYENTE_OPTIONS` cuando `GET /api/v1/company-catalogs` esté implementado y contract-tested. `PROVINCIA_OPTIONS` y `SI_NO_OPTIONS` permanecen locales; cluster/estructura no se inventan como campos del alta.

### Pruebas

- Unitarias de invariantes de empresa/membresía y transición de empresa activa.
- Integración de constraints, concurrencia de edición y filtrado actor+company+child.
- Matriz IDOR entre dos empresas, usuarios sin membresía, membresía revocada, empresa suspendida y plan sin entitlement.
- Contrato/E2E del agregador pre-company, relaciones tipo↔régimen, selector, alta sin campo de estructura, cluster derivado, onboarding incompleto cuando no hay default único, detalle, edición, `401/403/404/409/412/422` e invalidación de caches; comprobar que la lectura no requiere membresía ni concede permisos admin.

### Definition of Done

- Empresa activa es preferencia, no autorización; todos los accesos se revalidan en servidor.
- Las pantallas company operan sin seeds ni mutaciones locales y conservan paridad/error handling.
- La policy de alcance está disponible y es obligatoria para los módulos posteriores.

## Fase 4 — Finanzas, versiones, indicadores y benchmarks

### Objetivo

Hacer autoritativos los registros financieros por empresa/período/versión, conceptos/valores, magnitudes derivadas, indicadores, fórmulas financieras, asociaciones y benchmarks, además de la publicación/reemplazo atómico.

### Dependencias

- Fases 1–3 completas.
- Cerrar `GATE-FINANZAS` antes de exponer creación, edición o `publish`: unicidad, corrección, editores, tolerancia, versión de negocio y efectos derivados deben estar decididos y versionados.

### Backend work

- Implementar “Registros financieros”: lista, creación de borrador, detalle, patch de borrador, publicación/reemplazo y comparación para `/api/v1/companies/{company_id}/finance/...`.
- Implementar bajo ownership finance las rutas screen-driven `/api/v1/companies/{company_id}/indicators`, selección y comparación, con permisos `finance.*`; `indicators/health` queda para diagnostics en Fase 7.
- Usar `Decimal`/`NUMERIC`, moneda y redondeo contractual; persistir versión de negocio separada de `version` técnica, snapshots y auditoría.
- Implementar creación, corrección, publicación y reemplazo con la semántica que apruebe `GATE-FINANZAS`; aplicar los locks/optimistic concurrency, constraints, idempotencia, auditoría y Outbox que esa decisión requiera. No asumir inmutabilidad ni corrección in place antes del cierre documentado del gate.
- Migrar totales, balance, magnitudes, 23 indicadores MVP, fórmulas y umbrales/semáforos propios de cada indicador, asociaciones y benchmarks desde `financiero/calculo.ts` e `indicadores/`; la tolerancia aprobada es parámetro versionado. Los pesos y umbrales del score de salud no forman parte de `IndicatorDefinitionDto` ni de rutas finance: permanecen para diagnostics en Fase 7. Implementar parser/AST controlado para fórmulas financieras sin `eval`/`exec` y publicar outputs versionados para diagnostics.
- Compartir únicamente el puerto/parser técnico de expresiones: finance conserva sus reglas financieras; tax y diagnostics conservarán respectivamente sus fórmulas tributarias y de escenarios/resultados en sus fases.

### Frontend integration

- Integrar `FinancieroScreen.tsx`, `NuevaCargaScreen.tsx`, `DetalleRegistroScreen.tsx` y `CompararPeriodosScreen.tsx` mediante cliente generado.
- Conectar resultados, selección y comparación de `portal/indicadores/` a DTOs finance; colores/formato continúan en frontend y la salud/diagnóstico visible permanece en fuente explícita hasta Fase 7.
- Mantener wizard, draft visual, formatos y gráficos; retirar UUID/reloj/versión/estado definitivos del cliente y mostrar conflictos `409/412` recuperables.
- Permitir preview cliente de `financiero/calculo.ts` solo rotulado como no autoritativo hasta comparar golden fixtures; el guardado/publicación siempre usa respuesta servidor.

### Mocks reemplazados

- `registrosFinancierosSemilla` y sus mutaciones `addRegistroFinanciero`/`updateRegistroFinanciero` del slice finance.
- Versiones, estados, fechas, IDs, totales y validación de balance generados en `wizard-steps.ts`, `NuevaCargaScreen.tsx` y `PortalDataContext.tsx`.
- La parte contable e indicadora autoritativa de `financiero/calculo.ts`, `indicadores/benchmarks.ts`, definiciones/umbrales propios del indicador y selección principal; pesos/umbrales de salud, salud, riesgos y recomendaciones permanecen hasta Fase 7.

### Pruebas

- Unitarias monetarias con strings decimales, escalas, `ROUND_HALF_EVEN`, balance, nulos/rangos, parser financiero, magnitudes, indicadores, asociaciones y benchmarks.
- Integración de la semántica aprobada para corrección/publicación/reemplazo: invariantes de versiones, dos comandos simultáneos sobre el mismo período, `If-Match`, idempotencia, auditoría, efectos derivados y rollback total; incluir pruebas que rechacen explícitamente las transiciones prohibidas por la decisión del gate.
- Contrato de `FinancialRecordDto`, `FinancialComparisonDto`, `IndicatorDto`, `IndicatorDefinitionDto` sin campos de peso de salud, selección/comparación, errores y cliente; golden parity de los 23 indicadores MVP y registros seed válidos.
- E2E de crear borrador, reanudar, editar, publicar y solicitar una corrección conforme a la semántica aprobada en `GATE-FINANZAS`; verificar la transición o rechazo esperado, la auditoría y los efectos derivados correspondientes, además de listar, detalle, comparar e IDOR cruzado.

### Definition of Done

- El servidor aplica la semántica de corrección/publicación/reemplazo aprobada en `GATE-FINANZAS` y decide importes, balance, estado y versiones; ningún registro financiero persistente nace de reloj/UUID cliente.
- Lecturas y mutaciones finance están autorizadas, contract-tested, integradas y probadas bajo concurrencia antes del retiro del slice mock.
- Diagnostics puede consumir mediante la interfaz pública snapshots, indicadores y benchmarks financieros estables/versionados, sin acceso a tablas finance.

## Fase 5 — Dashboard de empresa sobre company y finance

### Objetivo

Migrar los widgets company/finance —incluidos indicadores principales financieros— mediante endpoints propietarios y preparar la composición futura de `CompanyDashboardDto`, sin activar el agregador contractual antes de que existan tax, diagnostics y notifications.

### Dependencias

- Fases 3 y 4 completas; por ello identidad precede autorización y company+finance preceden cualquier composición de dashboard.
- `GATE-FINANZAS` cerrado. Tax, diagnostics y notifications no existen aún, por lo que `GET /api/v1/companies/{company_id}/dashboard` permanece fuera del OpenAPI productivo/inactivo hasta Fase 10.

### Backend work

- No implementar ni activar todavía `GET /api/v1/companies/{company_id}/dashboard`: `CompanyDashboardDto` exige `main_indicators`, `health`, `upcoming_obligations`, `unread_notifications` y `alerts`, y `[]`, `0` o `null` afirmarían ausencia en dominios aún no implementados.
- Servir widgets company/finance con las rutas propietarias ya contractuales (`GET /api/v1/companies/{company_id}`, lista/detalle/comparison de registros y `/indicators...` con permisos finance) y sus DTOs, sin inventar un endpoint parcial ni una variante de `CompanyDashboardDto`.
- Definir y probar interfaces de lectura/builders por módulo, corte temporal, cache e invalidación para que Fase 10 componga el agregador completo sin consultar tablas ajenas.

### Frontend integration

- Conectar en `DashboardScreen.tsx`, `FinancialChart.tsx` y tarjetas company/finance solo los widgets con paridad, consumiendo endpoints owner mediante la data layer.
- `IndicatorsTable.tsx` consume outputs finance; salud, `ObligationsTable.tsx`, alertas y contadores conservan fuente mock explícita y badge de data source interno/feature flag; no mezclar filas mock con API ni llamar al agregador incompleto.
- Mantener geometría, iconos, tonos y formato como view models frontend.

### Mocks reemplazados

- Empresa, KPIs contables, series e indicadores principales financieros del dashboard en `semilla-portal.ts`.
- No se retiran todavía salud/diagnóstico, obligaciones, notificaciones ni alertas seed; el endpoint compuesto aún no está activo.

### Pruebas

- Integración de los endpoints owner con autorización/IDOR, períodos sin datos, varias versiones y cache invalidation tras publicación.
- Unitarias de las interfaces/builders de composición, incluido el rechazo a construir `CompanyDashboardDto` cuando falte cualquier fuente obligatoria; el test de contrato completo queda en Fase 10.
- Golden parity de KPIs/series y E2E por widget que demuestra qué fuente está activa y que no se solicita el agregador diferido.

### Definition of Done

- Los widgets company/finance sirven datos coherentes y autorizados desde endpoints propietarios, sin depender de cálculos cliente.
- Solo los widgets cubiertos han abandonado mocks; el resto conserva fallback explícito hasta su fase.
- `GET /api/v1/companies/{company_id}/dashboard` permanece inactivo/fuera del OpenAPI productivo, y los builders permiten incorporar tax, diagnostics y notifications sin violar ownership en Fase 10.

## Fase 6 — Tax, obligaciones, vencimientos y cumplimiento

### Objetivo

Hacer autoritativos catálogo, aplicabilidad, vencimientos, estado, cumplimiento y configuración de recordatorios tributarios por empresa.

### Dependencias

- Fases 1–5 completas; company aporta alcance y finance aporta datos cuando una regla tributaria los requiera.
- Catálogos, normas, reloj/zona y fórmulas tributarias deben tener fuente y vigencia aprobadas. No hay gate contractual propio, pero ninguna regla sin decisión normativa se activa como verdad.

### Backend work

- Implementar “Obligaciones y alertas”: catálogo/instancias de `/api/v1/companies/{company_id}/obligations`, detalle, cumplimiento y activar/desactivar recordatorio según el contrato.
- Modelar definiciones, reglas, parámetros/normas versionados, aplicabilidad, noveno dígito, vencimiento y estados con reloj servidor.
- Hacer atómico cumplimiento+auditoría+Outbox y cambio de recordatorio+programación lógica; la entrega real del job espera Fase 10.
- Exponer desde tax la interfaz de lectura que Fase 10 usará para `CompanyDashboardDto.upcoming_obligations`, sin implementar ni activar todavía el agregador.

### Frontend integration

- Conectar `ObligacionesScreen.tsx`, `DetalleObligacionScreen.tsx`, `ConfigurarRecordatorioDialog.tsx` y `DesactivarRecordatorioDialog.tsx`.
- `calendario.ts`, `formato.ts` y `estado-estilo.ts` siguen renderizando; `calculo.ts` deja de decidir fecha efectiva, aplicabilidad, días y estado.
- Cambiar `ObligationsTable.tsx` del dashboard al endpoint owner de obligations tras probar paridad; la data layer deja preparada la sustitución por el agregador completo en Fase 10.

### Mocks reemplazados

- Obligaciones de `semilla-portal.ts`, `obligaciones/catalogo.ts`, `HOY_OBLIGACIONES = 2026-08-13` y mutaciones locales de cumplimiento/recordatorio.
- Solo el widget de obligaciones del dashboard; alertas entregadas/notificaciones permanecen hasta Fase 10.

### Pruebas

- Unitarias de reglas, calendario, zona, noveno dígito, vigencias, estados y parámetros con golden dates.
- Integración de cumplimiento/recordatorio idempotentes, concurrencia, auditoría, Outbox y rollback; IDOR entre empresas.
- Contrato de DTOs/errores y E2E de lista, filtro, calendario, detalle, cumplir, activar/desactivar recordatorio y widget dashboard.

### Definition of Done

- Fechas, aplicabilidad y estados proceden del servidor con fuente/versiones trazables.
- El flujo tax completo está autorizado, contract-tested e integrado antes de retirar catálogo, reloj y mutaciones mock.
- Los eventos transaccionales esperan entrega por worker sin duplicar la regla de negocio.

## Fase 7 — Diagnóstico, salud y simulaciones

### Objetivo

Calcular salud/diagnóstico, riesgos, fortalezas, recomendaciones y escenarios/simulaciones reproducibles consumiendo outputs versionados de finance.

### Dependencias

- Fase 4 completa y `GATE-FINANZAS` cerrado; finance precede diagnostics de forma estricta.
- Interfaz pública de outputs finance, parser/AST controlado, catálogos tipados y proceso de aprobación de reglas diagnostics listos.

### Backend work

- Implementar `GET /api/v1/companies/{company_id}/indicators/health` y los casos de uso de diagnóstico/salud, riesgos, fortalezas y recomendaciones; e implementar “Simulador”: escenarios, ejecución, historial y detalle bajo las rutas exactas del contrato.
- Consumir `FinancialRecordDto`, `IndicatorDto` y benchmarks mediante interfaces/versiones publicadas por finance; persistir las referencias o snapshots que vuelven reproducible cada diagnóstico/simulación, sin leer ni escribir tablas finance.
- Persistir AST/dependencias/autor/vigencia de expresiones propias de escenarios/resultados; evaluar con `Decimal`, límites de costo y sin ejecución dinámica. El parser puede ser compartido, pero estas reglas continúan siendo de diagnostics y las tributarias siguen en tax.
- Implementar y versionar `FinancialHealthConfigDto` dentro de diagnostics: pesos por factor e indicador, cutoffs lower-bound de score, vigencia y optimistic concurrency. Validar sumas, unicidad/correspondencia de códigos contra la interfaz publicada por finance, labels únicos, límites no-null estrictamente descendentes dentro de 0..100 y exactamente un `min_inclusive:null` final; evaluar el primer cutoff cuyo `score >= min_inclusive` y usar el null como fallback, sin escribir tablas finance ni usar parser mientras no haya fórmulas.
- Implementar los casos de uso propietarios que sostienen `GET/PATCH /api/v1/admin/diagnostics/financial-health-config`; la activación/composición de la superficie admin espera Fase 11. Versionar además reglas de riesgo, escenarios, variables, SBU/parámetros y recomendaciones.
- Exponer desde diagnostics la interfaz de lectura que Fase 10 usará para `CompanyDashboardDto.health`; `main_indicators` ya procede de finance.

### Frontend integration

- Conectar salud/diagnóstico de `portal/indicadores/` y `portal/simulador/`; conservar filtros, charts, estilos, formato y draft visual. Los valores de indicadores ya llegan de finance y el frontend los formatea con `value + unit`.
- Sustituir pesos/umbrales y la parte de salud/diagnóstico de `financiero/calculo.ts` mediante la revisión diagnostics activa, más `simulador/calculo.ts` y `simulador/catalogo.ts`; cualquier preview local se rotula y nunca se persiste como resultado.
- Migrar salud del dashboard a diagnostics después de su paridad; `IndicatorsTable.tsx` permanece sobre finance y Fase 10 hará el corte al agregador completo.

### Mocks reemplazados

- `simulacionesSemilla`, reglas, pesos y umbrales de salud/diagnóstico, escenarios/resultados hard-coded y `HOY_SIMULADOR`.
- Mutación `guardarSimulacion` de `PortalDataContext.tsx`; `setIndicadoresPrincipales` ya migró con finance.
- Widget de salud/diagnóstico del dashboard; indicadores principales ya son finance y no se toca notifications.

### Pruebas

- Unitarias de reglas diagnostics y parser de escenarios/resultados: allowlist, tipos/unidades, profundidad/costo, división por cero, nulos, rangos, ciclos y rechazo de `eval`/atributos/imports.
- Golden parity de salud/diagnóstico sobre outputs finance versionados; pruebas `Decimal`, sumas de pesos, cutoffs `80/60/40/null`, bordes exactos, orden descendente, duplicados, límites fuera de 0..100, fallback ausente/múltiple, códigos/factores inexistentes, SBU, riesgos/recomendaciones y reproducibilidad por snapshot.
- Integración de consumo versionado finance, concurrencia/versiones, ausencia de escritura cross-module, IDOR y activación de revisiones; contrato de `FinancialHealthConfigDto` y de salud/diagnóstico, más E2E de ejecutar/guardar/listar/detallar simulación. La composición admin de GET/PATCH se cubre en Fase 11.

### Definition of Done

- Todo resultado autoritativo es reproducible desde inputs y versiones persistidas.
- Ninguna fórmula editable se ejecuta como Python/SQL ni se activa con un booleano cliente.
- Pantallas y dashboard consumen DTOs contractuales de finance y diagnostics según ownership antes de retirar cálculos/catálogos mock.

## Fase 8 — Billing, planes, suscripción y pagos

### Objetivo

Hacer autoritativos catálogo de planes, entitlements, límites, suscripción, métodos tokenizados, cobros, facturas y webhooks antes de cualquier flujo marketplace pagado.

### Dependencias

- Fases 1–3 completas; identity/company aportan actor y scope. Puede ejecutarse después de diagnostics por el orden de producto acordado, aunque no dependa de sus cálculos.
- Cerrar `GATE-PLAN` antes de activar catálogo administrativo o cobro. Seleccionar y documentar adapter de pago, tokenización, firma de webhook, prorrateo, renovación/cancelación y facturación.

### Backend work

- Implementar “Plan, suscripción y pagos”, incluido `GET /api/v1/plans` ahora que `GATE-PLAN` está cerrado: catálogo público, suscripción company-scoped, cambio/cancelación/renovación, métodos, predeterminado, historial, factura y operaciones exactas del contrato.
- Modelar entitlement y límites como fuente única; nunca aceptar precio/límite del cliente ni PAN/CVC si el proveedor permite tokenización directa.
- Hacer atómicos suscripción, pago, entitlement y auditoría; aplicar idempotencia a comandos/webhooks, firma+tolerancia temporal+ID único y locks para método predeterminado.
- Emitir Outbox de suscripción/pago; correo/recibo asíncrono espera Fase 10.

### Frontend integration

- Conectar `lib/plans-data.ts`, `portal/plan/catalogo.ts` y las pantallas `PlanScreen`, `AdministrarSuscripcion`, `CambiarPlan`, `MetodosPago` e `HistorialPagos` mediante cliente generado.
- Mantener copy/FAQ, máscaras, formato y dialogs; reemplazar validación/persistencia de tarjeta por componentes/token del proveedor.
- Actualizar la policy de entitlement consumida por company/finance/diagnostics y preparar marketplace para usarla.

### Mocks reemplazados

- `planActivoCodigoSemilla`, `suscripcionSemilla`, `metodosPagoSemilla`, `historialPagosSemilla`, `HOY_PLAN` y mutaciones billing de `PortalDataContext.tsx`.
- Datos de negocio de `plans-data.ts`/`plan/catalogo.ts`; copy de marketing puramente estático puede permanecer.

### Pruebas

- Unitarias de límites, unlimited, prorrateo, estados y dinero/moneda.
- Integración concurrente de cambio/cancelación, método predeterminado y pago; idempotencia con mismo/diferente payload; webhook duplicado/firma/tiempo; fallo provider y rollback.
- Contrato y E2E de catálogo, cambio/cancelación, renovación, alta/edición/borrado/predeterminado, historial y factura; verificar que PAN/CVC no llegan a logs/base.

### Definition of Done

- Plan, entitlement, suscripción y pagos proceden de billing; no del nombre/código/límite local.
- Los flujos están autorizados, auditados, contract-tested, idempotentes e integrados antes de retirar sus mocks.
- Marketplace puede consultar entitlement y, si el gate lo aprueba, coordinar pago sin duplicar billing.

## Fase 9 — Marketplace, perfil colaborador, agenda y solicitudes

### Objetivo

Entregar catálogo/búsqueda de profesionales, perfil/servicios/disponibilidad/reseñas y el flujo transaccional empresa → solicitud → respuesta → cita, usando billing si existe pago.

### Dependencias

- Fases 2, 3 y 8 completas; billing precede cualquier camino marketplace pagado.
- Cerrar `GATE-MARKETPLACE-PAGO` antes de solicitudes/aceptación/liberación y `GATE-ARCHIVOS` antes de foto/CV/credencial/postulación. `GATE-PLAN` ya está cerrado para entitlements.

### Backend work

- Implementar “Marketplace para empresa” y las rutas owner de “Colaborador”: búsqueda/ranking, perfil, reseñas, slots, perfil propio, especialidades, servicios, disponibilidad, solicitudes, aceptación/rechazo y citas. Diferir `GET /api/v1/collaborator/me/dashboard` hasta Fase 10 porque `CollaboratorDashboardDto.unread_notifications` depende de notifications.
- Implementar uploads init/complete/files y postulación solo para purposes ya aprobados; autorización, MIME+magic bytes, cuarentena/antimalware, URL firmada y retención vienen de `GATE-ARCHIVOS`.
- Codificar la máquina aprobada por `GATE-MARKETPLACE-PAGO`. Aceptar valida disponibilidad, bloquea slot, crea cita, transiciona solicitud, coordina billing si aplica, audita y escribe Outbox en una transacción.
- Implementar `MarketplaceCollaboratorDto` para búsqueda/detalle/public preview sin correo, teléfono, CV ni credencial; reservar `CollaboratorProfileDto` para perfil propio o detalle admin con permiso privado. No construir respuestas públicas anulando campos de un DTO privado.
- Proyectar solicitudes por actor con `CompanyContactRequestDto` y `CollaboratorContactRequestDto`, summaries de empresa/profesional/servicio y `released_contact` nullable que solo llena el servidor tras la transición autorizada. `CollaboratorAppointmentDto` incluye summaries de empresa/servicio para próximas citas sin semillas.
- Proteger datos privados/contacto por estado y actor; usar zona IANA, constraints/locks de agenda, ranking reproducible y paginación servidor.

### Frontend integration

- Conectar `portal/marketplace/`, `portal/colaborador/perfil/` y `portal/colaborador/solicitudes/`; `DetalleSolicitudPanel`, `HistorialSolicitudes`, `SolicitudesPendientesPanel` y `ProximasCitasPanel` dejan de resolver empresa/servicio desde seeds y consumen los summaries contractuales. En el dashboard colaborador, alimentar temporalmente widgets marketplace desde endpoints owner y conservar el contador de notificaciones en fuente mock explícita, sin solicitar el agregador diferido.
- Integrar `PostulacionPage.tsx` solo cuando uploads+postulación sean completos; mantener wizard/preview y errores locales de UX.
- Conservar iconos Lucide, formato, cards/charts/dialog locks; retirar generación local de slots, validación autoritativa de solapes y saltos de estado.

### Mocks reemplazados

- Datos de negocio de `marketplace/catalogo.ts`, solicitudes marketplace de `semilla-portal.ts` y perfil/servicios/horarios/citas de `PortalDataContext.tsx`.
- Solicitudes, citas, empresas solicitantes y `HOY_COLABORADOR = 2026-08-13` de `frontend/src/portal/colaborador/semilla.ts`; las notificaciones/preferencias de esa semilla esperan Fase 10.
- `HOY_MARKETPLACE = 2026-08-13` y `AHORA_MARKETPLACE` de `frontend/src/portal/marketplace/calculo.ts`; fecha/hora efectiva, ranking temporal y slots pasan a reloj/zona del servidor en esta fase.
- Éxito local y blob de `PostulacionPage.tsx` únicamente tras cerrar `GATE-ARCHIVOS` y cubrir el flujo.

### Pruebas

- Unitarias de publicabilidad, ranking, exactamente una especialidad principal, límites, disponibilidad, solapes, zonas, máquina de estados, proyección por actor y visibilidad de contacto/reseña.
- Integración concurrente: dos reservas/aceptaciones del mismo slot, retries, pago aprobado/rechazado si aplica, rollback global, archivos en cuarentena y autorización de URLs.
- Contrato/IDOR/E2E para búsqueda/perfil públicos sin PII/archivos privados, reseñas, agenda, reserva, pago si aplica, solicitud por actor, liberación de contacto, aceptación/rechazo, cita con summaries, perfil/servicios/disponibilidad colaborador y postulación; verificar render sin `empresaSolicitantePorId` ni `serviciosColaborador`. El contrato/E2E del agregador colaborador espera Fase 10.
- Test estático en Fase 9 que falla si el runtime de marketplace/colaborador importa o declara `HOY_MARKETPLACE`, `AHORA_MARKETPLACE` o `HOY_COLABORADOR`, más pruebas con reloj inyectado y zonas distintas.

### Definition of Done

- La máquina de estados aprobada sustituye el salto mock; agenda/cita/contacto son autoritativos y atómicos.
- Ningún dato privado o archivo se expone sin scope y estado permitidos.
- Todos los slices marketplace están integrados y probados antes de retirar sus fixtures y relojes fijos; `GET /api/v1/collaborator/me/dashboard` y notification delivery permanecen inactivos hasta Fase 10.

## Fase 10 — Notificaciones, contenido, Outbox, worker y scheduler

### Objetivo

Procesar de forma idempotente los eventos del núcleo transaccional y entregar feed, preferencias, recordatorios, comunicaciones y tutoriales sin duplicar reglas de dominio.

### Dependencias

- Fases 2–9 completas: primero existen las transacciones que producen eventos de identidad, finanzas, tax, billing y marketplace.
- Cerrar `GATE-AUDIENCIA` para tutoriales, `GATE-CONTACTO` para contacto público y `GATE-ARCHIVOS` para video/thumbnail. Elegir adapters de correo/canales y política de reintentos/DLQ.

### Backend work

- Implementar “Tutoriales y notificaciones comunes”: feed `/api/v1/notifications/users/me`, marcar uno/todos, preferencias contractuales y `GET /api/v1/tutorials`.
- Implementar notifications domain para plantillas, comunicaciones, recordatorios y entregas; consumidores Outbox versionados e idempotentes.
- Activar worker, publicador Outbox y scheduler: claim/lock, retries con backoff, deduplicación, intentos, DLQ/revisión y métricas. Scheduler encola comandos; no reimplementa vencimientos, pagos ni estados.
- Integrar eventos ya emitidos: usuario registrado, finanzas publicadas, obligación próxima/vencida/cumplida, solicitud/cita, suscripción y pago.
- Componer y activar `GET /api/v1/companies/{company_id}/dashboard` y `GET /api/v1/collaborator/me/dashboard` únicamente ahora que todas sus fuentes owner están disponibles; construir `CompanyDashboardDto` y `CollaboratorDashboardDto` completos en un corte temporal, con indicadores desde finance, salud desde diagnostics y solicitudes/citas actor-specific desde marketplace, sin DTOs privados en lecturas no propias ni sentinels que confundan “módulo ausente” con “cero resultados”.
- Implementar `/api/v1/contact-submissions` solo con `GATE-CONTACTO` cerrado; de lo contrario permanece fuera de OpenAPI productivo/cerrado.

### Frontend integration

- Conectar `NotificacionesScreen.tsx`, `NotificationsPanel.tsx`, `AlertsNotificationsScreen.tsx`, `AlertasScreen.tsx`, `useTopbarItems.ts` y preferencias colaborador.
- Conectar tutoriales de empresa/colaborador tras resolver audiencias; conservar grid, filtros, modal y reproducción.
- Integrar `ContactoPage.tsx` con receipt/error/rate limit solo si el gate cerró; hacer el corte de ambos dashboards desde endpoints owner/fuentes mock explícitas a los agregadores completos, incluidos unread/alerts reales.

### Mocks reemplazados

- Notificaciones/preferencias de `semilla-portal.ts`, `colaborador/semilla.ts` y `PortalDataContext.tsx`.
- Slices residuales de dashboard empresa/colaborador y sus flags de fuente temporal, únicamente después de integrar los dos agregadores completos.
- `portal/tutoriales/catalogo.ts` y `portal/colaborador/tutoriales/catalogo.ts` si el contenido se vuelve backend; si se decide contenido estático, se documenta y deja de llamarse mock.
- `setEnviado(true)` de `ContactoPage.tsx` solo si `GATE-CONTACTO` cerró; nunca se sustituye por una falsa confirmación.

### Pruebas

- Unitarias de preferencias, audiencia, plantillas, deduplicación y scheduling con reloj inyectado.
- Integración de Outbox→worker, reintentos, poison message/DLQ, crash después de entregar, concurrencia de workers y recordatorio desactivado.
- Contrato completo de `CompanyDashboardDto` y `CollaboratorDashboardDto`, snapshot coherente, todas las fuentes obligatorias, autorización/IDOR e invalidación; E2E del corte de ambos dashboards sin mocks ni sentinels inventados.
- Contrato/E2E de feed, leer/leer todos, preferencias, tutoriales/audiencia y contacto si habilitado; testear adapters caídos y `429/503`.

### Definition of Done

- Los efectos asíncronos proceden de transacciones existentes y son idempotentes/observables; scheduler no duplica dominio.
- Los dos agregadores dashboard están activos solo después de integrar y probar todas sus fuentes owner; no representan módulos ausentes como listas vacías, cero o null.
- Feed, preferencias, tutoriales y contacto habilitado tienen paridad y E2E antes de retirar mocks.
- Fallos persistentes quedan visibles y recuperables mediante DLQ/revisión, no perdidos ni reintentados infinitamente.

## Fase 11 — Integración administrativa por módulos propietarios

### Objetivo

Reemplazar la base de datos/CRUD admin en memoria por proyecciones y comandos específicos que respeten ownership, permisos granulares, invariantes, transacciones y auditoría.

### Dependencias

- Fases 2–10 completas; admin se construye sobre interfaces públicas ya probadas de cada módulo.
- `GATE-ROL`, `GATE-PLAN`, `GATE-FINANZAS`, `GATE-AUDIENCIA` y `GATE-ARCHIVOS` cerrados antes de sus workflows admin. `GATE-ESTADO-OPERATIVO` debe cerrar antes de mostrar/administrar telemetría como real.

### Backend work

- Implementar las áreas administrativas exactas: dashboard/usuarios/postulaciones; planes/módulos/permisos; comunicaciones/tutoriales/plantillas; incidencias/seguridad/logs/auditoría; configuración; catálogos company/marketplace; normativa/obligaciones; motor finance con magnitudes/indicadores/asociaciones/benchmarks; diagnostics con configuración de salud y escenarios/resultados.
- Mantener `GET /api/v1/admin/users` y su detalle como identity privado bajo `identity.users.private.read`, auditando las lecturas. Las cuatro lecturas screen-driven de empresas/colaboradores permanecen exactas: listas paginadas PII-free y actor-specific para tablas/filtros/exportación; detalles tipados/acotados bajo permisos compuestos privados. El detalle empresa incluye `giro_negocio`, `tamano_empresa`, `etapa_negocio`, `declara_impuestos`, `objetivo_principal`, `meta_financiera`, clasificación, suscripción, actividad y `fiscal.accounting_required`, distinto de `onboarding_profile.declares_taxes`; el detalle colaborador conserva servicios, horarios, métricas y reseñas.
- Activar e integrar la composición multi-owner de Admin Parámetros: finance sigue sirviendo magnitudes/indicadores/asociaciones/benchmarks y diagnostics sirve `GET/PATCH /api/v1/admin/diagnostics/financial-health-config` con `diagnostics.health_config.*`, además de escenarios/resultados.
- `admin/api` autoriza rol+permiso y `admin/application` consulta/orquesta; altas/suspensiones llaman identity, empresas/lista/detalle empresarial a company, planes a billing, aprobaciones/perfiles/lista/detalle colaborador a marketplace, normas/expresiones tributarias a tax, magnitudes/fórmulas/indicadores/benchmarks a finance, configuración de salud/escenarios/resultados a diagnostics y contenido a notifications.
- Prohibir `replaceCollection`, `patchEntity`, `removeEntity`, escritura de logs/auditoría/health técnico y acceso a repositorios ajenos. La configuración financiera de salud sí usa el PATCH diagnostics tipado y versionado; no es telemetría operativa. Suspender/reactivar devuelve `AdminUserStatusDto`; desactivar empresa o colaborador devuelve `AdminCompanyStatusDto` o `AdminCollaboratorStatusDto`; iniciar revisión/rechazar devuelve `ProfessionalApplicationStatusDto`; aprobar devuelve `ProfessionalApplicationApprovalStatusDto`, compuesto solo por ids/estados/versiones. Ninguna mutación admin cuyo permiso no incluya lectura privada puede retornar `AdminUserProjectionDto`, `CompanyDto`, `CollaboratorProfileDto`, `ProfessionalApplicationDto` ni wrappers que los contengan. Cada comando usa DTO tipado, `If-Match`/idempotencia, auditoría y las invariantes del módulo dueño.
- Aprobación de postulación crea identidad/perfil, audita y emite Outbox atómicamente. Vistas agregadas/projections no transfieren propiedad a admin; las lecturas privadas de detalle y sus archivos se auditan y las colecciones anidadas tienen límites contractuales.

### Frontend integration

- Migrar `AdminDataContext.tsx` por workflow/pestaña, no de una vez: en `admin/usuarios/`, Empresa/Colaborador usan listas owner PII-free y los drawers solicitan detalles privados solo al abrirse. Tras una mutación se invalida la lista/status afectado y nunca se hidrata el detalle desde la respuesta del comando; el GET privado se vuelve a consultar únicamente si el actor conserva el permiso de lectura correspondiente. Continuar luego con `planes/`, `contenido/`, `tutoriales/`, `auditoria/`, `configuracion/` y la composición finance+diagnostics de `parametros/`.
- Mantener tablas, filtros, drawers, dialogs, exportación pequeña y metadata visual de `parametros/schemas.ts`; sus opciones/query/mutaciones vienen de endpoints tipados.
- `AdminSettingsScreen.tsx` muestra `UNKNOWN` mientras `GATE-ESTADO-OPERATIVO` siga cerrado y nunca envía “Operativo” en un body.

### Mocks reemplazados

- Colecciones de `admin/data/semilla.json` por pestaña únicamente después de cubrir lectura+comandos del workflow.
- Mutaciones genéricas y auditoría fabricada de `AdminDataContext.tsx`, `ADMIN_DEMO_USER`/`AHORA_ADMIN` de `admin/catalogo.ts` y datos de negocio embebidos en `parametros/schemas.ts`.
- La semilla admin puede permanecer como fixture de contrato, fuera del runtime; navegación, metadata visual y exportación local acotada pueden permanecer.

### Pruebas

- Matriz rol+permiso por endpoint; autoprotección/último admin; IDOR, listas sin PII, permisos privados compuestos y auditoría de `/admin/users` y detalles company/collaborator.
- Integración transaccional/concurrente de aprobación, suspensión, plan, fórmula, configuración de salud diagnostics, catálogo, incidente y comunicación; auditoría inmutable y Outbox en la misma transacción.
- Contrato de todas las rutas admin y ausencia de endpoints genéricos; cliente sin `Record<string, unknown>` en el borde.
- E2E por pestaña con lectura paginada, filtros/exportación sobre todos los campos requeridos, detalle acotado, comando permitido/denegado, conflicto `412`, auditoría resultante y telemetría `UNKNOWN` o real según gate. En el drawer empresa comprobar por separado obligación contable y declaración de impuestos; en suspensión/reactivación, desactivación de empresa/colaborador e inicio/aprobación/rechazo de postulaciones comprobar ausencia de PII/archivos, invalidación de queries y que el refetch privado solo ocurre con permiso de lectura. Añadir un scan contractual de todas las filas `POST/PATCH/DELETE /api/v1/admin/...` que rechace cualquiera de los cuatro DTOs ricos —o wrappers— cuando el permiso no incluya `.private.read`. Cubrir además colaboradores, postulaciones, cuentas identity y la composición finance+diagnostics con cutoffs lower-bound/fallback de salud.

### Definition of Done

- Cada llamada admin termina en un caso de uso del módulo propietario; no existe CRUD universal ni bypass de invariantes.
- Todos los workflows visibles están autorizados, contract-tested, auditados e integrados antes de retirar su colección mock.
- El dashboard admin usa projections; logs/auditoría y health técnico/telemetría son inmutables. Solo la configuración de salud financiera posee un PATCH explícito, versionado y diagnostics-owned.

## Fase 12 — Retiro final de mocks y consolidación del frontend

### Objetivo

Eliminar del runtime todo fallback de datos de negocio ya cubierto, consolidar cliente generado/view models y demostrar que ninguna pantalla depende accidentalmente de semillas o relojes falsos.

### Dependencias

- Fases 2–11 completas y matriz de las 195 operaciones en verde.
- Para retiro total, cada gate debe estar cerrado con implementación o resuelto explícitamente eliminando/deshabilitando el flujo de producto mediante contrato/migración. Una UI gated no puede conservar un mock presentado como funcionalidad real.

### Backend work

- Revisar OpenAPI contra las 195 operaciones, permisos, DTOs, errores, idempotencia, ETags y gates; eliminar rutas prototipo cerradas que no correspondan a decisiones finales.
- Consolidar migraciones, seed de desarrollo explícito, fixtures de test y políticas de compatibilidad/deprecación; nunca reutilizar seeds frontend como datos productivos.
- Verificar que projections/dashboard no leen tablas ajenas y que todos los jobs consumen eventos versionados.

### Frontend integration

- Retirar fuentes `mock` y feature flags temporales slice por slice; simplificar `PortalDataContext.tsx` y `AdminDataContext.tsx` a cache/coordinación o reemplazarlos por providers de módulos.
- Sustituir DTOs manuales de `portal/types.ts`/`admin/types.ts` por cliente generado y mappers/view models; mantener separadas las proyecciones marketplace pública/privada, solicitudes por actor, listas admin PII-free y detalles admin privados con permisos compuestos, y conservar tipos puramente visuales.
- Buscar imports de seeds, relojes fijos, UUID/estado de negocio cliente y éxitos locales. Preservar formato, iconos, copy estático y `useTemaPreferencia.ts`.

### Mocks reemplazados

- Todos los imports runtime de `semilla-portal.ts`, `colaborador/semilla.ts`, `admin/data/semilla.json` y catálogos de negocio cubiertos.
- Todos los `useState`/mutadores de Context que funcionaban como persistencia, relojes `2026-08-13`, `AHORA_ADMIN` y UUID/versiones/estados autoritativos cliente.
- No se eliminan fixtures golden de test ni estado UI local legítimo; documentos/copy estáticos permanecen si la decisión de producto no exige backend.

### Pruebas

- Scan estático de imports/constantes y test de build sin bundles de seeds productivos.
- Contrato completo con cliente regenerado sin drift; matriz E2E de las 12 rutas públicas y 40 protegidas, roles, errores y refresh profundo.
- Ejecución con fuente mock deshabilitada físicamente y base vacía/seed de desarrollo controlado; ningún fallback silencioso.

### Definition of Done

- El runtime frontend no importa datos mock de negocio ni decide IDs, relojes, permisos, dinero, estados o fórmulas autoritativos.
- Las 195 operaciones están implementadas o formalmente retiradas/gated por una decisión contractual; todas las pantallas tienen estado vacío/error real.
- Los únicos datos locales restantes son presentación, copy, fixtures de test o preferencias explícitamente locales.

## Fase 13 — Hardening, operación y E2E de producción

### Objetivo

Validar el sistema completo bajo ataques, carreras, reintentos, volumen y fallos operativos; cerrar recuperación, observabilidad y readiness de producción.

### Dependencias

- Fase 12 completa. Hardening es la última fase de convergencia, pero amplía controles y suites introducidos en Fase 1 y aplicados en cada slice.
- Cerrar `GATE-ESTADO-OPERATIVO` antes de mostrar estado real; cualquier otro gate pendiente permanece fuera de producción y se trata como alcance no entregado.

### Backend work

- Ejecutar threat model y hardening de sesión/cookies/CSRF/CORS, Argon2id/MFA, secretos, archivos, SSRF/inyección, parser, redacción y separación de roles/permisos.
- Afinar rate limits por login, recuperación, MFA, alta, contacto/postulación, reservas, pagos, webhooks y admin; probar proxies y respuestas anti-enumeración.
- Auditar IDOR en todo `company_id` y recurso hijo; revisar constraints/locks/optimistic concurrency de publicación, obligación, slot, suscripción, método predeterminado y admin.
- Endurecer idempotencia de pagos/webhooks/comandos y consumidores Outbox; reconciliación, replay seguro y runbooks de DLQ.
- Medir consultas/paginación/dashboard/ranking, eliminar N+1, fijar SLOs/capacidad/timeouts y ejecutar load/soak. Configurar backups PostgreSQL, cifrado, retención y restauración/PITR probada.
- Completar métricas, logs, traces, alertas, dashboards y runbooks; hacer que estado operativo provenga de telemetría real autorizada.

### Frontend integration

- Validar UX global de `401/403/404/409/412/422/429/503`, reintentos seguros, expiración de sesión, conflictos, estados vacíos, offline/latencia y accesibilidad.
- Ejecutar E2E productivo de roles Empresa/Colaborador/Admin y flujos críticos sin flags mock; comprobar que IDs manipulados y botones ocultos no cambian autorización.
- Medir Web Vitals/payloads y paginación; verificar URLs firmadas expiradas y recuperación de operaciones idempotentes.

### Mocks reemplazados

- Ninguno adicional: Fase 12 ya retiró los mocks de runtime. Si aparece uno durante hardening, es un defecto que bloquea release, no un fallback aceptable.

### Pruebas

- Suite IDOR exhaustiva con dos empresas/actores y recursos hijos; fuzzing de DTO/parser, seguridad de archivos y rate-limit distribuido.
- Carreras y retries: publicación, cumplimiento, reserva/aceptación, método predeterminado, suscripción, admin, pago/webhook y consumidores; fault injection entre DB, provider y worker.
- Performance/load/soak con presupuestos y explain plans; backup+restore/PITR en entorno aislado; prueba de alertas y runbooks.
- E2E completo: login/recuperación/MFA; empresa activa; finanzas publicar/corregir; dashboard; tax; diagnostics/simulación; billing/pago; marketplace/reserva/aceptación; notifications/jobs; admin+auditoría.

### Definition of Done

- No hay bypass IDOR conocido, límites críticos sin rate limit, carrera no controlada ni reintento que duplique pago/efecto.
- SLOs, capacidad, observabilidad, alertas, backups restaurables, DLQ/reconciliación y runbooks están probados con evidencia.
- OpenAPI/cliente no tienen drift, suites unitarias/integración/contrato/E2E pasan sin mocks y el sistema cumple los requisitos de aceptación de arquitectura/contrato.

## Criterio de avance entre fases

Una fase avanza solo con evidencia adjunta: decisión de gates aplicables, migraciones verificadas, pruebas en verde, OpenAPI/cliente sin drift, autorización/IDOR del slice, integración frontend bajo fuente API, E2E de paridad, observabilidad y rollback ensayado. Si falta cualquiera, el mock equivalente permanece y la siguiente fase no puede declarar esa dependencia disponible.
