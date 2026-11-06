# SAFE Backend Production — Status Board

ADM-S6-11 (orden 65/86), ADM-S6-12 (66/86), PROD-01 (67/86), PROD-02 (68/86), PROD-03 (69/86), PROD-04 (70/86), PROD-05 (71/86), PROD-06 (72/86), PROD-07 (73/86), PROD-08 (74/86), PROD-09 (75/86) y PROD-10 (76/86) están completadas por agente; QA manual acumulada pendiente. D06 cierra PROD-11 fuera de alcance: no habrá proveedor ni cobros; `SAFE_MOCK` es solo local/test y despliegues usan `NONE`. D09 autoriza outbox/worker local en PostgreSQL; no habilita Redis, proveedor externo de correo ni despliegue productivo. El usuario difirió CI (D62), así que las verificaciones siguen siendo locales. D12 fija objetivos RPO ≤1 h/RTO ≤4 h, aún sin verificación productiva. `†` registra autorización para avanzar y no representa sesión manual. D61 mantiene el throttling global por IP pendiente en PROD-15; D60 mantiene los ajustes globales de Admin en solo lectura. PROD-08 midió 100 solicitudes concurrentes sobre 1.000 empresas/24 meses; ambas metas p95 se cumplieron y el pool llegó al límite 10/10. PROD-10 encola correo de notificaciones colaborador transaccionalmente y verifica preferencias vigentes al despachar; D07 sigue abierto. Ver `CURRENT_STATE.md` y los runbooks de PROD-08/09/12.

PROD-01 se completó en treinta cortes verticales para todas las superficies migrables con contratos de respuesta estructurados. El inventario restante se excluye por contrato OpenAPI incompleto (responses `Record<string, unknown>`), por transporte binario/multipart dedicado o por ser referencia de solo lectura; ver detalle en `CURRENT_STATE.md`. PROD-02 añadió una prueba común para lecturas Admin y documentó la cobertura BOLA/BFLA de las suites por dominio en `AUTHORIZATION_MATRIX.md`. PROD-03 cierra documentalmente CORS/CSRF, headers, límites de tamaño y controles 429 acotados existentes, sin cambios de código, esquema ni UI. Baseline: backend 7 gates / 556 tests; frontend build, 386 tests, OpenAPI y lint (0 errores; 57 warnings existentes). La QA se acepta para avanzar con `†`; el throttling global por IP queda pendiente en PROD-15 hasta definir proxies de confianza.

PROD-04 verifica el pipeline existente conforme a D08/D50 y añade cobertura PNG polyglot; se revisó y publicó en `ff18c87`. Despliegue/integración reales de S3 privado y ClamAV en staging/production y retención legal D11 siguen pendientes fuera de PROD-04; no se declara infraestructura productiva verificada de extremo a extremo. PROD-05 añade `backend/uv.lock`, herramientas opcionales locales de auditoría, escaneo del contenido staged y generación CycloneDX bajo demanda; no crea CI por decisión D62. La línea base con el lock pasó backend 7 gates/557 tests y frontend 386 tests/build/OpenAPI/lint; el escaneo completo de secretos tuvo falsos positivos históricos y no se baselineó de forma global. PROD-06 añade métricas Prometheus protegidas, trazas OTLP opcionales sin destino predeterminado y reglas portables, conforme a D63; el muestreo no se puede forzar manipulando `traceparent`. Revisión independiente limpia, backend 7/7 y 579 tests; frontend 386 tests/build/OpenAPI/lint. PROD-07 se completó y revisó en `codex/prod-07-query-index`: backend 7/7 puertas y 582 tests; una medición reversible en `safe_test` justificó el índice parcial `colaborador_id, fecha_respuesta` para el dashboard de Colaborador. Sin cambios frontend; QA manual acumulada pendiente. No se configura CI (D62). Ver `CURRENT_STATE.md`.

| Fase | Perfil | Sprint | Entregable | Agent done | User QA |
|---|---|---|---|---:|---:|
| BOOT-00 | Shared | Pre-Sprint | Separar repo en frontend/ y preparar roadmap | ✅ | ✅ |
| BOOT-01 | Shared | Pre-Sprint | Reconnaissance y baseline reproducible | ✅ | ✅ |
| BOOT-02 | Shared | Pre-Sprint | Bootstrap FastAPI y configuración tipada | ✅ | ⬜ |
| BOOT-03 | Shared | Pre-Sprint | PostgreSQL, SQLAlchemy y Alembic baseline | ✅ | ⬜ |
| BOOT-04 | Shared | Pre-Sprint | API conventions, errors, request IDs y logging | ✅ | ⬜ |
| BOOT-05 | Shared | Pre-Sprint | Testing infrastructure frontend/backend | ✅ | ⬜ |
| BOOT-06 | Shared | Sprint 1 prep | CORS, cookies, CSRF skeleton y security middleware | ✅ | ⬜ |
| BOOT-07 | Shared | Pre-Sprint | Auditoría transversal y domain events base | ✅ | ⬜ |
| UE-S1-01 | Usuario Empresa | Sprint 1 | Información pública dinámica y documentos legales | ✅ | ⬜ |
| UE-S1-02 | Usuario Empresa | Sprint 1 | Registro de cuenta Empresa + aceptación legal | ✅ | ⬜ |
| UE-S1-03 | Usuario Empresa | Sprint 1 | Verificación de correo y lifecycle de tokens | ✅ | ⬜ |
| UE-S1-04 | Usuario Empresa | Sprint 1 | Login, sesion opaca, /auth/me y logout | ✅ | ☐ |
| UE-S1-05 | Usuario Empresa | Sprint 1 | Password reset, cuenta, preferencias y MFA | ✅ | ☐ |
| UE-S2-01 | Usuario Empresa | Sprint 2 | Catálogos empresariales y RUC validation | ✅ | ⬜ |
| UE-S2-02 | Usuario Empresa | Sprint 2 | Registro guiado de empresa | ✅ | ⬜ |
| UE-S2-03 | Usuario Empresa | Sprint 2 | Gestión multiempresa y empresa activa | ✅ | ⬜ |
| UE-S2-04 | Usuario Empresa | Sprint 2 | Modo Tour sin empresa | ✅ | ⬜ |
| UE-S3-01 | Usuario Empresa | Sprint 3 | Planes, módulos, límites y entitlements | ✅ | ⬜ |
| UE-S3-02 | Usuario Empresa | Sprint 3 | Suscripción state machine y trial | ✅ | ⬜ |
| UE-S3-03 | Usuario Empresa | Sprint 3 | Métodos de pago tokenizados + gateway mock | ✅ | ⬜ |
| UE-S3-04 | Usuario Empresa | Sprint 3 | Pago de suscripción, idempotencia y webhook contract | ✅ | ⬜ |
| UE-S3-05 | Usuario Empresa | Sprint 3 | Tutoriales para Usuario Empresa | ✅ | ⬜ |
| UE-S4-01 | Usuario Empresa | Sprint 4 | Financial input schema y conceptos configurables | ✅ | ⬜ |
| UE-S4-02 | Usuario Empresa | Sprint 4 | Borradores financieros por periodo | ✅ | ⬜ |
| UE-S4-03 | Usuario Empresa | Sprint 4 | Cuadre, confirmación y versionamiento financiero | ✅ | ⬜ |
| UE-S4-04 | Usuario Empresa | Sprint 4 | Parser seguro de fórmulas y AST | ✅ | ⬜ |
| UE-S4-05 | Usuario Empresa | Sprint 4 | Cálculo y persistencia de indicadores | ✅ | ⬜ |
| UE-S4-06 | Usuario Empresa | Sprint 4 | Benchmarks, percentiles y comparación histórica | ✅ | ⬜ |
| UE-S4-07 | Usuario Empresa | Sprint 4 | Dashboard agregado de Empresa | ✅ | ⬜ |
| UE-S4-08 | Usuario Empresa | Sprint 4 | Catálogo normativo, obligaciones y reglas | ✅ | ⬜ |
| UE-S4-09 | Usuario Empresa | Sprint 4 | Generación/calendario/cumplimiento de obligaciones | ✅ | ⬜ |
| UE-S4-10 | Usuario Empresa | Sprint 4 | Notificaciones y recordatorios tributarios | ✅ | ⬜ |
| UE-S5-01 | Usuario Empresa | Sprint 5 | Diagnóstico empresarial trazable | ✅ | ⬜ |
| UE-S5-02 | Usuario Empresa | Sprint 5 | Catálogo/publicación de escenarios | ✅ | ⬜ |
| UE-S5-03 | Usuario Empresa | Sprint 5 | Ejecución y persistencia de simulaciones | ✅ | ✅† |
| UE-S5-04 | Usuario Empresa | Sprint 5 | Exportaciones de finanzas/diagnóstico/simulación | ✅ | ✅† |
| UE-S6-01 | Usuario Empresa | Sprint 6 | Búsqueda paginada de profesionales | ✅ | ✅† |
| UE-S6-02 | Usuario Empresa | Sprint 6 | Perfil, servicios, reseñas y disponibilidad | ✅ | ✅† |
| UE-S6-03 | Usuario Empresa | Sprint 6 | Crear intención de reserva y validar slot | ✅ | ✅† |
| UE-S6-04 | Usuario Empresa | Sprint 6 | Pago marketplace, comisión y trazabilidad | ✅ | ✅† |
| UE-S6-05 | Usuario Empresa | Sprint 6 | Seguimiento de solicitud y cita para Empresa | ✅ | ✅† |
| UE-S6-06 | Usuario Empresa | Sprint 6 | Reseña post-servicio | ✅ | ✅† |
| COL-S6-01 | Colaborador | Sprint 6 | Postulación pública y uploads seguros | ✅ | ✅† |
| COL-S6-02 | Colaborador | Sprint 6 | Lifecycle de postulación y activación de cuenta | ✅ | ✅† |
| COL-S2-03 | Colaborador | Origin Sprint 2 / ejecutado tras Usuario Empresa | Perfil profesional base | ✅ | ✅† |
| COL-S2-04 | Colaborador | Origin Sprint 2 | Especialidades y credenciales | ✅ | ✅† |
| COL-S6-05 | Colaborador | Sprint 6 | Servicios profesionales | ✅ | ✅† |
| COL-S6-06 | Colaborador | Sprint 6 | Disponibilidad y exclusión de solapamientos | ✅ | ✅† |
| COL-S6-07 | Colaborador | Sprint 6 | Solicitudes pendientes y detalle seguro | ✅ | ✅† |
| COL-S6-08 | Colaborador | Sprint 6 | Aceptar/rechazar y crear cita atómicamente | ✅ | ✅† |
| COL-S6-09 | Colaborador | Sprint 6 | Preferencias y notificaciones colaborador | ✅ | ✅† |
| COL-S6-10 | Colaborador | Sprint 6 | Dashboard y métricas de rendimiento | ✅ | ✅† |
| COL-S3-11 | Colaborador | Origin Sprint 3 | Tutoriales y configuración colaborador | ✅ | ✅† |
| COL-S6-12 | Colaborador | Sprint 6 | Perfil público final y privacy review | ✅ | ✅† |
| ADM-S2-01 | Administrador | Origin Sprint 2 | Admin authorization y step-up security | ✅ | ⬜ |
| ADM-S2-02 | Administrador | Origin Sprint 2 | Gestión de usuarios y empresas | ✅ | ⬜ |
| ADM-S6-03 | Administrador | Sprint 6 | Revisión y aprobación de postulaciones | ✅ | ⬜ |
| ADM-S6-04 | Administrador | Sprint 6 | Gestión de colaboradores | ✅ | ⬜ |
| ADM-S3-05 | Administrador | Origin Sprint 3 / E8 partial | Planes, módulos, límites y permisos | ✅ | ⬜ |
| ADM-S4-06 | Administrador | Origin Sprint 4 | Normativa, obligaciones y parámetros | ✅ | ⬜ |
| ADM-S4-07 | Administrador | Origin Sprint 4 | Indicadores, benchmarks y conceptos | ✅ | ⬜ |
| ADM-S5-08 | Administrador | Origin Sprint 5 | Escenarios y reglas de diagnóstico | ✅ | ⬜ |
| ADM-S6-09 | Administrador | Sprint 6 | Tutoriales, comunicaciones y plantillas | ✅ | ⬜ |
| ADM-S6-10 | Administrador | Sprint 6 | Incidencias, auditoría y security alerts | ✅ | ⬜ |
| ADM-S6-11 | Administrador | Sprint 6 | Métricas administrativas agregadas | ✅ | ⬜ |
| ADM-S6-12 | Administrador | Sprint 6 | Configuración y operación admin final | ✅ | ⬜ |
| PROD-01 | Production / Cross-cutting | Post-Sprint hardening | Cliente OpenAPI y retiro progresivo de mocks | ✅ | ✅† |
| PROD-02 | Production / Cross-cutting | Post-Sprint hardening | Matriz de autorización completa | ✅ | ✅† |
| PROD-03 | Production / Cross-cutting | Post-Sprint hardening | CORS/CSRF, headers, límites de tamaño y controles 429 existentes (D61) | ✅ | ✅† |
| PROD-04 | Production / Cross-cutting | Post-Sprint hardening | Pipeline de archivos seguro | ✅ | ✅† |
| PROD-05 | Production / Cross-cutting | Post-Sprint hardening | Secrets y supply-chain security | ✅ | ✅† |
| PROD-06 | Production / Cross-cutting | Post-Sprint hardening | Observabilidad: logs, metrics, traces, alerts | ✅ | ✅† |
| PROD-07 | Production / Cross-cutting | Post-Sprint hardening | Query/index performance pass | ✅ | ✅† |
| PROD-08 | Production / Cross-cutting | Post-Sprint hardening | Load/capacity tests contra RNF-01/02 | ✅ | ✅† |
| PROD-09 | Production / Cross-cutting | Post-Sprint hardening | Scheduler, worker y transactional outbox | ✅ | ⬜ |
| PROD-10 | Production / Cross-cutting | Post-Sprint hardening | Email reliability y templates | ✅ | ⬜ |
| PROD-11 | Production / Cross-cutting | Post-Sprint hardening | Fuera de alcance por D06: sin cobros ni proveedor | N/A | N/A |
| PROD-12 | Production / Cross-cutting | Post-Sprint hardening | Backups, restore y PITR | En curso: runner restauró base sintética; acceso a esquema SAFE y PITR/producción sin validar | ⬜ |
| PROD-13 | Production / Cross-cutting | Post-Sprint hardening | Privacidad, export/delete y retención | En curso: inventario; D11 legal abierta. Exportación existente solo para empresa; borrado no está conectado a backend | ⬜ |
| PROD-14 | Production / Cross-cutting | Post-Sprint hardening | CI/CD y quality gates | ⬜ | ⬜ |
| PROD-15 | Production / Cross-cutting | Post-Sprint hardening | Container, reverse proxy, HTTPS, runtime hardening y throttling global por IP (D61) | ⬜ | ⬜ |
| PROD-16 | Production / Cross-cutting | Post-Sprint hardening | Disaster recovery y external outage drills | ⬜ | ⬜ |
| PROD-17 | Production / Cross-cutting | Post-Sprint hardening | Browser E2E multi-perfil completo | ⬜ | ⬜ |
| PROD-18 | Production / Cross-cutting | Post-Sprint hardening | Adversarial security verification | ⬜ | ⬜ |
| PROD-19 | Production / Cross-cutting | Post-Sprint hardening | Data integrity and reconciliation audit | ⬜ | ⬜ |
| PROD-20 | Production / Cross-cutting | Post-Sprint hardening | Release candidate, user acceptance y production checklist | ⬜ | ⬜ |

† QA aceptada para avanzar por la instrucción explícita de continuar el roadmap; no representa una sesión manual del usuario. La verificación manual de fases acumuladas queda para el cierre final.
`N/A` indica fase excluida por decisión explícita de alcance; no cuenta como implementación ni como QA aprobada.
