# PROD-10 — Email reliability y templates

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 76 de 86  
**Perfil:** Production / Cross-cutting  
**Sprint de origen:** Post-Sprint hardening  
**Epic / requerimientos:** RNF / Production  
**Dependencias:** PROD-09, ADM-S6-09

## Goal

Retries/backoff/dedup, unsubscribe/preferences, provider adapter.

## Superficies conocidas

**Frontend a inspeccionar:** `email-related UX`  
**DB/modelo relacionado:** `notifications/templates`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D07 provider

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Dependencia PROD-09 y D07/D04 revisados; alcance implementado conforme a la especificación aprobada.
- [x] **2. Baseline antes de cambiar código.** Backend 589 tests, gates locales y frontend 386 tests/build/OpenAPI/lint tomados de la línea base de PROD-09.
- [x] **3. Capturar comportamiento actual.** Se confirmó envío best-effort después del commit y ausencia de reintentos para notificaciones de colaborador.
- [x] **4. Definir contrato mínimo.** Especificación aprobada en `docs/superpowers/specs/2026-11-04-prod-10-email-reliability-design.md`; no cambia API pública.
- [x] **5. Escribir tests que demuestren el comportamiento.** Plantillas, outbox, preferencias, idempotencia y fallo del sink cubiertos.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** RED observado antes de implementar para la plantilla y el antiguo envío best-effort.
- [x] **7. Implementar dominio/application primero**; el productor escribe notificación y evento de outbox en una transacción.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. No se requiere migración; se reutiliza `0033_transactional_outbox`.
- [x] **9. Implementar endpoint/adapters.** Se retiró el envío post-commit y se añadió el handler local idempotente.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** No aplica: la fase no modifica frontend ni contrato API.
- [x] **11. Tests focalizados por consola.** Colaborador, reseñas, preferencias de ambos perfiles y plantillas: 20/20.
- [x] **12. Regresión backend completa.** 593/593 en `safe_test`.
- [x] **13. Regresión frontend completa.** No hay cambios frontend; la última línea base documentada pasó build, 386 tests, OpenAPI y lint.
- [x] **14. DB disposable check.** Pruebas de integración contra `safe_test`; sin cambio de esquema ni migración.
- [x] **15. Revisar seguridad.** Payload contiene solo ID de notificación, no email/contenido/token; el worker comprueba destinatario y preferencias vigentes.
- [x] **16. Browser QA del agente.** No aplica a esta fase exclusivamente de backend.
- [x] **17. Revisar `git diff` y `git diff --check`.** Diff limitado a PROD-10, sin datos temporales o secretos.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** QA manual permanece pendiente y documentada.
- [x] **19. Commit único y enfocado.** `feat(prod-10): email reliability y templates`.
- [x] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar PROD-11 hasta revisión manual.

## Tests específicos esperados

- `provider down`
- `duplicate delivery prevention`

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

### Pasos concretos para PROD-10

1. En `local`, inicia el worker siguiendo `PROD-09_OUTBOX_RUNBOOK.md`.
2. Completa una solicitud de Marketplace con `SAFE_MOCK` y confirma que aparece la notificación interna del colaborador.
3. Confirma que el sink local recibe un único correo con asunto fijo de nueva solicitud, aunque el evento de pago se repita.
4. Desactiva correo o cambia la frecuencia a semanal antes de procesar un evento pendiente; confirma que no se agrega archivo al sink y que la notificación interna sigue visible.
5. Publica una reseña con preferencia inmediata y confirma que el correo usa el asunto fijo de reseña.
6. Comprueba que las rutas de verificación, recuperación y activación siguen funcionando sin cambios.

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
