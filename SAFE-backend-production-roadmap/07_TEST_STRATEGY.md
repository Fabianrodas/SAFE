# Estrategia intensiva de pruebas

La prioridad solicitada es **consola primero, navegador después**, y siempre regresión de lo existente antes de declarar la fase terminada.

## Nivel 0 — Baseline antes de editar

### Frontend actual
```bash
cd frontend
npm ci
npm run build
```

Disponibles desde BOOT-05:
```bash
npm run test:run
npm run lint
```

### Backend después de foundation

Todas las puertas en un comando (disponible desde BOOT-05):
```bash
cd backend
python check.py
```

O por separado:
```bash
cd backend
python -m pytest -q
python -m ruff check .
python -m mypy app
python -m compileall app tests
alembic heads
alembic current
```

Si un comando todavía no existe en la fase actual, reportar `NOT AVAILABLE YET`; no falsear éxito.

## Nivel 1 — Tests focalizados

Ejecutar primero el archivo/caso de la fase. Ejemplos:
```bash
python -m pytest tests/unit/modules/identity/test_login.py -q
python -m pytest tests/integration/api/test_company_endpoints.py -q
npm run test:run -- src/.../specific.test.tsx
```

## Nivel 2 — Regresión de lo existente

Después del test focalizado, correr suites completas del backend y frontend. Un cambio no está listo si solo pasa su test nuevo.

## Nivel 3 — Base de datos desechable

Toda migración:
1. levantar PostgreSQL de test limpio;
2. `alembic upgrade head`;
3. cargar fixtures mínimos;
4. ejecutar integration tests;
5. probar downgrade al punto anterior cuando la migración sea reversible;
6. volver a upgrade;
7. verificar constraints/índices esperados.

Nunca ejecutar experimentos destructivos sobre la DB real del usuario.

## Nivel 4 — Browser QA del agente

Cuando el flujo ya esté integrado frontend↔backend, usar preferentemente **Chrome DevTools MCP**.

Checklist mínimo:
- navegar desde una sesión limpia;
- inspeccionar accessibility/DOM snapshot;
- ejecutar el happy path;
- ejecutar al menos un error path;
- revisar network requests/status/payloads sin exponer secretos;
- revisar console errors/warnings relevantes;
- confirmar que refrescar página mantiene sesión correctamente;
- probar acceso directo a URL protegida;
- probar cambio de role/company cuando aplique;
- probar al menos desktop y viewport móvil en flujos sensibles.

El skill `webapp-testing` de awesome-codex-skills recomienda reconnaissance-then-action y esperar el estado dinámico antes de inspeccionar. Si Chrome DevTools MCP no está disponible, Playwright headless es fallback, no reemplazo silencioso: documentar el cambio.

## Nivel 5 — Security/adversarial

Cada dominio sensible incluye negativos:
- usuario anónimo;
- rol equivocado;
- ID válido de otro usuario/empresa;
- payload con campos extra/mass assignment;
- estados inválidos/repetidos;
- concurrencia donde aplique;
- rate-limit/abuso en endpoints sensibles.

## Nivel 6 — User QA

El usuario recibe una lista concreta de 3–10 pruebas manuales del flujo. El agente se detiene.

## Evidencia

Registrar en `CURRENT_STATE.md`:
- comandos ejecutados;
- tests pass/fail;
- browser paths revisados;
- errores de consola/network;
- commit final.
