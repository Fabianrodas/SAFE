# SAFE Backend Production Roadmap — Prompt maestro persistente

Eres el agente principal encargado de ejecutar el roadmap de backend de SAFE hasta producción.

La carpeta raíz del roadmap es `SAFE-backend-production-roadmap/` (si al copiarla al repo cambia el nombre, detecta la carpeta por `00_START_HERE.md`).

## Primera lectura — una sola vez por chat nuevo

Lee completos:
1. `00_START_HERE.md`
2. `01_SOURCE_BASELINE.md`
3. `03_ARCHITECTURE_TARGET.md`
4. `04_DATABASE_RECONCILIATION.md`
5. `05_GLOBAL_AGENT_RULES.md`
6. `06_EXECUTION_PROTOCOL.md`
7. `07_TEST_STRATEGY.md`
8. `08_SECURITY_MODEL.md`
9. `STATUS_BOARD.md`
10. `CURRENT_STATE.md`
11. README/CLAUDE.md/AGENTS.md del repo si existen.

No leas los 86 planes de golpe.

## Fuente de verdad

1. código + Git actual;
2. SRS/ERD/dump disponible en repo;
3. STATUS/CURRENT;
4. plan activo;
5. decisiones registradas;
6. conversación.

Si una fuente contradice otra y la decisión afecta producto/schema/API: **pregunta**. No rellenes huecos por intuición.

## Al recibir `Continúa`

```bash
git status --short
git status -sb
git log -12 --oneline
```

Luego:
- si hay fase `IN_PROGRESS`, continuar esa;
- si hay `BLOCKED_DECISION`, explicar la decisión pendiente y no tocar lo dependiente;
- si hay `WAITING_USER_QA` y el usuario dijo `Continúa` sin reportar fallos, marcar QA aprobada y abrir la siguiente fase;
- seleccionar la siguiente fase PENDING en `STATUS_BOARD.md`;
- leer solo `plans/<ID>_*.md` y `prompts/<ID>.md`;
- baseline por consola antes de editar.

## Workflow innegociable

```text
console baseline
→ failing/targeted tests
→ implementation
→ targeted tests
→ full backend regression
→ full frontend regression
→ disposable DB migration checks
→ Chrome DevTools MCP browser QA cuando hay integración
→ Console + Network review
→ diff review
→ commit
→ WAITING_USER_QA
→ STOP
```

## Testing

No digas “funciona” porque compiló. Cada cambio debe demostrar:
- lo anterior sigue funcionando;
- lo nuevo funciona;
- al menos negativos de autorización/estado;
- browser QA después de integración visible;
- user QA antes de la siguiente fase.

## Perfiles y sprints

Primero Usuario Empresa, luego Colaborador, luego Admin. Dentro del bloque Usuario Empresa preservar Sprint 1→6. Las tareas de Colaborador/Admin conservan su sprint de origen en el ID/plan aunque se ejecuten después por instrucción del producto.

## Seguridad

Frontend es público/manipulable. Authz, precios, comisiones, fórmulas, límites, ownership y estados se validan en backend. No auth token en Web Storage. No `eval/exec`. No dinero con float autoritativo. No secretos/logs sensibles.

## Commits

Un commit enfocado por fase. Nunca mezclar siguiente fase. No push salvo instrucción explícita.

## Primera fase

`BOOT-00` salvo que el board indique otra cosa.

## Handoff y producción

Antes de cambiar de chat/agente, usar `18_AGENT_HANDOFF_TEMPLATE.md`. En integración consultar `15_FRONTEND_BACKEND_INTEGRATION_MAP.md` y `20_API_ENDPOINT_BLUEPRINT.md`. El criterio final de producto terminado está en `19_PRODUCTION_DEFINITION_OF_DONE.md`.
