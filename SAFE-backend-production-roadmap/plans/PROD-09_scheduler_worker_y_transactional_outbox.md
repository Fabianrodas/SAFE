# PROD-09 — Scheduler, worker y transactional outbox

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 75 de 86  
**Perfil:** Production / Cross-cutting  
**Sprint de origen:** Post-Sprint hardening  
**Epic / requerimientos:** RNF / Production  
**Dependencias:** UE-S4-10, UE-S3-04

## Goal

Separar trabajo background confiable: reminders, renewals, email, retries.

## Superficies conocidas

**Frontend a inspeccionar:** `notification refresh`  
**DB/modelo relacionado:** `outbox/jobs`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D09 queue backend — cerrado para esta fase: PostgreSQL outbox/worker local, sin Redis. D06/D07 y despliegue productivo siguen abiertos.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Se revisaron Git, plan/prompt, estado, decisiones, notificaciones, adapters y esquema.
- [x] **2. Baseline antes de cambiar código.** Backend 586/586 con `SAFE_TEST_DATABASE_URL` aislada; Ruff, formato, mypy, compileall y Alembic PASS. Frontend OpenAPI, 386/386, build y lint (57 warnings previos) PASS.
- [x] **3. Capturar comportamiento actual.** API creaba inbox y enviaba email best-effort síncrono tras commit; un crash podía perder el email.
- [x] **4. Definir contrato mínimo.** Inbox y job de email se escriben juntos; respuesta agrega `email_queued_count`; el worker revalida destinatario y contenido desde PostgreSQL.
- [x] **5. Escribir tests que demuestren el comportamiento.** Integración cubre idempotencia, lease/reclaim, reintento, inbox/outbox y entrega local.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** RED observado por módulo outbox inexistente.
- [x] **7. Implementar dominio/application primero.** Enqueue, claim, complete, retry, scheduler diario por usuario y worker polling.
- [x] **8. Implementar persistencia/migración.** Alembic `0033_transactional_outbox`; upgrade, downgrade y re-upgrade validados.
- [x] **9. Implementar endpoint/adapters.** Recordatorio escribe outbox transaccional; sink local idempotente; errores se almacenan como códigos estables.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** OpenAPI/TypeScript y tipo público actualizados; sin cambio visual.
- [x] **11. Tests focalizados por consola.** Outbox/API/sink/migración **27/27 PASS**.
- [x] **12. Regresión backend completa.** **589/589 PASS**; Ruff, formato, mypy y compileall PASS.
- [x] **13. Regresión frontend completa.** OpenAPI, **386/386**, build PASS; lint 0 errores/57 avisos preexistentes.
- [x] **14. DB disposable check.** `safe_test`: upgrade limpio, integración, downgrade/upgrade, tabla/constraints; Alembic `0033_transactional_outbox` current/head.
- [x] **15. Revisar seguridad.** Payload guarda UUIDs, no correo ni secretos; handler vuelve a leer datos; errores genéricos; sink local bloqueado fuera de local/test.
- [x] **16. Browser QA del agente.** No hubo cambio visual; API, entrega asíncrona y error path verificados mediante integración httpx. QA manual del usuario pendiente.
- [x] **17. Revisar `git diff` y `git diff --check`.** Revisados antes de cierre.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Estado, decisiones, tests, límites, runbook y QA pendiente documentados.
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(prod-09): scheduler, worker y transactional outbox` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

## Tests específicos esperados

- `exactly-once effect/idempotent consumer`
- `crash between commit/send`

### Negativos estándar

- endpoint sin autenticación si requiere sesión;
- role incorrecto;
- ID de otra empresa/usuario/colaborador;
- campos extra sensibles en payload;
- estado repetido/inválido;
- límites de tamaño/paginación si aplica;
- error externo no deja commit parcial si aplica.

## Browser QA del agente — obligatorio

Usar Chrome DevTools MCP sobre un entorno local/staging desechable:

1. abrir la ruta principal de la fase;
2. esperar a que la app termine su carga dinámica;
3. inspeccionar snapshot/DOM accesible;
4. ejecutar happy path;
5. ejecutar al menos un error path;
6. revisar Network: endpoints esperados, códigos, ausencia de requests duplicadas anómalas;
7. revisar Console: ningún error nuevo;
8. refrescar y repetir el estado crítico;
9. probar URL directa/protegida cuando aplique;
10. guardar en CURRENT_STATE qué se verificó.

Si Chrome DevTools MCP no está disponible, declarar el bloqueo o usar Playwright headless solo como fallback aprobado/documentado.

## QA manual del usuario

Al terminar, el agente debe entregar entre 3 y 10 pasos concretos para que el usuario pruebe **esta fase**, incluyendo al menos:

1. happy path principal;
2. refresh/deep link si hay UI;
3. un error visible y recuperable;
4. una regresión de la funcionalidad inmediatamente anterior;
5. confirmar que diseño/copy existente no cambió sin requerimiento.

El usuario prueba. Si reporta un problema, la fase continúa abierta.

## Definition of Done

- feature respaldada por tests automáticos;
- regresión previa verde;
- autorización server-side verificada;
- DB consistente/transaccional;
- frontend integrado solo en alcance;
- browser QA del agente completada si aplica;
- usuario pendiente/aprobado según board;
- documentación/state actualizados;
- un commit enfocado;
- ningún TODO/TBD de implementación escondido dentro de la fase.
