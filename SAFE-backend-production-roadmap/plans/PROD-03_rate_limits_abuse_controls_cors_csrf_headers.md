# PROD-03 — Rate limits, abuse controls, CORS/CSRF/headers

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 69 de 86  
**Perfil:** Production / Cross-cutting  
**Sprint de origen:** Post-Sprint hardening  
**Epic / requerimientos:** RNF / Production  
**Dependencias:** UE-S1-05, UE-S3-04

## Cierre aprobado (2026-10-30)

**Estado:** completada para avanzar, QA `✅†` por la instrucción explícita de continuar; no hubo sesión manual del usuario. D61 registra la opción 1 aprobada.

- Se cierra la revisión de CORS, CSRF, headers de seguridad, límites de tamaño de recursos y controles 429 acotados existentes (bloqueo TOTP administrativo). Los límites de uploads ya responden `413`.
- La evidencia existente cubre allowlist CORS, preflight, credenciales, HTTPS en configuración productiva, CSRF double-submit/mutaciones y headers (`backend/tests/security/test_cors.py`, `test_csrf.py`, `test_security_headers.py`), además de integración TOTP/uploads.
- Baseline aportado para el cierre: `check.py` backend con 7 gates y **556 tests** aprobados; Alembic current=head `0031_admin_ops_audit_indexes`; frontend build, **386 tests**, OpenAPI y lint aprobados (0 errores; 57 warnings existentes).
- Este corte solo actualiza documentación: sin código, comportamiento runtime, esquema/migraciones, endpoints ni UI. No requiere integración frontend ni Browser QA nuevo. Las tareas de implementación/tests nuevos del procedimiento genérico no aplican; se revisa el diff documental y `git diff --check` antes del commit.
- **Pendiente explícito en PROD-15: throttling global por IP**, junto con reverse proxy/HTTPS. Definir primero la topología de proxies de confianza y la IP cliente confiable; luego implementar políticas/límites y pruebas 429/spoofing. PROD-15 y el hardening productivo completo siguen pendientes.
- D21 permanece vigente para orígenes: allowlist explícita, HTTPS en staging/production, sin `*`; el dominio real se fija en PROD-15.
- QA manual acumulada pendiente para el cierre final; `†` solo acepta avanzar. Siguiente fase: PROD-04 (70/86).

El procedimiento siguiente queda como referencia del plan original; el alcance y cierre efectivos son los de este bloque y D61.

## Goal

Hardening de business flows sensibles y resource budgets.

## Superficies conocidas

**Frontend a inspeccionar:** `auth/payment/search forms`  
**DB/modelo relacionado:** `sessions/logs`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D21 mantiene la política de orígenes; dominio real y topología de proxies de confianza se resuelven en PROD-15. D61 permite cerrar el alcance documentado de PROD-03 y difiere allí el throttling global por IP.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [ ] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [ ] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [ ] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [ ] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
- [ ] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores.
- [ ] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio.
- [ ] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino.
- [ ] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic.
- [ ] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs.
- [ ] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [ ] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica.
- [ ] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos.
- [ ] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [ ] **14. DB disposable check.** Si hubo schema: upgrade limpio, integration suite, downgrade/upgrade cuando sea seguro, inspección de constraint/índice.
- [ ] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [ ] **16. Browser QA del agente** según el bloque siguiente.
- [ ] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [ ] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(prod-03): rate limits, abuse controls, cors/csrf/headers` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

## Tests específicos esperados

- `429 policies`
- `CSRF mutation suite`
- `origin tests`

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
