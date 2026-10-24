# Mapa frontend → backend → fase

Este archivo existe para que un agente nuevo pueda abrir una pantalla y saber **qué fase es dueña del contrato**. No convierte rutas UI en endpoints 1:1: la API se diseña por casos de uso.

| Superficie frontend actual | Fuente mock/lógica actual | Backend dueño | Fase principal | Gate de regresión |
|---|---|---|---|---|
| `/`, `/como-funciona`, `/planes`, `/acerca`, `/trabaja-con-safe` | contenido React/catálogos | public/identity/billing | UE-S1-01, UE-S3-01 | páginas públicas siguen navegables sin sesión |
| `/terminos`, `/privacidad` | contenido estático | identity/legal | UE-S1-01 | versión legal visible coincide con aceptación registrada |
| `/signup` | `AuthContext.tsx` mock | identity | UE-S1-02/03 | alta, duplicado, validación, aceptación, verificación |
| `/login`, `/recuperar` | `AuthContext.tsx` + localStorage | identity | UE-S1-04/05 | cookies HttpOnly, reload, logout, reset, anti-enumeración |
| `/app/dashboard` Empresa | `PortalDataContext`, cálculos mock | finance/tax/diagnostics | UE-S4-07 | agregado real, cambio de empresa, empty states |
| `/app/empresa*` | seed + formularios | company | UE-S2-01..03 | RUC, ownership, empresa activa, multiempresa |
| `/app/financiero*` | `financiero/calculo.ts`, `wizard-steps.ts` | finance | UE-S4-01..03 | borrador, cuadre, versionado, comparación |
| `/app/indicadores*` | `financiero/calculo.ts`, benchmarks mock | finance | UE-S4-04..06 | parser seguro, cálculo exacto, histórico, benchmark |
| `/app/obligaciones*` | `obligaciones/calculo.ts`, catálogos | tax/notifications | UE-S4-08..10 | reglas, calendario, cumplimiento, recordatorios |
| `/app/simulador*` | `simulador/calculo.ts` | diagnostics | UE-S5-02..03 | escenarios publicados, validación, resultados trazables |
| `/app/marketplace*` | `marketplace/calculo.ts` | marketplace/billing | UE-S6-01..06 | búsqueda, slot, pago, solicitud, cita, reseña |
| `/app/plan*` | `plan/calculo.ts`, `plans-data.ts` | billing | UE-S3-01..04 | entitlements, state machine, pago idempotente |
| `/app/notificaciones`, `/app/alertas` | seed/context | notifications | UE-S4-10 | destinatario correcto, leído/no leído, preferencias |
| `/app/configuracion*` Empresa | context/local state | identity | UE-S1-05 | cuenta, password/MFA, preferencias, export/delete posterior |
| `/app/tutoriales` Empresa | catálogo frontend | notifications/content | UE-S3-05 | audiencia y publicación |
| `/app/perfil*` Colaborador | `colaborador/*`, seed | marketplace | COL-S2-03/04, COL-S6-05/06/12 | solo perfil propio, servicios, disponibilidad, preview |
| `/app/solicitudes*` Colaborador | `GET /api/v1/collaborators/me/requests[/{id}]`, `POST .../{id}/accept`, `POST .../{id}/reject`; solicitudes, cita y reembolso salen del backend | marketplace | COL-S6-07/08 | ownership; aceptación revalida slot y crea cita atómicamente; contacto solo tras liberar |
| `/app/dashboard` Colaborador | `GET /api/v1/collaborators/me/dashboard` para KPIs, reseña reciente y rendimiento; perfil propio para disponibilidad | marketplace | COL-S6-10 | agregado de sesión propia, métricas derivadas de datos reales |
| `/app/configuracion` Colaborador | `/account/preferences`, `/account/password/change`, `/account/mfa/*`; notificaciones propias; export/delete diferidos a PROD-13 | identity/notifications | COL-S3-11 + COL-S6-09 | preferences persistentes, password/MFA con reautenticación, acciones pendientes explícitas |
| `/app/tutoriales` Colaborador | `GET /api/v1/collaborators/me/tutorials` | notifications/content | COL-S3-11 | audiencia COLABORADOR/TODOS, publicaciones activas, máximo 200 |
| `/app/admin/usuarios` | `AdminDataContext`/`semilla.json` | identity/company/marketplace | ADM-S2-02, ADM-S6-03/04 | auth admin, filtros, confirmaciones, audit |
| `/app/admin/planes-permisos` | seed | billing/identity | ADM-S3-05 | cambios configurables, impacto suscripciones |
| `/app/admin/parametros` | seed | finance/tax/diagnostics | ADM-S4-06/07, ADM-S5-08 | vigencia, fórmula validada, audit/versionado |
| `/app/tutoriales` (Admin resolver) | `GET/POST/PUT/DELETE /api/v1/admin/tutorials` | content | ADM-S6-09 | audiencia, publicación, enlaces HTTPS, step-up + CSRF y auditoría |
| `/app/admin/alertas-contenido` | seed de referencia, solo lectura | notifications/content | ADM-S6-09 | D04 cerrado revisable: sin persistir, publicar ni enviar comunicaciones/plantillas |
| `/app/admin/incidencias-auditoria` | `GET /api/v1/admin/operations-audit` (páginas de 100) y `POST /api/v1/admin/operations-audit/incidents/{id}/resolve` | ops/audit | ADM-S6-10 | historial persistido e inmutable; resolución de incidencia con ADMIN_ACCESS, step-up TOTP y CSRF; valores sensibles redactados |
| `/app/admin/alertas-seguridad` + topbar Admin | `GET /api/v1/admin/security-alerts` | ops/security | ADM-S6-10 + D05 | alertas derivadas de fallos consecutivos por IP; umbral 3/10 min, éxito reinicia secuencia, sin cuenta ni geolocalización inferidas |
| `/app/dashboard` (Admin) | `GET /api/v1/admin/dashboard-metrics` | admin/identity/company/billing/marketplace | ADM-S6-11 | `ADMIN_ACCESS`; cuatro totales y doce meses agregados; sin campos personales; carga/error/reintento; actividad reciente sigue fuera de alcance |

## Regla de integración progresiva

1. El mock existente se conserva como referencia hasta que el endpoint real esté verde.
2. Se crea/adapta una capa de cliente; las pantallas no importan SQL/DTOs de infraestructura.
3. El agente captura un snapshot funcional del flujo antes de reemplazar la fuente.
4. Backend focal → tests focales → regresión backend → integración frontend → build/tests frontend → browser QA.
5. El mock se elimina solo cuando no exista consumidor y `PROD-01` confirme que no quedan rutas silenciosamente alimentadas por seeds.
