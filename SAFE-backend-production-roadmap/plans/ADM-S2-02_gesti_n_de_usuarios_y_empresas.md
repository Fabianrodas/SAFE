# ADM-S2-02 — Gestión de usuarios y empresas

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 56 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 2  
**Epic / requerimientos:** E2 / RF-25  
**Dependencias:** ADM-S2-01

## Goal

Buscar/filtrar/estado de cuentas sin permitir edición directa de finanzas sensibles.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminUsersScreen; drawers`  
**DB/modelo relacionado:** `usuario, empresa, colaborador`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Confirm destructive/suspension side effects

No continuar más allá del punto que dependa de una decisión abierta.

## Resolucion autonoma del decision gate y contrato de la fase - 2026-10-02

El usuario autorizo continuar el roadmap sin intervencion y tomar decisiones optimas. Para mantener el cambio reversible y conservar trazabilidad:

- El alcance de escritura es suspender/reactivar una cuenta no ADMIN mediante usuario.estado (ACTIVO <-> SUSPENDIDO). Suspender revoca sus sesiones activas en la misma transaccion; reactivar no restaura sesiones anteriores.
- No se hacen borrados fisicos, cambios en empresa.estado, cambios en datos de negocio/finanzas ni cambios a cuentas ADMIN desde esta fase. Los registros financieros quedan fuera de DTOs y payloads mutables.
- Todo cambio de estado exige ADMIN MFA, ADMIN_ACCESS, CSRF y step-up reciente; rechaza cambios repetidos, estados no administrables y auto-bloqueo. Auditoria antes/despues y revocacion comparten la transaccion.
- Lecturas de cuentas, empresas y colaboradores usan proyecciones paginadas, filtros validados y autorizacion server-side. El frontend no presenta acciones de registro/borrado que hoy solo mutan el seed local.
- Coste si esta decision fuese incorrecta: el borrado definitivo y la suspension de una empresa quedan fuera de ADM-S2-02 y requeriran su fase/contrato propio; no se pierde ni altera informacion productiva.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. ADM-S2-01 está verificada por el agente; QA manual queda pendiente según la autorización explícita de continuar.
- [x] **2. Baseline antes de cambiar código.** Backend check.py 7/7, 445 tests; frontend Vitest 221, lint 0 errores/77 warnings existentes, build:ci PASS; Playwright producción 13/13.
- [x] **3. Capturar comportamiento actual.** AdminUsersScreen consumía el seed local y los controles de registro/borrado/estado no persistían.
- [x] **4. Definir contrato mínimo.** Lecturas paginadas seguras; estado de usuario reversible; autorización, errores y auditoría definidos en la resolución del gate.
- [x] **5. Escribir tests que demuestren el comportamiento.** Cinco pruebas de integración cubren permisos, listados/DTO, filtros/paginación, estado, sesiones y rollback; pruebas API/UI/E2E añadidas.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** RED inicial por rutas 404; RED de revisión por búsqueda completa con `total=0`.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; servicios de consulta/cambio transaccional separados del router.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. No hubo cambio de esquema ni migración.
- [x] **9. Implementar endpoint/adapters.** Listados, paginación, filtros, autorización y transición de estado implementados.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Portal consume API real; controles de mutación local engañosos removidos.
- [x] **11. Tests focalizados por consola.** Integración ADM-S2-02 **5/5** PASS; test de nombre completo RED/GREEN.
- [x] **12. Regresión backend completa.** `check.py` **7/7**, pytest **450/450**, Ruff, formato, mypy, compileall y Alembic PASS.
- [x] **13. Regresión frontend completa.** Vitest **228/228 en 43 archivos**, lint **0 errores / 76 warnings existentes**, `build:ci` PASS.
- [x] **14. DB disposable check.** DB desechable en Alembic head; no se requirió cambio de esquema.
- [x] **15. Revisar seguridad.** Anónimo/rol/MFA/step-up/CSRF, ADMIN objetivo, payload financiero, auditoría, revocación y rollback cubiertos.
- [x] **16. Browser QA del agente** según el bloque siguiente. Playwright producción/API real **14/14**, fixtures limpiados; fallback documentado porque Chrome DevTools MCP no está disponible.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin errores de whitespace; cambios acotados a la fase.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** QA manual queda pendiente.
- [x] **19. Commits enfocados.** Se separan backend, integración portal/E2E y checkpoint documental.
- [x] **20. Marcar `WAITING_USER_QA`; continuar el roadmap bajo la autorización explícita del usuario.** La QA manual se conserva pendiente y no se presenta como aprobada.

## Tests específicos esperados

- `audit every state change`
- `cannot edit financial payload`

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
