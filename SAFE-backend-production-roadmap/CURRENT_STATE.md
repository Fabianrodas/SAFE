# CURRENT STATE

## Checkpoint 2026-09-29

- **Active phase:** `UE-S1-03`; **status:** `IN_PROGRESS`.
- **Last agent-verified phase:** `UE-S1-02`; User QA manual sigue pendiente junto con UE-S1-01, por instrucci?n expresa del usuario se acumula hasta el cierre del roadmap.
- **UE-S1-02 implementado:** `POST /api/v1/auth/register` crea cuenta EMPRESA sin empresa, normaliza email, aplica pol?tica de contrase?a de 12?128 caracteres, usa Argon2id, guarda aceptaci?n versionada de T?RMINOS y PRIVACIDAD en la misma transacci?n y mantiene `correo_verificado=false`. La API rechaza campos extra y no devuelve hashes/secretos. El cat?logo legal se comparte entre consulta p?blica y registro.
- **Migraci?n:** `0002_identity_catalog_seed` crea roles ADMIN/EMPRESA/COLABORADOR y documentos legales T?RMINOS/PRIVACIDAD 1.0. Upgrade/downgrade/upgrade pas? en `safe_test`; aplicada tambi?n en `safe_dev`, actual en `0002_identity_catalog_seed`. Consulta confirm? los 3 roles y los 2 documentos.
- **Backend:** `backend/check.py` 7/7; pytest 135/135; Ruff check y format, mypy, compileall, Alembic heads y current pasan.
- **Frontend:** `npm run test:run` 21/21; lint 0 errores y 77 warnings heredados; build PASS con aviso existente de chunk principal ~1.14 MB. UI de registro integrada con API y consentimiento legal din?mico. Mantiene dise?o actual.
- **QA del navegador:** el skill `browser-use` est? cargado; en esta sesi?n no hay herramienta de navegador integrada/node_repl. Se probar? por fallback Playwright seg?n `07_TEST_STRATEGY.md`, document?ndolo expl?citamente.
- **QA manual de usuario:** diferida hasta el final por instrucci?n expresa; checks User QA siguen sin marcar.
- **Decisi?n pendiente no bloqueante para UE-S1-02:** exigir verificaci?n de email antes del login; se registrar? junto con pol?tica de login en UE-S1-04. Registro ya deja la cuenta sin verificar.
- **Commit UE-S1-02:** pendiente de crear despu?s de `git diff --check` y revisi?n del diff.
- **Pr?ximo paso exacto:** abrir el alcance UE-S1-03 en SRS, blueprint y modelo de datos; inspeccionar las columnas/tokens existentes para crear el lifecycle de verificaci?n email single-use, hasheado y con expiraci?n.


## Test evidence

### BOOT-00

- Git baseline: `main...origin/main`, working tree clean before changes; recent history inspected through 12 commits.
- `npm ci` desde `frontend/`: PASS; 134 packages installed. npm reported 5 known dependency vulnerabilities (3 moderate, 2 high) and one `esbuild` install-script warning; dependency remediation is outside this phase.
- `npm run build` desde `frontend/`: PASS outside the filesystem sandbox; TypeScript and Vite completed, 2,095 modules transformed. The sandboxed attempt failed only because access to a parent directory was denied.
- Build warning retained for later performance work: the main minified JavaScript chunk is approximately 1.14 MB.
- Frontend test/lint scripts: NOT AVAILABLE YET (`package.json` only defines `dev`, `build`, and `preview`).
- Backend pytest/Ruff/mypy/compileall/Alembic checks: NOT AVAILABLE YET; no backend implementation exists in this phase.
- Browser QA: NOT APPLICABLE; no visible frontend behavior or integration changed.
- TDD cycle: NOT APPLICABLE; this phase changes repository documentation/state only and adds no production behavior.
- Repository shape: frontend remains under `frontend/`; `backend/` is empty after removal of the consumed initial prompt; roadmap remains under `SAFE-backend-production-roadmap/`.
- Final whitespace/diff/status checks: PASS before the focused phase commit.

### BOOT-03

- DECISION GATE "baseline migration strategy" cerrado como D17; ver `14_DECISIONS_GATES.md`. El esquema heredado se encontró en la base local `safe_db` y se versionó como `backend/alembic/baseline/safe_baseline_schema.sql` (4.443 líneas, 58 `CREATE TABLE`).
- Decisión derivada D18: driver `asyncpg` para la app y `psycopg` para Alembic, con `SAFE_DATABASE_URL` sin driver.
- Infraestructura creada en el PostgreSQL 18.4 local: rol `safe_app` (sin superusuario, sin CREATEDB) y bases `safe_dev` y `safe_test`, ambas con `OWNER safe_app`. La base heredada `safe_db` no se modificó en ningún momento: solo se leyó con `pg_dump --schema-only`.
- Credenciales generadas con `secrets.token_urlsafe(24)` y escritas únicamente en `backend/.env`, que está en `.gitignore`. No hay credenciales en el repositorio ni en `alembic.ini`.
- TDD: 17 tests nuevos escritos antes de la implementación; `pytest` RED con `ModuleNotFoundError: No module named 'app.db.session'`, luego GREEN.
- `python -m pytest`: 28/28 PASS (9 unitarios de configuración, 5 de contrato de health, 4 de readiness, 5 de migraciones, 4 de sesión/transacción, 1 de single head).
- `python -m ruff check .`, `ruff format --check .`, `mypy app alembic` (strict), `compileall app tests alembic`: PASS.
- `alembic heads`: `0001_safe_baseline (head)`, un solo head. `alembic upgrade head` sobre `safe_dev` limpio: PASS; `alembic current` confirma la revisión.
- DB desechable (`safe_test`): `DROP SCHEMA public CASCADE` + `upgrade head` reconstruye 58 tablas, 5 vistas, 23 enums, 3 extensiones, 112 FK, 78 CHECK, 1 constraint de exclusión (`ex_cita_sin_solapamiento`) y 55 triggers. `downgrade base` deja el esquema en 0 tablas/0 vistas y `upgrade head` vuelve al mismo baseline: PASS.
- Invariantes de seguridad verificados por test: `sesion_usuario_token_hash_key` único, `ex_cita_sin_solapamiento` presente y triggers append-only sobre `auditoria_cambio` y `log_sistema`.
- Guardia de `--autogenerate` verificada: se generó una revisión de prueba con el baseline aplicado y el `upgrade()` salió vacío (`pass`), es decir Alembic no propone borrar las 58 tablas heredadas todavía sin modelo ORM. La revisión de prueba se eliminó.
- Guardia de `downgrade` del baseline: bloqueado con `RuntimeError` si `SAFE_ENVIRONMENT=production`, porque destruye el esquema completo.
- Bug encontrado y corregido durante la fase: el readiness devolvía 503 correcto pero por la excepción equivocada. `asyncpg` deja escapar excepciones propias que SQLAlchemy no envuelve (`ConnectionDoesNotExistError`), así que capturar solo `SQLAlchemyError` habría producido un 500 con traza del driver. El handler ahora captura `Exception` a propósito y nunca propaga el detalle del driver.
- HTTP real con `uvicorn app.main:app`: `/api/v1/health` → 200, `/api/v1/health/ready` → 200 `{"status":"ready","database":"ok"}`. Repetido con `--reload`: 200. Antes del cambio de driver este mismo comando devolvía 503 `DATABASE_UNAVAILABLE`.
- Browser QA: NOT APPLICABLE en esta fase; no hay superficie visual nueva más allá de `/docs`, ya verificado en BOOT-02.
- Frontend: sin cambios en esta fase; no se re-ejecutó el build (verificado con `git status`).

### BOOT-04

- Sin DECISION GATE de producto. No apareció contradicción SRS/front/DB en el alcance de la fase.
- TDD: 21 tests nuevos antes de implementar; RED con `ModuleNotFoundError: No module named 'app.core.logging'`.
- `python -m pytest`: 69/69 PASS. `ruff check`, `ruff format --check`, `mypy app alembic` (strict), `compileall`: PASS. Cero warnings en la suite.
- Sobre de error implementado según `09_API_STANDARDS.md`: `{"error": {"code", "message", "field_errors", "request_id"}}`, con códigos estables por status y `AppError` + subclases 400/401/403/404/409/422/429/503.
- Verificado por HTTP real: 404 → `NOT_FOUND`, 405 → `METHOD_NOT_ALLOWED`, 422 → `VALIDATION_ERROR` con `field_errors` por campo, 500 → `INTERNAL_ERROR` sin filtrar mensaje ni clase de excepción, 503 → `DATABASE_UNAVAILABLE`.
- Correlación: `X-Request-ID` en toda respuesta y en el sobre de error. Un id entrante válido (UUID) se reutiliza; uno hostil se descarta y se genera otro. Verificado con `no-es-uuid`, `../../etc/passwd`, cadena de 500 caracteres, inyección de atributo y salto de línea (este último lo rechaza uvicorn en el parser HTTP).
- Bug de diseño corregido durante la fase (1): `ServerErrorMiddleware` de Starlette es siempre la capa más externa, así que un 500 emitido por `add_exception_handler(Exception, ...)` salía sin `X-Request-ID`. El 500 lo emite ahora `RequestContextMiddleware`, que sí puede añadir la cabecera, y solo si la respuesta no empezó a enviarse.
- Bug de diseño corregido durante la fase (2): `route` en el access log traía `/health` en vez de `/api/v1/health`. FastAPI monta los routers incluidos (`_IncludedRouter`), así que `scope["route"].path_format` llega sin prefijo y `root_path` viene vacío. La plantilla se reconstruye sustituyendo por segmento los valores de `path_params`, lo que además mantiene baja la cardinalidad (`/api/v1/empresas/{empresa_id}/periodos/{periodo}`).
- Bug de diseño corregido durante la fase (3): `alembic/env.py` llamaba `fileConfig(...)` con el valor por omisión `disable_existing_loggers=True`, que apagaba los loggers de la aplicación en cuanto Alembic corría en el mismo proceso. Se detectó porque los tests del access log fallaban solo cuando corrían después de los tests de migraciones. Tiene test de regresión.
- Bug de diseño corregido durante la fase (4): el `request_id` se leía del `ContextVar` al formatear, así que un registro formateado fuera del contexto del request lo perdía. Ahora se adjunta al `LogRecord` al crearlo, con `logging.setLogRecordFactory`.
- Logging estructurado JSON con timestamp UTC, level, logger, message, event, request_id, method, path, route, status y duration_ms; clase de excepción y traza en errores.
- Redacción verificada sobre 14 variantes de clave (`password`, `contrasena_hash`, `access_token`, `set-cookie`, `client_secret`, `numero_tarjeta`, `cvv`, …), en estructuras anidadas y con corte ante estructuras cíclicas.
- El access log registra exactamente `method`, `path`, `route`, `status` y `duration_ms`: ni cabeceras ni cuerpo. Test que envía `Authorization` y `Cookie` confirma que no aparecen.
- `configure_logging` solo reemplaza su propio handler, para no desactivar los de otras herramientas (incluida la captura de logs de pytest, sin la cual los logs no serían verificables).
- Browser QA (Chrome DevTools MCP): `/docs` renderiza las dos operaciones y los dos esquemas; cero mensajes de consola.
- Frontend: sin cambios en esta fase.

### BOOT-05

- DECISION GATE "test container/local postgres method" cerrado como D19: base dedicada `safe_test` en el PostgreSQL local, porque el demonio de Docker no está corriendo en esta máquina y el servicio nativo sí. La misma variable de entorno permite apuntar a un contenedor en CI sin tocar código.
- Backend: `python check.py` ejecuta las 7 puertas (ruff, ruff format, mypy, compileall, pytest, alembic heads, alembic current), corre todas aunque una falle e informa PASS/FAIL por puerta. `--fast` omite las que necesitan PostgreSQL. Verificado: 7/7 en verde.
- Backend: `backend/README.md` documenta arranque, las tres bases (`safe_dev`, `safe_test`, `safe_db` de solo lectura), los comandos y qué prueba cada capa de tests.
- Frontend: Vitest 2.1.9 + jsdom 30 + Testing Library (react 16.3, jest-dom 7) configurados dentro de `vite.config.ts` para no duplicar el alias `@`. Scripts nuevos: `npm run test`, `npm run test:run`, `npm run lint`.
- Frontend: el setup limpia DOM, `localStorage` y `sessionStorage` después de cada test; una sesión filtrada entre tests produce fallos irreproducibles.
- Frontend: 16 tests nuevos sobre las dos piezas con lógica real de sesión. `AuthContext` (13): restauración, persistencia, borrado al salir, recálculo de iniciales, MFA y 8 formas inválidas de sesión guardada (JSON corrupto, objeto vacío, rol desconocido, campos vacíos, `mfaHabilitado` no booleano, formato anterior, valor no-objeto). `RequireAuth` (3): redirección sin sesión, acceso con sesión y rechazo con sesión guardada inválida.
- `npm run test:run`: 16/16 PASS en 2 archivos.
- `npm run lint`: exit 0, 0 errores, 77 warnings. Todos los warnings son deuda preexistente del frontend heredado, no de esta fase.
- Deuda registrada como D20: `react-hooks/static-components` (33), `react-hooks/set-state-in-effect` (27) y `react-hooks/exhaustive-deps` (12) quedan en `warn`. `eslint-plugin-react-hooks` v7 incorporó reglas del React Compiler que las pantallas mock incumplen; corregirlas es un refactor de UI con riesgo de comportamiento y esta fase tenía prohibido cambiar UX. Necesita fase propia.
- Único error real de lint corregido sin tocar código de UI: `@typescript-eslint/no-unused-vars` se configuró con `argsIgnorePattern: ^_`, la misma convención que ya aplica `noUnusedParameters` de TypeScript y que el código ya usaba (`_correoTipeado`).
- `npm run build`: PASS, 2.095 módulos. Los hashes de los assets son idénticos al baseline (`index-Bx_j1vmH.js`, `index-vGMFSTKc.css`), lo que demuestra que el bundle de la aplicación no cambió: la infraestructura de tests no entró al paquete de producción.
- Regresión backend completa después de los cambios: 69/69 PASS.
- Browser QA: NOT APPLICABLE; no se modificó ninguna pantalla ni comportamiento visible.

### BOOT-06

- DECISION GATE "exact dev/prod origins" cerrado como D21: dev son los de `vite dev`; producción no se inventa, `SAFE_CORS_ORIGINS` es obligatoria, https y sin `*`, y la app no arranca si falta.
- TDD: 27 tests nuevos antes de implementar; RED con `ModuleNotFoundError: No module named 'app.core.csrf'`.
- `python check.py`: 7/7 puertas en verde. `pytest`: 96/96 PASS.
- CORS con `allow_credentials=True` y allowlist explícita. Comodín `*` rechazado por configuración, no por convención: con credenciales dejaría a cualquier sitio leer respuestas autenticadas. `X-Request-ID` en `expose_headers` para que el frontend pueda mostrar el id al reportar un error.
- Cabeceras de seguridad en toda respuesta, incluidos los errores: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP y CORP `same-origin`. HSTS solo fuera de local. Sin banner de servidor.
- CSP `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` aplicada solo bajo `/api/v1`: aplicarla también a `/docs` dejaría Swagger UI en blanco porque carga scripts de un CDN. En producción `/docs` no existe.
- CSRF de doble envío: `GET /api/v1/security/csrf-token` emite cookie legible por JavaScript y devuelve el mismo token en el cuerpo. `require_csrf` compara con `secrets.compare_digest` y solo actúa si llega cookie de sesión y el método no es seguro. Códigos `CSRF_TOKEN_MISSING` y `CSRF_TOKEN_INVALID` sobre el sobre de error de BOOT-04.
- Invariantes de cookies verificados por test: `SameSite=None` exige `Secure`; las cookies son `Secure` fuera de local.
- Verificado por HTTP real: cabeceras presentes, CSP ausente en `/docs`, origen permitido recibe `access-control-allow-origin` y `allow-credentials`, origen ajeno no recibe ninguna concesión, y la cookie CSRF se emite sin `HttpOnly`.
- Browser QA (Chrome DevTools MCP) con el frontend real en `vite dev` y el backend en paralelo: la portada renderiza igual, y desde ese origen `fetch` con `credentials: 'include'` obtuvo 200 en `/health`, 200 en `/health/ready` (`database: ok`), 404 con el sobre estable y el token CSRF. Console: cero errores propios (el único 404 lo provoqué yo; los dos warnings son de React Router y son preexistentes).
- Hallazgo del browser QA, registrado como D22: con la página en `localhost:5173` y la API en `127.0.0.1:8000` el JavaScript **no** puede leer la cookie CSRF, porque `localhost` y `127.0.0.1` son sitios distintos para el navegador aunque el puerto no cuente para `SameSite`. Con la API en `localhost:8000` la cookie se emite, es legible y coincide con el token del cuerpo. Esto afecta directamente a UE-S1-04 (login con sesión por cookie) y quedó documentado en `backend/README.md`.

User QA approved on 2026-09-01 after the user confirmed all manual checks passed.

### BOOT-01

- Git baseline: clean `main`, one local commit ahead of `origin/main`; 12 recent commits inspected.
- Runtime: Node.js `v24.18.0`, npm `11.16.0`.
- Initial `npm run build`: PASS; TypeScript + Vite transformed 2,095 modules. Existing ~1.14 MB chunk warning retained.
- TDD inventory checker: seven RED→GREEN iterations covered real repository reporting, invalid-root rejection, pre/post-move Git path normalization, current/deleted hotspot labeling, Markdown inventory drift detection, complete route drift detection and browser persistence discovery.
- `node --test scripts/reconnaissance.test.mjs`: 3/3 PASS after implementation and review fixes.
- `node scripts/reconnaissance.mjs`: PASS; 248 tracked frontend files, 241 source/public files, 56 unique routes, 16/16 critical surfaces present, 2 browser persistence keys documented and 0 tracked backend files.
- Source availability: original dump/ERD/SRS binaries are absent; derived roadmap inventories remain available. This must be resolved before a migration baseline depends on direct dump verification.
- Frontend lint/test scripts beyond the Node inventory test: NOT AVAILABLE YET.
- Backend pytest/Ruff/mypy/compileall/Alembic checks: NOT AVAILABLE YET.
- DB disposable checks and security endpoint negatives: NOT APPLICABLE; no backend/schema/API exists.
- Browser/Console/Network QA: NOT APPLICABLE; no UI behavior or configuration changed.
- Final regression, inventory, whitespace and diff checks: PASS before the focused phase commit.

User QA approved on 2026-09-04: the user answered `Sigue con el roadmap` without reporting any failure, which the execution protocol treats as approval.

### BOOT-02

- Git baseline: clean `main`, 2 local commits ahead of `origin/main`; 12 recent commits inspected.
- Runtime decision (DECISION GATE "Python/runtime versions"): no repo constraint existed (`backend/` was empty), so the installed interpreter was adopted: Python 3.13.5 with `requires-python = ">=3.13"`. No conflict, no product decision needed.
- Frontend baseline before editing: `npm run build` PASS (2,095 modules, ~1.14 MB main chunk warning retained).
- Existing Node baseline before editing: `node --test scripts/reconnaissance.test.mjs` 3/3 PASS.
- Environment discovery: `pip` has network access; Docker daemon NOT running; Windows service `postgresql-x64-18` IS running (PostgreSQL 18.4) and already hosts a `safe_db` database with the full legacy SAFE schema (58 tables, 5 views, `btree_gist`). This resolves the BOOT-01 gap "original dump absent" for baseline purposes.
- TDD cycle: 11 tests written first; `pytest` RED with `ModuleNotFoundError: No module named 'app.core.config'` (expected reason), then GREEN after implementation.
- `python -m pytest`: 11/11 PASS (6 config unit tests, 5 health contract tests).
- `python -m ruff check .`: PASS (one B008 finding fixed by moving to `Annotated[..., Depends(...)]`).
- `python -m ruff format --check .`: PASS, 17 files already formatted.
- `python -m mypy app` (strict + pydantic plugin): PASS, 8 source files.
- `python -m compileall app tests`: PASS.
- Alembic checks: NOT AVAILABLE YET (BOOT-03 owns them).
- Real HTTP smoke over uvicorn on 127.0.0.1:8099: `GET /api/v1/health` → 200 `{"status":"ok","environment":"local","version":"0.1.0"}`; `GET /health` → 404 (prefix enforced); `GET /docs` → 200.
- Security-relevant negatives covered by tests: unknown `SAFE_ENVIRONMENT` rejected, `SAFE_DEBUG=true` forbidden in production, `/docs` and `/openapi.json` return 404 in production.
- Browser QA (Chrome DevTools MCP): `http://127.0.0.1:8099/docs` renders Swagger UI with the single `GET /api/v1/health` operation and the `HealthResponse` schema; zero console messages. No frontend surface changed.
- Frontend regression after changes: not re-run because no frontend file was touched in this phase (verified via `git status`).
- Final whitespace/diff/status checks: PASS before the focused phase commit.

### BOOT-03

- DECISION GATE "baseline migration strategy" cerrado como D17; ver `14_DECISIONS_GATES.md`. El esquema heredado se encontró en la base local `safe_db` y se versionó como `backend/alembic/baseline/safe_baseline_schema.sql` (4.443 líneas, 58 `CREATE TABLE`).
- Decisión derivada D18: driver `asyncpg` para la app y `psycopg` para Alembic, con `SAFE_DATABASE_URL` sin driver.
- Infraestructura creada en el PostgreSQL 18.4 local: rol `safe_app` (sin superusuario, sin CREATEDB) y bases `safe_dev` y `safe_test`, ambas con `OWNER safe_app`. La base heredada `safe_db` no se modificó en ningún momento: solo se leyó con `pg_dump --schema-only`.
- Credenciales generadas con `secrets.token_urlsafe(24)` y escritas únicamente en `backend/.env`, que está en `.gitignore`. No hay credenciales en el repositorio ni en `alembic.ini`.
- TDD: 17 tests nuevos escritos antes de la implementación; `pytest` RED con `ModuleNotFoundError: No module named 'app.db.session'`, luego GREEN.
- `python -m pytest`: 28/28 PASS (9 unitarios de configuración, 5 de contrato de health, 4 de readiness, 5 de migraciones, 4 de sesión/transacción, 1 de single head).
- `python -m ruff check .`, `ruff format --check .`, `mypy app alembic` (strict), `compileall app tests alembic`: PASS.
- `alembic heads`: `0001_safe_baseline (head)`, un solo head. `alembic upgrade head` sobre `safe_dev` limpio: PASS; `alembic current` confirma la revisión.
- DB desechable (`safe_test`): `DROP SCHEMA public CASCADE` + `upgrade head` reconstruye 58 tablas, 5 vistas, 23 enums, 3 extensiones, 112 FK, 78 CHECK, 1 constraint de exclusión (`ex_cita_sin_solapamiento`) y 55 triggers. `downgrade base` deja el esquema en 0 tablas/0 vistas y `upgrade head` vuelve al mismo baseline: PASS.
- Invariantes de seguridad verificados por test: `sesion_usuario_token_hash_key` único, `ex_cita_sin_solapamiento` presente y triggers append-only sobre `auditoria_cambio` y `log_sistema`.
- Guardia de `--autogenerate` verificada: se generó una revisión de prueba con el baseline aplicado y el `upgrade()` salió vacío (`pass`), es decir Alembic no propone borrar las 58 tablas heredadas todavía sin modelo ORM. La revisión de prueba se eliminó.
- Guardia de `downgrade` del baseline: bloqueado con `RuntimeError` si `SAFE_ENVIRONMENT=production`, porque destruye el esquema completo.
- Bug encontrado y corregido durante la fase: el readiness devolvía 503 correcto pero por la excepción equivocada. `asyncpg` deja escapar excepciones propias que SQLAlchemy no envuelve (`ConnectionDoesNotExistError`), así que capturar solo `SQLAlchemyError` habría producido un 500 con traza del driver. El handler ahora captura `Exception` a propósito y nunca propaga el detalle del driver.
- HTTP real con `uvicorn app.main:app`: `/api/v1/health` → 200, `/api/v1/health/ready` → 200 `{"status":"ready","database":"ok"}`. Repetido con `--reload`: 200. Antes del cambio de driver este mismo comando devolvía 503 `DATABASE_UNAVAILABLE`.
- Browser QA: NOT APPLICABLE en esta fase; no hay superficie visual nueva más allá de `/docs`, ya verificado en BOOT-02.
- Frontend: sin cambios en esta fase; no se re-ejecutó el build (verificado con `git status`).

### BOOT-04

- Sin DECISION GATE de producto. No apareció contradicción SRS/front/DB en el alcance de la fase.
- TDD: 21 tests nuevos antes de implementar; RED con `ModuleNotFoundError: No module named 'app.core.logging'`.
- `python -m pytest`: 69/69 PASS. `ruff check`, `ruff format --check`, `mypy app alembic` (strict), `compileall`: PASS. Cero warnings en la suite.
- Sobre de error implementado según `09_API_STANDARDS.md`: `{"error": {"code", "message", "field_errors", "request_id"}}`, con códigos estables por status y `AppError` + subclases 400/401/403/404/409/422/429/503.
- Verificado por HTTP real: 404 → `NOT_FOUND`, 405 → `METHOD_NOT_ALLOWED`, 422 → `VALIDATION_ERROR` con `field_errors` por campo, 500 → `INTERNAL_ERROR` sin filtrar mensaje ni clase de excepción, 503 → `DATABASE_UNAVAILABLE`.
- Correlación: `X-Request-ID` en toda respuesta y en el sobre de error. Un id entrante válido (UUID) se reutiliza; uno hostil se descarta y se genera otro. Verificado con `no-es-uuid`, `../../etc/passwd`, cadena de 500 caracteres, inyección de atributo y salto de línea (este último lo rechaza uvicorn en el parser HTTP).
- Bug de diseño corregido durante la fase (1): `ServerErrorMiddleware` de Starlette es siempre la capa más externa, así que un 500 emitido por `add_exception_handler(Exception, ...)` salía sin `X-Request-ID`. El 500 lo emite ahora `RequestContextMiddleware`, que sí puede añadir la cabecera, y solo si la respuesta no empezó a enviarse.
- Bug de diseño corregido durante la fase (2): `route` en el access log traía `/health` en vez de `/api/v1/health`. FastAPI monta los routers incluidos (`_IncludedRouter`), así que `scope["route"].path_format` llega sin prefijo y `root_path` viene vacío. La plantilla se reconstruye sustituyendo por segmento los valores de `path_params`, lo que además mantiene baja la cardinalidad (`/api/v1/empresas/{empresa_id}/periodos/{periodo}`).
- Bug de diseño corregido durante la fase (3): `alembic/env.py` llamaba `fileConfig(...)` con el valor por omisión `disable_existing_loggers=True`, que apagaba los loggers de la aplicación en cuanto Alembic corría en el mismo proceso. Se detectó porque los tests del access log fallaban solo cuando corrían después de los tests de migraciones. Tiene test de regresión.
- Bug de diseño corregido durante la fase (4): el `request_id` se leía del `ContextVar` al formatear, así que un registro formateado fuera del contexto del request lo perdía. Ahora se adjunta al `LogRecord` al crearlo, con `logging.setLogRecordFactory`.
- Logging estructurado JSON con timestamp UTC, level, logger, message, event, request_id, method, path, route, status y duration_ms; clase de excepción y traza en errores.
- Redacción verificada sobre 14 variantes de clave (`password`, `contrasena_hash`, `access_token`, `set-cookie`, `client_secret`, `numero_tarjeta`, `cvv`, …), en estructuras anidadas y con corte ante estructuras cíclicas.
- El access log registra exactamente `method`, `path`, `route`, `status` y `duration_ms`: ni cabeceras ni cuerpo. Test que envía `Authorization` y `Cookie` confirma que no aparecen.
- `configure_logging` solo reemplaza su propio handler, para no desactivar los de otras herramientas (incluida la captura de logs de pytest, sin la cual los logs no serían verificables).
- Browser QA (Chrome DevTools MCP): `/docs` renderiza las dos operaciones y los dos esquemas; cero mensajes de consola.
- Frontend: sin cambios en esta fase.

### BOOT-05

- DECISION GATE "test container/local postgres method" cerrado como D19: base dedicada `safe_test` en el PostgreSQL local, porque el demonio de Docker no está corriendo en esta máquina y el servicio nativo sí. La misma variable de entorno permite apuntar a un contenedor en CI sin tocar código.
- Backend: `python check.py` ejecuta las 7 puertas (ruff, ruff format, mypy, compileall, pytest, alembic heads, alembic current), corre todas aunque una falle e informa PASS/FAIL por puerta. `--fast` omite las que necesitan PostgreSQL. Verificado: 7/7 en verde.
- Backend: `backend/README.md` documenta arranque, las tres bases (`safe_dev`, `safe_test`, `safe_db` de solo lectura), los comandos y qué prueba cada capa de tests.
- Frontend: Vitest 2.1.9 + jsdom 30 + Testing Library (react 16.3, jest-dom 7) configurados dentro de `vite.config.ts` para no duplicar el alias `@`. Scripts nuevos: `npm run test`, `npm run test:run`, `npm run lint`.
- Frontend: el setup limpia DOM, `localStorage` y `sessionStorage` después de cada test; una sesión filtrada entre tests produce fallos irreproducibles.
- Frontend: 16 tests nuevos sobre las dos piezas con lógica real de sesión. `AuthContext` (13): restauración, persistencia, borrado al salir, recálculo de iniciales, MFA y 8 formas inválidas de sesión guardada (JSON corrupto, objeto vacío, rol desconocido, campos vacíos, `mfaHabilitado` no booleano, formato anterior, valor no-objeto). `RequireAuth` (3): redirección sin sesión, acceso con sesión y rechazo con sesión guardada inválida.
- `npm run test:run`: 16/16 PASS en 2 archivos.
- `npm run lint`: exit 0, 0 errores, 77 warnings. Todos los warnings son deuda preexistente del frontend heredado, no de esta fase.
- Deuda registrada como D20: `react-hooks/static-components` (33), `react-hooks/set-state-in-effect` (27) y `react-hooks/exhaustive-deps` (12) quedan en `warn`. `eslint-plugin-react-hooks` v7 incorporó reglas del React Compiler que las pantallas mock incumplen; corregirlas es un refactor de UI con riesgo de comportamiento y esta fase tenía prohibido cambiar UX. Necesita fase propia.
- Único error real de lint corregido sin tocar código de UI: `@typescript-eslint/no-unused-vars` se configuró con `argsIgnorePattern: ^_`, la misma convención que ya aplica `noUnusedParameters` de TypeScript y que el código ya usaba (`_correoTipeado`).
- `npm run build`: PASS, 2.095 módulos. Los hashes de los assets son idénticos al baseline (`index-Bx_j1vmH.js`, `index-vGMFSTKc.css`), lo que demuestra que el bundle de la aplicación no cambió: la infraestructura de tests no entró al paquete de producción.
- Regresión backend completa después de los cambios: 69/69 PASS.
- Browser QA: NOT APPLICABLE; no se modificó ninguna pantalla ni comportamiento visible.

### BOOT-06

- DECISION GATE "exact dev/prod origins" cerrado como D21: dev son los de `vite dev`; producción no se inventa, `SAFE_CORS_ORIGINS` es obligatoria, https y sin `*`, y la app no arranca si falta.
- TDD: 27 tests nuevos antes de implementar; RED con `ModuleNotFoundError: No module named 'app.core.csrf'`.
- `python check.py`: 7/7 puertas en verde. `pytest`: 96/96 PASS.
- CORS con `allow_credentials=True` y allowlist explícita. Comodín `*` rechazado por configuración, no por convención: con credenciales dejaría a cualquier sitio leer respuestas autenticadas. `X-Request-ID` en `expose_headers` para que el frontend pueda mostrar el id al reportar un error.
- Cabeceras de seguridad en toda respuesta, incluidos los errores: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP y CORP `same-origin`. HSTS solo fuera de local. Sin banner de servidor.
- CSP `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` aplicada solo bajo `/api/v1`: aplicarla también a `/docs` dejaría Swagger UI en blanco porque carga scripts de un CDN. En producción `/docs` no existe.
- CSRF de doble envío: `GET /api/v1/security/csrf-token` emite cookie legible por JavaScript y devuelve el mismo token en el cuerpo. `require_csrf` compara con `secrets.compare_digest` y solo actúa si llega cookie de sesión y el método no es seguro. Códigos `CSRF_TOKEN_MISSING` y `CSRF_TOKEN_INVALID` sobre el sobre de error de BOOT-04.
- Invariantes de cookies verificados por test: `SameSite=None` exige `Secure`; las cookies son `Secure` fuera de local.
- Verificado por HTTP real: cabeceras presentes, CSP ausente en `/docs`, origen permitido recibe `access-control-allow-origin` y `allow-credentials`, origen ajeno no recibe ninguna concesión, y la cookie CSRF se emite sin `HttpOnly`.
- Browser QA (Chrome DevTools MCP) con el frontend real en `vite dev` y el backend en paralelo: la portada renderiza igual, y desde ese origen `fetch` con `credentials: 'include'` obtuvo 200 en `/health`, 200 en `/health/ready` (`database: ok`), 404 con el sobre estable y el token CSRF. Console: cero errores propios (el único 404 lo provoqué yo; los dos warnings son de React Router y son preexistentes).
- Hallazgo del browser QA, registrado como D22: con la página en `localhost:5173` y la API en `127.0.0.1:8000` el JavaScript **no** puede leer la cookie CSRF, porque `localhost` y `127.0.0.1` son sitios distintos para el navegador aunque el puerto no cuente para `SameSite`. Con la API en `localhost:8000` la cookie se emite, es legible y coincide con el token del cuerpo. Esto afecta directamente a UE-S1-04 (login con sesión por cookie) y quedó documentado en `backend/README.md`.

## Decision log delta

- BOOT-00 closed no product decision gate.
- BOOT-01 closed no product decision gate; existing reconciliation gates remain deferred to their owning phases.

### BOOT-07

- Sin DECISION GATE de producto.
- TDD: 29 tests nuevos antes de implementar; RED con `ModuleNotFoundError: No module named 'app.core.events'`.
- `python check.py`: 7/7 puertas en verde. `pytest`: 125/125 PASS.
- `UnitOfWork` impone la regla que se rompe sola cuando cada endpoint la escribe a mano: sin commit explícito se deshace todo, y los eventos recolectados se publican solo después de que el commit tuvo éxito. Probado el commit, la excepción a mitad, el commit olvidado y el rollback explícito.
- Un handler de evento que falla no propaga: los datos ya están comprometidos y no hay nada que deshacer. Se registra con `event_handler_failed` y siguen los demás handlers. Probado que el commit sobrevive a un handler roto.
- Dependencia `get_unit_of_work` conectada y probada a través de endpoints reales: el que commitea persiste y publica; el que falla después de escribir devuelve 500 con el sobre estable de BOOT-04, no persiste nada y no publica nada.
- Auditoría sobre las tablas heredadas `auditoria_cambio` y `log_sistema`, usando la misma sesión que el cambio para compartir transacción. Probado que un rollback se lleva también su auditoría.
- Redacción movida a `app/core/redaction.py` y compartida por los logs y la auditoría, para que una sola lista de claves no se quede atrás en uno de los dos. Verificado que `contrasena_hash` y `token_hash` anidado entran a la tabla como `***`.
- Invariante de `accion`/valores replicado en código con error legible, y verificado además que el CHECK `ck_auditoria_valores` de la base sigue frenando un INSERT hecho a mano. Seis combinaciones inválidas cubiertas.
- Verificado que los triggers append-only heredados impiden reescribir una fila de auditoría desde el backend.
- La IP de `log_sistema` se valida con `ipaddress` antes de guardarse y se pasa con `CAST(... AS inet)`: una cabecera manipulada no puede meter texto arbitrario en el registro de seguridad. Cuatro entradas inválidas cubiertas.
- Corrección de una aserción propia: `inet::text` en PostgreSQL 18 devuelve la máscara (`190.15.140.20/32`), así que el test compara con `host(direccion_ip)`. El valor guardado siempre fue correcto.
- Regresión completa: backend 125/125 PASS; frontend `npm run test:run` 16/16, `npm run lint` exit 0, `npm run build` PASS.
- Higiene de datos verificada al final: `safe_test` queda con 0 filas en `auditoria_cambio` y `log_sistema`, y `safe_db` sigue con sus 63 objetos intactos (nunca se escribió en ella).
- Browser QA: NOT APPLICABLE; esta fase no añade superficie visible.


### UE-S1-02 ? evidencia de fase

- Baseline antes de cambios: backend 129 tests y frontend 16 tests del checkpoint UE-S1-01; `safe_dev` estaba en 0001 y sin roles ni documentos publicados.
- TDD RED: los tests de registro respond?an 404 antes de crear la ruta. Luego se agregaron creaci?n segura, duplicado case-insensitive, contrase?a d?bil, consentimiento incompleto y mass assignment; migraci?n/catalogo con fixture nuevo.
- `python check.py`: 7/7; `pytest`: 135/135. La suite de migraciones ejecuta downgrade/upgrade sobre `safe_test` desechable.
- `npm run test:run`: 21/21; `npm run lint`: PASS, 0 errores/77 warnings heredados; `npm run build`: PASS con aviso heredado de chunk >500 KB.
- En `safe_dev`: `alembic upgrade head`, `alembic current` confirman 0002; consulta de solo lectura confirma roles ADMIN/EMPRESA/COLABORADOR y documentos legales publicados TERMINOS/PRIVACIDAD 1.0.
- La inspecci?n de browser integrada no estaba disponible; Playwright queda en el checklist de validaci?n del flujo, sin reportar como ejecutado.
- Sin cambios de UX visual solicitados; el formulario existente ahora consume API. QA manual final pendiente: completar registro, confirmar aceptaci?n de ambas versiones y que el estado muestre que la verificaci?n de correo est? pendiente.
- Integraci?n: `GET /api/v1/legal/documents/current`; `POST /api/v1/auth/register`; cliente tipado bajo `frontend/src/api/public.ts`; proxy Vite `/api/v1`.
- `git diff --check`: PASS. Commit de la fase se registra en el encabezado del pr?ximo checkpoint.
