# COL-S6-07 — Solicitudes pendientes y detalle seguro

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 49 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-22  
**Dependencias:** COL-S6-06, UE-S6-04

## Goal

Listar solo solicitudes del colaborador, sin liberar datos antes de estado correcto.

## Superficies conocidas

**Frontend a inspeccionar:** `SolicitudesScreen; DetalleSolicitudPanel`  
**DB/modelo relacionado:** `solicitud_contacto`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

No hay gate de producto anticipado. Si durante inspección aparece una contradicción SRS/front/DB que cambie contrato, detenerse y preguntar.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [x] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [x] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [x] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
- [x] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic.
- [x] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [x] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica.
- [x] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos.
- [x] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [x] **14. DB disposable check.** N/A: sin cambio de esquema; Alembic heads/current verificados en `0024_collaborator_availability`.
- [x] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [x] **16. Browser QA del agente** según el bloque siguiente.
- [x] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [x] **19. Commits locales enfocados.** Cuatro commits ligados a la fase por peticion del usuario; hashes anotados en `CURRENT_STATE.md`.
- [x] **20. QA acumulada y continuidad autorizada.** El usuario ordeno continuar; `✅†` registra permiso para avanzar, no inspeccion manual. No detener el roadmap en este punto.

## Tests específicos esperados

- `other collaborator request`
- `already responded`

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

## Cierre COL-S6-07 - 2026-10-02

- Backend: 398 passed; Ruff check/format, mypy, compileall y Alembic heads/current PASS.
- Frontend: Vitest 173 passed/29 archivos; ESLint 0 errores/77 avisos heredados; build de produccion PASS.
- Browser: Playwright focal 9/9 y suite completa 40/40 en produccion. Error 503 y reintento, propiedad/privacidad, contacto/cita tras liberacion, deep link y refresh. Fixtures limpiados.
- Chrome DevTools MCP no disponible; se uso Playwright headless. No hubo cambio de esquema.
- Commit de implementacion y QA manual diferida constan en `CURRENT_STATE.md`; el siguiente paso autorizado es COL-S6-08. D06 continua abierto para proveedor real; mantener SAFE_MOCK.
