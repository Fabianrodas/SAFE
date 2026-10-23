# ADM-S6-10 — Incidencias, auditoría y security alerts

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 64 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E8 / RF-29  
**Dependencias:** BOOT-07, ADM-S2-01

## Goal

Consultar logs/incidencias/auditoría inmutables y mapear alertas de seguridad sin exponer secretos.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminAudit; AdminSecurityAlerts`  
**DB/modelo relacionado:** `log_sistema, incidencia, auditoria_cambio + D05`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D05 alert model

No continuar más allá del punto que dependa de una decisión abierta.

## Checkpoint de pausa (2026-10-02)

Esta fase está **en curso**, no en `WAITING_USER_QA`: se guarda un punto intermedio para pausar por instrucción del usuario. D05 se cerró para MVP como proyección temporal de fallos de login por IP; ver `14_DECISIONS_GATES.md`. La UI/API y la migración `0031_admin_ops_audit_indexes` están implementadas; la migración pasó upgrade, downgrade/upgrade e inspección de índices en ambas bases locales. Antes de reanudar, consultar `CURRENT_STATE.md` para la evidencia exacta y completar Browser QA. No iniciar la fase 65/86.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Git/roadmap/código y dependencias revisados; QA manual previa permanece diferida por instrucción expresa del usuario.
- [x] **2. Baseline antes de cambiar código.** Backend `check.py` y frontend build/lint/tests se ejecutaron antes de implementar.
- [x] **3. Capturar comportamiento actual.** Las superficies dependían de seeds con prioridad, asignación y alertas simuladas que no tenían respaldo persistido.
- [x] **4. Definir contrato mínimo.** D05 se cerró para MVP; ver `14_DECISIONS_GATES.md`.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unit redaction, integración API/DB/seguridad y Vitest API/pantallas.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Los tests API fallaron inicialmente con rutas 404; la regresión detectó después y corrigió el límite de `varchar(32)` del ID Alembic.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; las proyecciones de operaciones y alertas viven en el módulo Admin.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Migración 0031 agrega índices; `safe_test` pasó upgrade limpio, downgrade y upgrade.
- [x] **9. Implementar endpoint/adapters.** Lecturas ADMIN; resolución con step-up TOTP, CSRF, auditoría e idempotencia.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Auditoría, incidencias, alertas y topbar conectados a la API sin fallback a seeds.
- [x] **11. Tests focalizados por consola.** Backend operaciones/redaction 7/7; cobertura de API/frontend incluida en la regresión completa.
- [x] **12. Regresión backend completa.** `backend/check.py`: 7/7 puertas; pytest 544/544.
- [x] **13. Regresión frontend completa.** Sobre `main` 134a34a más la fase reanudada, `npm run test:run:ci` pasó 334/334 en 62 archivos; `npm run build:ci` y ESLint focal pasan. El test de login se alineó con MFA separado y el test Admin detectó/cubrió una carrera de foco que truncaba texto.
- [x] **14. DB disposable check.** Upgrade limpio, integration suite y downgrade/upgrade 0030↔0031 pasaron; `safe_dev` quedó en 0031.
- [x] **15. Revisar seguridad.** Anónimo/rol incorrecto, redacción, historial de solo lectura, umbrales/ventana, step-up, CSRF, idempotencia y 404 están cubiertos.
- [x] **16. Browser QA del agente** según el bloque siguiente. Chrome DevTools MCP no estaba disponible; se usó el fallback Playwright documentado sobre API/DB reales y PostgreSQL desechable. Pasaron 18/18 escenarios del runner, incluido el flujo de esta fase.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin whitespace errors ni cambios ajenos; revisión final repetida antes del commit.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Evidencia y pendientes de pausa registrados.
- [x] **19. Commits enfocados.** UI, backend/migración y documentación se guardan en commits separados por instrucción del usuario.
- [x] **20. Guardar punto seguro y continuar por instrucción expresa del usuario.** ADM-S6-10 queda completada por agente. QA manual pendiente acumulada, no aprobada; se pasa a ADM-S6-11 por autorización expresa de continuar el roadmap.

## Tests específicos esperados

- `cannot tamper audit history`
- `sensitive values redacted`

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
