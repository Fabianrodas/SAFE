# ADM-S6-03 — Revisión y aprobación de postulaciones

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 57 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-18  
**Dependencias:** ADM-S2-02, COL-S6-02

## Goal

Revisar credenciales, aprobar/rechazar transaccionalmente y activar perfil/usuario.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminApplicationReviewDialog`  
**DB/modelo relacionado:** `postulacion_profesional, colaborador, usuario`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Credential verification is human process; backend records evidence/state only

No continuar más allá del punto que dependa de una decisión abierta.

## Resolución autónoma del gate y contrato de la fase — 2026-10-02

La instrucción vigente del usuario autoriza completar el roadmap sin intervención humana y tomar la decisión más segura. Se conserva el juicio profesional como responsabilidad humana: SAFE no determina si una licencia o credencial es auténtica, vigente o suficiente.

- El ADMIN debe registrar una nota breve de evidencia al aprobar, indicando fuente consultada y resultado, sin copiar identificadores completos ni secretos. El backend exige la nota, registra actor, instante, estado y evidencia en la auditoría append-only existente y rechaza decisiones repetidas. Rechazar requiere motivo; mover a `EN_REVISION` no provisiona identidad.
- Listado/detalle son proyecciones ADMIN paginadas y filtrables. No exponen `storage_key`, URLs cargadas por el postulante ni metadatos internos del proveedor. Los adjuntos solo se descargan por el API tras comprobar sesión ADMIN con MFA y `ADMIN_ACCESS`; la respuesta es privada, sin caché y `attachment`.
- Todas las transiciones llaman `review_professional_application` y comparten su bloqueo/auditoría con la transacción de activación. Aprobar crea cuenta y colaborador `INACTIVO`, genera token de un uso y envía el enlace por el adapter existente; la respuesta del API nunca incluye el token. La persona activa su cuenta por el flujo ya implementado antes de poder usar el perfil.
- No se agrega motor de validación de credenciales ni estado de “verificado automáticamente”. Se reutilizan los archivos privados y el ledger de auditoría; la fase no requiere migración salvo que la inspección del código demuestre una brecha real para conservar evidencia.
- Coste si este contrato fuese incorrecto: una nota libre podría ser insuficiente para auditoría normativa; la decisión es reversible a una tabla de revisiones dedicada y no afecta la autenticidad ni los archivos originales.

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
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(adm-s6-03): revisión y aprobación de postulaciones` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

## Tests específicos esperados

- `approve incomplete`
- `repeat approval`
- `audit reviewer`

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
