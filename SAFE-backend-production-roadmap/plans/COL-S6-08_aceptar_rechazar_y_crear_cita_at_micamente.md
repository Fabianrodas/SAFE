# COL-S6-08 — Aceptar/rechazar y crear cita atómicamente

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 50 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-22  
**Dependencias:** COL-S6-07

## Goal

Revalidar slot al aceptar; crear máximo una cita; rechazo con motivo y refund workflow.

## Superficies conocidas

**Frontend a inspeccionar:** `Aceptar/Rechazar dialogs`  
**DB/modelo relacionado:** `solicitud_contacto, cita, pago`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

**D06 continúa OPEN para proveedor real.** Esta fase implementa solo el flujo `SAFE_MOCK` en local/test, según D55: no llama ni modela un proveedor externo. Un pago aprobado cuyo proveedor no sea `SAFE_MOCK` falla cerrado y deja solicitud/pago intactos. No cerrar D06.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [x] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [x] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [x] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unit, integración API/transacción y runner/browser.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Se observó RED antes de implementar.
- [x] **7. Implementar dominio/application primero**; reglas transaccionales aisladas en `collaborators.responses`.
- [x] **8. Implementar persistencia/migración** Alembic `0025_mock_payment_refunds`, sin activar proveedor externo.
- [x] **9. Implementar endpoint/adapters.** Owner-scoped, sesión, CSRF, validación de payload y estados.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Acciones API en lista/detalle y errores recuperables.
- [x] **11. Tests focalizados por consola.** Incluye permisos, estados, reembolso, carreras, carga y red.
- [x] **12. Regresión backend completa.** `backend/check.py`: 7/7 puertas; pytest 414/414.
- [x] **13. Regresión frontend completa.** Vitest 178/178; lint 0 errores/77 warnings heredados; build PASS.
- [x] **14. DB disposable check.** Integración sobre `safe_test`, head limpio; `safe_dev` en `0025_mock_payment_refunds`.
- [x] **15. Revisar seguridad.** Sesión, rol, owner, CSRF, campos extra, idempotencia/duplicados y fallos sin commit parcial.
- [x] **16. Browser QA del agente.** Playwright producción completo 41/41, fixtures limpios; Chrome DevTools MCP no disponible.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin artefactos de pruebas ni cambios fuera del alcance.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Incluye decisión D03 y handoff S6-09.
- [x] **19. Commits locales enfocados.** Separados por backend, frontend, browser y documentación a petición del usuario.
- [x] **20. Dejar checkpoint listo.** QA visual manual se marca `✅†` conforme a la autorización explícita de continuar; no detiene S6-09.

## Tests específicos esperados

- `double accept race`
- `overlap race`
- `reject after accept`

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
