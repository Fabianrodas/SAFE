# Definition of Done — SAFE producción

El sistema no se considera “100% terminado” por completar las pantallas. El release candidate debe satisfacer estos bloques.

## Producto
- RF aplicables implementados y trazables a tests.
- Los tres perfiles completan sus journeys sin mocks autoritativos.
- Estados vacíos/error/loading y refresh/deep-link funcionan.
- Recomendaciones/simulaciones indican carácter orientativo.

## Backend/API
- OpenAPI coherente, cliente frontend alineado.
- Errores estables y request IDs.
- Ninguna regla autoritativa crítica depende del cliente.
- Idempotencia en pagos/webhooks y mutaciones duplicables críticas.

## Datos
- Alembic reproduce schema desde cero.
- Migraciones forward verificadas y estrategia rollback documentada.
- Constraints/uniques/exclusions protegen invariantes importantes.
- Histórico financiero y resultados calculados conservan provenance.
- Backup y restore practicados; RPO/RTO aprobados.

## Seguridad
- Auth/session/cookies/CSRF/CORS/rate limit endurecidos.
- Matrix de roles/permissions/object ownership testeada.
- Admin high-impact policy definida y MFA/step-up según D13.
- Upload pipeline endurecido.
- Secrets fuera de repo/logs/build.
- Dependency/secret/static scans en CI.
- `PROD-18` sin hallazgos críticos/altos abiertos aceptados silenciosamente.

## Rendimiento/operación
- RNF-01/02 medidos con dataset y concurrencia definidos por SRS.
- Métricas, logs estructurados, alertas y dashboards operativos.
- Health/readiness correctos.
- Slow queries principales revisadas con EXPLAIN.
- Scheduler/worker idempotentes y recuperables.

## Terceros
- Payment provider real probado en sandbox y webhooks verificados.
- Conciliación/refund paths probados.
- Email failures/retries no corrompen estado interno.
- Object storage lifecycle/permissions definidos.

## Deployment
- staging cercano a producción.
- CI/CD con quality gates.
- HTTPS/proxy/runtime hardening.
- deploy/rollback/smoke runbooks.
- external outage y disaster recovery drills ejecutados.

## QA
- Agent console tests verdes.
- Browser E2E todos los perfiles verde.
- User acceptance final aprobada.
- `STATUS_BOARD.md` sin fases abiertas no aceptadas.
- `CURRENT_STATE.md` registra release tag/commit y evidencias.
