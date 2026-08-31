# Protocolo persistente de ejecución

## Estados

- `PENDING`
- `IN_PROGRESS`
- `BLOCKED_DECISION`
- `BLOCKED_TEST`
- `WAITING_USER_QA`
- `DONE`

## Apertura de fase

1. Ver Git.
2. Leer `CURRENT_STATE.md` y `STATUS_BOARD.md`.
3. Leer el plan activo y su prompt.
4. Inspeccionar solo archivos citados + dependencias directas.
5. Ejecutar baseline por consola **antes de editar**.
6. Registrar baseline en `CURRENT_STATE.md`.

## Ciclo técnico obligatorio

```text
baseline existente
→ tests nuevos que fallen cuando corresponda
→ implementación
→ tests focalizados
→ regresión backend completa
→ regresión frontend completa
→ migración upgrade/downgrade en DB desechable si aplica
→ browser QA con Chrome DevTools MCP si hay flujo visible
→ revisar logs/network/console
→ git diff
→ commit
→ WAITING_USER_QA
→ STOP
```

## User QA gate

Después del commit, entregar al usuario una lista corta y exacta de acciones manuales. No avanzar hasta respuesta explícita.

Si el usuario reporta fallo:
- volver a `IN_PROGRESS` en la misma fase;
- reproducir;
- escribir test de regresión;
- corregir;
- repetir todos los gates;
- nuevo commit o amend solo si apropiado y todavía no se publicó.

Si el usuario dice `Continúa` mientras `WAITING_USER_QA`:
- interpretar como QA aprobada solo si no reportó errores;
- marcar QA usuario ✅;
- si el workflow exige push y el usuario no lo hizo, pedirlo/esperar según política del repo;
- abrir siguiente fase según board.

## Decisiones bloqueantes

Cuando el plan contenga `DECISION GATE`:
- presentar contexto + 2–3 opciones + recomendación;
- no elegir silenciosamente;
- registrar la decisión en `14_DECISIONS_GATES.md` y `CURRENT_STATE.md`.
