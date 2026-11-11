# SAFE Backend Production — pendientes

Las fases anteriores a PROD-12 se entregaron por el agente. PROD-11 queda fuera de alcance por D06: no habrá cobros ni movimiento de dinero. `SAFE_MOCK` solo simula local/test y staging/production requieren `SAFE_PAYMENT_PROVIDER=NONE`.

El mapa activo conserva únicamente PROD-12 a PROD-20. PROD-14 se reactivó por decisión del usuario (D62). La QA manual acumulada de fases ya entregadas sigue pendiente; avanzar por autorización del usuario no equivale a que esa revisión se haya realizado. Para historial, decisiones y evidencia por fase, consultar `CURRENT_STATE.md`.

| Fase pendiente | Estado | Lo que falta |
|---|---|---|
| PROD-12 | En curso | Ensayo local con el esquema SAFE completo ya pasó (64 tablas, 2026-11-08). Falta elegir plataforma, backups programados/cifrados y demostrar PITR y RPO/RTO antes de producción. |
| PROD-13 | Entregada por agente; QA de usuario pendiente | Exportación propia de cuenta y solicitudes de eliminación revisables (D11) implementadas y probadas. Plazos de retención y borrado irreversible quedan sujetos a revisión legal. |
| PROD-14 | En curso (D62 reactivado) | CI-1 verde en GitHub Actions (backend + frontend en cada push/PR). CI-2 seguridad verde en GitHub Actions; Dependabot activo (solo parches/menores, mayores a mano). CI-3 E2E verde en GitHub Actions (suite completa + auditoría en cada push a main). CI-4 imágenes verde en GitHub Actions (smoke del stack + Trivy + publicación en GHCR); CD-5/6 preparados sin destino. Plan: `plans/PROD-14_CI_CD_FASES.md`. |
| PROD-15 | Entregada localmente; QA de usuario pendiente | D64: VM + Docker Compose con Caddy/HTTPS, proxy de confianza, throttling por IP, imágenes sin root y apagado ordenado; smoke en Docker verificado. Falta dominio real (D21) y provisión de infraestructura. |
| PROD-16 | Completada por agente; QA de usuario pendiente | 503 `DATABASE_UNAVAILABLE` ante caída de DB, ensayos Docker de caída/recuperación y rollback (A sin pérdida, B con downgrade), ensayo de outbox y restore. RPO/RTO productivos dependen de PROD-12. |
| PROD-17 | Completada por agente; QA de usuario pendiente | E2E 63/63 en macOS con barrido multi-perfil. Corrigió 500 en solicitudes Marketplace, logout que dejaba la sesión viva o iba al login, consultas con empresa demo y títulos faltantes. Pendientes: fotos de terceros en páginas públicas y error boundary. |
| PROD-18 | Completada por agente; QA de usuario pendiente | Inventario de rutas, barrido adversarial (5.476 peticiones, 0 errores 5xx), freno a la fuerza bruta del login, XSS de `sitio_web` y error boundary. Open redirect y SSRF revisados. |
| PROD-19 | Completada por agente; QA de usuario pendiente | Auditor de integridad de solo lectura (18 invariantes) integrado en los runners E2E y de carga: 24.100 registros y flujos E2E sin errores. Falta auditar una copia de datos reales antes de producción. |
| PROD-20 | Pendiente | Después de PROD-16 a PROD-19: release candidate, QA manual acumulada, aceptación del usuario y checklist del entorno productivo. |

## Gates y límites vigentes

- **D06 — Cobros:** cerrado fuera de alcance. No integrar proveedores, checkout cobrable, reembolsos ni conciliación de pagos.
- **D07 — Correo productivo:** cerrado para MVP con SMTP genérico configurable; falta contratar proveedor, credenciales y DNS.
- **D11 — Retención/borrado:** cerrado para MVP (2026-11-08) con solicitudes revisables sin purga automática; plazos de retención y cualquier borrado irreversible siguen requiriendo revisión legal.
- **D12 — Recuperación:** RPO ≤1 h y RTO ≤4 h son objetivos de diseño, no SLA ni capacidad productiva verificada.
- **D21/D61/D64 — Dominio/proxy:** topología y throttling resueltos (D64); falta el dominio real y la provisión de la VM.
- **D62 — CI:** reactivado por decisión del usuario. CI-1 a CI-4 verdes; CD-5/CD-6 esperan la VM, el dominio y PITR.
