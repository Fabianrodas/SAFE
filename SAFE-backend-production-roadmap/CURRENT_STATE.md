# CURRENT STATE

## PROD-14 / CI-4 completada: imágenes en GitHub Actions (2026-11-11)

- `.github/workflows/images.yml` corre en push a `main` y de forma manual. Pasos:
  1. Build de `safe-api` y `safe-web` como `sha-<commit>`.
  2. **Smoke del stack** (`scripts/smoke-stack.sh`): Compose de producción + `bundled-db` + Mailpit con STARTTLS sobre una CA desechable. Comprueba:
     - readiness a través de Caddy (HTTPS con la CA interna de Caddy);
     - 308 a HTTPS;
     - `/metrics` 404;
     - un registro de Empresa entrega su correo de verificación por SMTP real;
     - el worker sigue en pie sin reinicios.
  3. **Trivy 0.76.1:** falla con HIGH/CRITICAL que ya tengan arreglo. Excepciones en `deploy/trivyignore`, con vencimiento.
  4. **Publicación en GHCR** como `sha-<commit>` y `main`.
- **Bugs reales detectados por el smoke** (corregidos en `bb97730`):
  - **IP fija de Caddy ocupada:** Caddy arranca último y Docker podía dar su `172.30.0.5` a otro contenedor ("Address already in use"). Ahora las IPs automáticas salen de `.128/25`.
  - **Worker "unhealthy" para siempre:** heredaba el healthcheck HTTP de la API. Se desactiva; si el proceso muere, `restart` lo levanta.
    - Mejora futura: un latido real del worker para detectar cuelgues.
  - **`safe-api`:** las librerías vendorizadas de pip tenían 5 CVEs altas (urllib3, msgpack, setuptools). Se elimina pip de la imagen final.
  - **`safe-web`:** Caddy pasa de tag flotante a `2.11.9-alpine`. Queda una excepción: CVE-2026-78661, sin release de Caddy que la arregle; vence el 2026-11-25.
- **Verificación local** (Docker):
  - smoke completo OK (5/5);
  - Trivy con 0 hallazgos en ambas imágenes, con la excepción documentada;
  - el smoke limpia contenedores y volúmenes al terminar.
- **Primera corrida real (Imágenes #1, `2be8432`): falló al levantar el stack.**
  - Todo quedó *healthy*, pero la versión de Docker Compose del runner hace fallar `up --wait` si un servicio no tiene healthcheck (el worker lo tiene desactivado). En local (Compose v5.7.0) no falla.
  - Corregido en `38eb3d6`: `--wait` espera al resto del stack y el worker se levanta aparte; el paso 5 sigue verificando que corra sin reinicios.
  - **Para CD-5:** el despliegue no puede usar `up --wait` incluyendo al worker, salvo que el worker tenga un healthcheck real (latido).
- **Imágenes #2 (`38eb3d6`) verde en 3m27s:** smoke, Trivy y publicación en GHCR. CI #41, Seguridad #39 y E2E #5 también verdes en el mismo commit.
- **Siguiente:** CD-5/CD-6, bloqueadas hasta tener VM, dominio y PITR. Revisar la excepción de Trivy de Caddy antes del 2026-11-25.

## PROD-14 / CI-3 completada: E2E en GitHub Actions (2026-11-10)

- `.github/workflows/e2e.yml` corre en push a `main` y de forma manual (no en PR):
  - PostgreSQL 17.6 de servicio con la base efímera `safe_dev`. No hizo falta una "base E2E configurable": el runner conserva su guarda (solo `safe_dev` y entorno `local`).
  - Python 3.13, Node 24, migración y `run_collaborator_browser --all --production`: build de producción, suite completa y auditoría de integridad.
  - Si falla, sube como artefacto (14 días) `test-results/` y los logs de API y preview. Solo datos desechables.
- `frontend/playwright.config.ts`: sin Chrome del sistema usa el Chromium de Playwright. `SAFE_PLAYWRIGHT_CHROME` sigue mandando. En GitHub, ubuntu-24.04 trae Google Chrome.
- **Simulación en contenedor Linux** (imagen Playwright 1.65, sin Chrome del sistema, PostgreSQL 17.6):
  - **65/65** en 9 min.
  - Auditoría: 18 invariantes, 0 errores, 0 avisos.
  - Fixtures limpiados.
- **Primera corrida real (E2E #1, `c562318`): 64/65.**
  - Falló `marketplace-search.spec.ts:507`: el fondo del diálogo interceptaba el clic en "Simular pago rechazado".
  - **Bug real de UI en `ReservaModal`:** en el paso de pago, los tres botones del pie (sin salto de línea) miden unos 870 px en un diálogo de 560 y desbordaban por la izquierda.
    - "Cerrar por ahora" quedaba invisible incluso en Mac.
    - Con las fuentes más anchas de Linux, el centro de "Simular pago rechazado" caía fuera del diálogo.
  - **Corrección:** el pie usa `sm:flex-wrap`.
  - El test ahora verifica que los tres botones caben dentro del diálogo. Falla sin el arreglo y pasa con él.
- **CI-3 completada:** sobre `1b84d00`, *E2E* #2 (12 min 4 s), *CI* #38 y *Seguridad* #36 quedaron **verdes** (confirmado por el usuario en la pestaña Actions).
- **Siguiente:** CI-4 (imágenes: build, smoke con Compose, Trivy y GHCR).

## PROD-14 / CI-2: primera tanda de Dependabot y corrección de imágenes base (2026-11-10)

- **Fusionados** (CI y Seguridad verdes): #1 imágenes base, #2 Actions v7, #3 `npm-menores` (17 actualizaciones), #9 sqlalchemy `<2.2`, #10 pytest-asyncio, #11 cyclonedx-bom 8.
- **Problema en #1:** subió `python` 3.13.9 → **3.15.0** y `node` 24.13 → **26.13** en los Dockerfiles. Sus checks pasaron porque CI no construye imágenes (eso es CI-4): producción habría corrido versiones que CI no prueba.
- **Corrección:**
  - Se vuelve a `python:3.13.9` y `node:24.13.0`. Se mantiene `caddy:2.11`.
  - Verificado: ambas imágenes construyen localmente; la API corre en Python 3.13.9 con fastapi 0.162 y sqlalchemy 2.1.8.
- **`dependabot.yml`:**
  - npm ignora versiones mayores.
  - En Docker: Python solo parches de 3.13; Node no sale de la línea 24.
  - Las migraciones mayores (React 19, vite 8, Python/Node nuevos) se harán a mano, cambiando CI y Dockerfiles juntos.
- **PRs cerrados** con `@dependabot ignore this major version`: #5 jsdom 31, #6 plugin-react 6 (exige vite 8) y #7 React 19 (sin `react-dom`).
- **vitest 4 → 5, migración manual:**
  - La nueva regla de mayores cerró el #4.
  - Hace falta porque jsdom 30.1.3 (#14) rompe 2 tests de `PostulacionPage` con vitest 4: `URL.createObjectURL` → `makeCompatBlob`.
  - Con vitest 5.1.0: lint, build, 435/435 tests y `api:check` pasan, y `npm audit` está limpio.
- **Fusionados después:** #12 `python-menores` (fastapi 0.162.2, pydantic 2.14.3, boto3/botocore), #13 imágenes base (`python:3.13.18`, `node:24.22.2`) y #14 jsdom 30.1.3. No quedan PRs abiertos.
- **CI-2 completada:** sobre `4128e74`, *CI* #35 y *Seguridad* #33 quedaron **verdes** (confirmado por el usuario en la pestaña Actions).
  - Las corridas grises de `18fb380` y `50a98c4` son cancelaciones por `cancel-in-progress`, no fallos.
- **Siguiente:** CI-3 (E2E en navegador).

## PROD-14 / CI-2 implementada: seguridad en GitHub Actions (2026-11-09) — confirmada el 2026-11-10 (ver arriba)

- `.github/workflows/security.yml` corre en cada push y PR a `main`, los lunes 06:17 UTC y de forma manual:
  - **Dependencias:** `npm audit --audit-level=high`, `uv lock --check` y `pip-audit`.
  - **Secretos en el diff:** `scripts/staged_secret_scan.py` ganó el modo `--range BASE..HEAD` (lee cada archivo en el commit final). Solo en push y PR.
  - **SBOM CycloneDX** de frontend y backend como artefacto (90 días).
- `.github/dependabot.yml`: npm, `uv`, GitHub Actions y Docker, semanal y agrupado.
- **Hallazgo al preparar CI-2:** `pip-audit` local marcaba `uv 0.9.7` (CVE-2026-114110 y GHSA-4gg8-gxpx-9rph). `uv` no está en `uv.lock`; venía del venv local. Se fijó **uv 0.13.7** en CI y en `backend/Dockerfile`; `uv.lock` no cambia.
- El escáner detectó la contraseña desechable de CI en `ci.yml`; las URLs ahora usan `$PGPASSWORD`.
- **Simulación en contenedor Linux:** npm 0 vulnerabilidades, lock OK, `pip-audit` sin hallazgos, ambos SBOM generados.
- **Pendiente:** confirmar en la pestaña Actions que *Seguridad* queda verde. Luego el dueño puede exigir también sus checks en `main`.

## PROD-14 / CI-1 completada: calidad en GitHub Actions (2026-11-09)

- `.github/workflows/ci.yml` corre en cada push y PR a `main` y de forma manual:
  - **Backend:** Python 3.13 (como producción), `uv sync --locked`, PostgreSQL 17.6 de servicio, migración y `check.py` (7 puertas, 676 tests).
  - **Frontend:** Node 24, `npm ci`, lint, build, vitest (435) y `api:check`.
- **Primera corrida real:** CI #1 sobre `c2dad8d` **verde** en 4 min 35 s (confirmada por el usuario en la pestaña Actions).
- **Simulación previa en contenedores Linux.** Detectó dos problemas:
  - El `openapi.json` commiteado venía de un entorno local desfasado del lockfile (pydantic 2.13.5 / fastapi 0.142 en vez de 2.14.2 / 0.162). Corregido en `f7f5182`; el entorno local se sincroniza ahora con `uv sync --locked`.
  - Las URLs de base deben ir en `backend/.env`, no como variables del job, porque hay tests de "sin base configurada".
- **Pendiente del dueño del repositorio:** proteger `main` exigiendo los checks *Backend (check.py)* y *Frontend (lint, build, tests, OpenAPI)*.
- **Siguiente:** CI-2 (seguridad) — ver arriba.

## Pendientes funcionales cerrados por agente (2026-11-09); QA de usuario al final

Revisión del código pedida por el usuario para dejar la app funcional sin datos falsos (sin despliegue a corto plazo):

1. **Suscripción en Configuración** (`521a6d2`): plan y "Siguiente renovación" salían de datos semilla fijos; ahora vienen de `GET /me/subscription` (carga, error con reintento, sin suscripción, Tour).
2. **Simulador conectado al backend (D65)** (`2612805`, `97df5be`, `f577a85`):
   - Escenarios *Contratación de personal* y *Aumento de ventas* como configuración inicial editable por el Admin (migración `0035`). Sus fórmulas cerradas coinciden con el cálculo mes a mes anterior (±0,01, verificado contra una reimplementación iterativa).
   - Nuevo `GET /companies/{id}/simulations` (historial paginado).
   - La pantalla ejecuta en el servidor y guarda historial y detalle, que sobreviven a recargar. Se retiraron el cálculo local, el riesgo, las recomendaciones y las simulaciones semilla.
   - El uso del plan cuenta datos reales.
   - El runner E2E limpia las simulaciones inmutables.
3. **Indicadores principales persistidos** (`3e32b3e`): migración `0036` y `GET/PUT /companies/{id}/main-indicators` (exactamente cuatro códigos activos, dueño y CSRF, auditado). Antes se perdían al recargar.
4. **Correo real y resúmenes (D07):**
   - `SmtpEmailAdapter` y factoría (`build_email_adapter`); despliegues exigen SMTP.
   - El worker usa el transporte configurado (ya no solo local) y entra en el Compose.
   - Resúmenes diario, semanal (lunes) y mensual (día 1) para colaboradores (por categoría) y empresas (`frecuencia_resumen`): job idempotente por destinatario y periodo, re-chequeo de preferencia al enviar y nada si el periodo está vacío.
   - Envío SMTP real verificado contra Mailpit en Docker.

**Pruebas:** backend **676/676**, `check.py` 7/7. Frontend **435/435**, lint 0 errores/56 avisos. E2E completo **64/64** tras el simulador, más `main-indicators`, barrido multi-perfil y flujos de correo. Auditoría de integridad sin errores en cada corrida; `safe_dev` sin residuos.

**Pendiente:**
- Contratar el proveedor SMTP y configurar su DNS.
- QA manual acumulada (al final, por instrucción del usuario).
- Fotos de terceros en páginas públicas.
- Plataforma con PITR.
- Dominio.

## PROD-19 completada por agente: auditoría de integridad de datos (85/86; 2026-11-08)

- **Auditor de solo lectura** (`app/modules/admin/integrity.py` + `python -m scripts.integrity_audit`): 18 invariantes que cruzan tablas y que ninguna constraint garantiza. Cubren versionado financiero (tolerancia D37, secuencia 1..n, vigente/reemplazada, indicadores), ciclo de solicitudes y citas, reseñas, simulaciones, outbox, eliminaciones atendidas (D11), sesiones de cuentas inactivas y empresas con dueño inactivo. Corre en transacción `READ ONLY`, informa solo ids y nunca repara: las correcciones requieren un script propio y revisado. Pagos/suscripciones fuera por D06. Runbook: `PROD-19_INTEGRITY_RUNBOOK.md`.
- **Evidencia sobre datos reales:**
  - Runner de carga PROD-08: **24.100 registros financieros y 2.300 resultados de indicadores, 0 errores**. Una advertencia esperada: los 24.000 históricos insertados por SQL directo no tienen indicadores, mientras que los 100 confirmados por el flujo real sí (100 × 23). SLO de carga sigue cumpliéndose.
  - Runner E2E completo (63/63): la auditoría corre tras los specs y antes de la limpieza; ahora la ejecución falla si hay errores. 4 solicitudes, 2 citas y 29 sesiones, 0 errores.
  - `safe_dev` está vacía tras la limpieza de los E2E, así que su "0 violaciones" no se toma como evidencia.
- **Corregido en los tests:**
  - El fixture E2E creaba una solicitud liberada sin `fecha_respuesta`, algo que el flujo real nunca produce.
  - `collaborator-responses` dependía de forma oculta de `collaborator-availability` (que corre antes por orden alfabético) para tener disponibilidad. Ahora la prepara por la API y pasa aislado.
- **Pruebas:** TDD sobre invariantes sembradas (outbox, eliminación, sesiones, ciclo de solicitudes; 3 tests). Prueba de mutación: desactivar una invariante hace fallar el test. Backend **664/664**, `check.py` 7/7. E2E 63/63.
- **Nota de entorno:** ejecutar las suites largas con `caffeinate -i`; un reposo del Mac pausó una corrida.
- **QA manual al final:** ejecutar `python -m scripts.integrity_audit` contra una copia de datos reales (por ejemplo el dump) antes de producción y revisar cada hallazgo antes de corregir.

## PROD-18 completada por agente: verificación adversarial (84/86; 2026-11-08)

- **Invariantes sobre las 154 rutas** (`tests/security/test_route_inventory.py`): lista cerrada de 14 rutas públicas; CSRF en toda mutación autenticada (exentos solo registro, verificación de correo y webhook firmado); `extra="forbid"` en los 58 modelos de entrada (sin mass assignment); paginación ≤100; ningún secreto en esquemas de respuesta.
- **Barrido adversarial** (`tests/security/test_adversarial_route_sweep.py`): 5.476 peticiones hostiles como anónimo, Empresa, Colaborador y Admin con step-up (IDs inexistentes/malformados/traversal, cuerpos vacíos u hostiles, búsquedas con SQL/XSS/NUL/5000 caracteres) → **0 respuestas 5xx**. Las sesiones siguieron vivas todo el barrido (0 respuestas 401 para los perfiles autenticados).
- **Corregido, XSS por URL:** `sitio_web` aceptaba `javascript:`; ahora solo admite http(s) sin credenciales y completa `https://` en dominios simples (16 casos). El frontend ya filtraba la mayoría de los enlaces; se añadió la guarda a los archivos propios del colaborador.
- **Corregido, fuerza bruta en el login:** los fallos solo se registraban para alertas y nunca frenaban. Ahora hay límite por cuenta (10 fallos / 15 min, por hash del correo normalizado, exista o no la cuenta: sin enumeración) y por IP (50 / 15 min, contra password spraying). Responde 429 `LOGIN_RATE_LIMITED` con `Retry-After` aunque la contraseña sea correcta; un login exitoso reinicia el contador de la cuenta. Configurable (`SAFE_LOGIN_MAX_FAILURES_PER_ACCOUNT/_PER_IP`, `SAFE_LOGIN_FAILURE_WINDOW_SECONDS`). Vive en memoria del proceso (D64). Tests nuevos: 6.
- **Corregido, pantalla en blanco:** `AppErrorBoundary` envuelve todas las rutas. Ante un error de render muestra "Algo salió mal" con recargar o ir al inicio, sin exponer el mensaje de la excepción, y se recupera al navegar (3 tests).
- **Revisado sin cambios:**
  - Open redirect: el destino post-login sale del *state* del router y solo se acepta si empieza por `/app/`.
  - Enlaces de correo: usan `SAFE_FRONTEND_BASE_URL`, no la cabecera `Host`.
  - SSRF: el backend solo conecta con S3, ClamAV y OTLP, fijados por configuración; las URLs de tutoriales se validan y nunca se descargan.
  - Inyección SQL: todas las consultas usan parámetros (ruff S608) y el barrido con metacaracteres no produjo errores.
  - CORS, CSRF, cabeceras y throttling global siguen cubiertos por sus suites.
- **Pruebas:** backend **661/661**, `check.py` 7/7. Frontend **414/414**, build OK, lint 0 errores/57 avisos preexistentes. E2E **63/63**.
- **Pendiente fuera de alcance:** los contadores en memoria (throttling global y de login) exigen un almacén compartido si se escala a varios procesos (D64). Fotos de terceros en las páginas públicas (hallazgo de PROD-17). QA manual al final.
- **QA manual sugerida:**
  - Fallar el login 10 veces con una cuenta y ver "Demasiados intentos"; comprobar que otra cuenta sí entra.
  - Intentar guardar `javascript:alert(1)` como sitio web de la empresa y ver el rechazo.
  - Guardar `acme.ec` y ver que queda `https://acme.ec`.

## PROD-17 completada por agente: E2E multi-perfil completo en navegador (83/86; 2026-11-08)

- **Suite completa en macOS:**
  - `python -m tests.e2e.run_collaborator_browser --all --production` → **63/63 PASS en 9,2 min** contra el backend real, con fixtures desechables en `safe_dev` y limpieza verificada (0 cuentas QA restantes). La línea base inicial fue 52/58: 6 fallos.
  - El runner admite `--spec e2e/<archivo>.spec.ts` (repetible y validado).
  - `playwright.config.ts` detecta Chrome y el Python del venv por plataforma (antes solo Windows). Chrome corre con `--host-resolver-rules` para que ningún tercero lento cuelgue un test.
  - Ejecutar con `caffeinate -i` en Mac: un reposo del sistema pausó una corrida a mitad de un login.
- **Barrido nuevo `e2e/multi-profile-routes.spec.ts`:** rutas públicas; todas las del portal Empresa (24), Colaborador (10) y Admin con MFA (14, incluidas todas las pestañas de usuarios); vista móvil 390 px sin desborde horizontal. Cada ruta: sin redirección inesperada, con encabezado visible, sin errores de página/consola ni respuestas 5xx. Aislamiento: cada perfil es redirigido desde las pantallas de los otros y la API responde 403.
- **Bugs reales encontrados y corregidos (TDD, RED observado en cada uno):**
  1. `GET /api/v1/marketplace/requests` respondía **500** en cuanto la empresa tenía una solicitud sin `hold_expira_at`, `fecha_preferida`, `hora_preferida` o `monto_cotizado`, que la DB permite NULL (flujo del colaborador o datos heredados). Esquema y proyección los admiten; la UI muestra "Por coordinar" y "Monto no disponible".
  2. **Logout:** "Cerrar sesión" terminaba en `/login` en vez de la portada, porque `RequireAuth` ganaba a la navegación. Además, al redirigir antes de que respondiera `POST /auth/logout`, la navegación podía cancelarlo y **dejar viva la sesión del servidor**. Ahora `logout({ redirectTo })` invalida primero en el servidor y `RequireAuth` usa ese destino. Los flujos de contraseña/MFA/correo conservan su `/login?...`.
  3. **Indicadores:** `CompararIndicadoresScreen` y `TodosIndicadoresScreen` consultaban la API con la empresa de demostración `emp-1` y registros semilla mientras se restauraba la empresa real (422). Ahora esperan `companyContextLoading` como `IndicadoresScreen`.
  4. **Accesibilidad:** cinco estados vacíos o de error sin encabezado (comparar periodos/indicadores, todos los indicadores, detalle de registro y de simulación) ahora tienen `h1`.
- **Tests E2E corregidos (no eran bugs de la app):**
  - El runner compartía el admin de gestión con `admin-settings`, que le cambia la contraseña: ahora tiene un admin propio.
  - `company-dashboard` y `admin-dashboard-metrics` dependían de la doble llamada de StrictMode o de una carrera post-login.
  - `marketplace-search` leía la lista mientras cargaba la ruta diferida.
  - `email-verification` tenía la ruta de Python de Windows.
  - `admin-user-management` tenía un presupuesto de tiempo insuficiente para tres pasos TOTP.
- **Hallazgos registrados, no corregidos:**
  - Las páginas públicas cargan fotos de relleno de `i.pravatar.cc` e `images.unsplash.com`: la IP del visitante llega a terceros y la página depende de su disponibilidad. Decisión de contenido para el equipo antes de producción. Terceros vistos: Google Fonts, pravatar, Unsplash, Google Maps.
  - La app no tiene un error boundary de React: un error de render deja la página en blanco. Propuesto para PROD-18/20.
  - Las páginas públicas no usan el landmark `<main>`.
- **Pruebas:** backend **630/630**, `check.py` 7/7. Frontend **411/411** unitarios (nuevos: logout 3, estados vacíos 4, contexto pendiente 2, solicitudes con nulos 2), lint 0 errores/57 avisos preexistentes, OpenAPI al día. E2E 63/63.
- **QA manual al final** (instrucción del usuario):
  - Cerrar sesión desde el menú y comprobar que se llega a la portada y que `/app/dashboard` exige login otra vez.
  - Abrir Indicadores → Comparar/Todos sin dos periodos y ver el título.
  - Revisar el listado de solicitudes Marketplace con una solicitud aceptada por el colaborador.

## PROD-16 completada por agente: ensayos de recuperación y caídas externas (82/86; 2026-11-08)

- **Caída de PostgreSQL:** `unexpected_error_response` clasifica la conectividad de la DB (timeout del pool, conexión invalidada, fallo de red originado en el driver) como `503 DATABASE_UNAVAILABLE` con `Retry-After: 5`. Antes respondía 500 `INTERNAL_ERROR`. El log es un warning `database_unavailable` sin traza. Un `ConnectionRefusedError` de otro servicio sigue siendo 500. TDD: RED por clasificador ausente; tests nuevos 2/2.
- **Ensayos en Docker (D64):**
  - Postgres detenido: 503 + `Retry-After`, readiness 503, liveness 200; recuperación en 0,6 s sin reiniciar la API y 0 excepciones no controladas.
  - Rollback ingenuo a la imagen anterior: **deja el sitio caído**, porque su `migrate` no conoce `0034`.
  - Procedimiento A (`up -d --no-deps api caddy`, migración aditiva): 5,9 s sin pérdida de datos. Roll-forward: 7,5 s.
  - Procedimiento B (downgrade con la imagen actual y después la anterior): 8,3 s, con pérdida de la tabla nueva; backup previo obligatorio.
  - Compose ahora versiona imágenes con `SAFE_RELEASE`.
- **Correo/jobs:** ensayo automatizado sobre la outbox real (`test_outbox_outage_drill.py`, 2/2): backoff creciente durante la caída, entrega exactamente una vez al recuperarse, `DEAD` tras 10 intentos y sin más reclamos. Caracteriza un comportamiento existente, así que pasó sin RED. El lease vencido ya estaba cubierto.
- **Restore:** runner PROD-12 sobre `safe_test`: 65 tablas verificadas en 1,4 s. Con datos sintéticos no demuestra RTO productivo (D12).
- **Pruebas:** backend **627/627**, `check.py` 7/7. Frontend sin cambios (400/400 en PROD-15). Runbook: `PROD-16_RECOVERY_RUNBOOK.md`; PROD-15 runbook enlazado.
- **Pendiente:** RPO/RTO reales con WAL/PITR (PROD-12), correo productivo (D07), alertas (D63) y ensayo de pérdida total de la VM cuando exista infraestructura. D06 excluye pagos. QA manual al final por instrucción del usuario.
- **QA manual sugerida:** con el stack del runbook, detener `postgres`, abrir el portal y ver un error recuperable (no una pantalla rota); arrancarlo y reintentar. Probar el rollback A con dos versiones.

## PROD-15 entregada localmente por agente: contenedores, Caddy/HTTPS, proxy de confianza y throttling; dominio y provisión pendientes (81/86; 2026-11-08)

- **D64 (usuario, opción recomendada):** una VM con Docker Compose. Caddy es el único proxy y termina HTTPS. La API es un solo proceso uvicorn y solo confía en la IP fija de Caddy. El throttling por IP vive en memoria (válido con un proceso). Dominio aún sin definir: `SAFE_DOMAIN`/`SAFE_CORS_ORIGINS` son obligatorias sin valor por defecto.
- **Backend:**
  - `TrustedProxyMiddleware` reescribe la IP cliente solo si el par es un proxy de confianza, tomando la primera IP no confiable desde la derecha de `X-Forwarded-For`; ante entradas inválidas usa el par. Así auditoría, sesiones y login obtienen la IP real.
  - `GlobalRateLimitMiddleware` usa ventana fija por IP con LRU acotada. Responde 429 `RATE_LIMITED` con `Retry-After`, request id y headers de seguridad; `health` y OPTIONS quedan exentos.
  - Settings `SAFE_TRUSTED_PROXIES` (rechaza `/0`) y `SAFE_GLOBAL_RATE_LIMIT_PER_MINUTE` (por defecto 0 en local/test y 600 en staging/production, donde 0 se rechaza).
  - Los opcionales vacíos (`VAR=`) ahora cuentan como sin valor.
- **Despliegue:**
  - `backend/Dockerfile`: dependencias desde `uv.lock`, sin root, healthcheck de readiness, `--no-proxy-headers`, apagado ordenado.
  - `frontend/Dockerfile`: build del SPA y servido por Caddy.
  - `deploy/Caddyfile`: HTTPS, CSP/HSTS/headers, caché de assets, SPA fallback, `/metrics` 404 y límites de body/timeout.
  - `deploy/compose.yaml`: red con subred fija, `migrate` antes de `api`, ClamAV, perfil `bundled-db`, solo lectura, `cap_drop` y `no-new-privileges`.
  - `deploy/.env.example` y `PROD-15_DEPLOY_RUNBOOK.md`.
- **Pruebas:**
  - TDD RED observado para el módulo nuevo y para el endpoint vacío.
  - Nuevas 8: spoofing sin proxy y desde un par no confiable, IP más a la derecha, IPv6, cabecera inválida, 429 no evadible, buckets separados tras el proxy, ventana/LRU y validación de settings.
  - Backend **623/623**, `check.py` 7/7. Frontend **400/400**, build PASS, lint 0 errores/57 avisos preexistentes.
- **Smoke test en Docker:** las imágenes construyen y `migrate` aplica la cadena completa. Se verificó HTTPS local, `http→https` 308, CSP/HSTS, readiness con DB, `/metrics` 404 y 429 con `X-Forwarded-For` falsificado. En Chrome no hubo violaciones de CSP ni errores, y el login funciona con cookies `Secure` + CSRF. SIGTERM da salida 0. El smoke detectó y se corrigieron dos fallos (endpoint S3 vacío, orden de `/metrics` en Caddy). Stack desechable eliminado.
- **Pendiente:** dominio y correo ACME (D21), provisión de VM/S3/ClamAV con firmas, WAL/PITR (PROD-12), correo productivo (D07), y escaneo/publicación de imágenes (requiere CI, diferido por D62). QA manual al final por instrucción del usuario; no se marca como realizada.
- **QA manual sugerida:** con Docker, seguir el smoke del runbook con `SAFE_DOMAIN=localhost`: abrir `https://localhost`, iniciar sesión, navegar y recargar un deep link, y comprobar que con un límite bajo aparece el mensaje "Demasiadas solicitudes".

## PROD-13 completada por agente: exportación de cuenta + solicitudes de eliminación; QA de usuario pendiente (79/86; 2026-11-08)

- **Exportación propia de cuenta:** `GET /api/v1/account/export` (EMPRESA y COLABORADOR; ADMIN `403 ACCOUNT_EXPORT_ROLE_FORBIDDEN`) descarga `safe-cuenta-AAAA-MM-DD.json` (`safe-account-export/v1`) con cuenta, preferencias, aceptaciones legales, empresas propias con representante legal, perfil profesional con servicios, especialidades y preferencias de notificación, solicitudes de eliminación y sesiones recientes (≤500 filas por sección, límite de 4 MiB compartido, `no-store`, `nosniff`, `log_sistema` `DATA_EXPORT`/`ACCOUNT_EXPORT`). Excluye hashes de contraseña y de token, secreto MFA, estado step-up y rutas internas de CV/credencial/foto (solo indica si existen). Las finanzas, diagnósticos y simulaciones siguen en la exportación por empresa.
- **Frontend:** `AccountDataExport` ("Exportar mis datos") en Configuración Empresa (deshabilitado en Tour) y Colaborador (antes deshabilitado). Se extrajo `descargarArchivo` y `downloadJsonExport` para compartir la descarga con la exportación por empresa sin cambiar su contrato.
- **Pruebas:** RED observado (404). Integración nueva 3/3 (contenido propio Empresa sin secretos ni datos de otra cuenta, cabeceras y log; Colaborador con servicios/especialidades sin ruta privada del CV; 401 anónimo y 403 Admin). Backend **615/615**, `check.py` 7/7. Frontend **400/400**, OpenAPI al día, build PASS, lint 0 errores/57 avisos preexistentes. Browser QA Playwright (Chrome local, actores QA desechables limpiados): 413 inyectado visible y recuperable, descarga real `safe-cuenta-2026-11-08.json` con la cuenta y 1 empresa y sin secretos.
- **Estado de la fase:** con D11 cerrado, el alcance de PROD-13 (exportación, solicitud de eliminación revisable, auditoría) está entregado. Siguen fuera: plazos de retención y cualquier borrado irreversible, que requieren revisión legal. Por instrucción del usuario (2026-11-08) la QA manual se hará al final de todo; no se marca como realizada.
- **QA manual adicional:** descargar "Exportar mis datos" como Empresa y como Colaborador y revisar que el JSON contiene tus datos y ninguno de otra cuenta; comprobar que en Tour el botón está deshabilitado.

## PROD-13 — solicitudes de eliminación revisables; QA de usuario pendiente (79/86; 2026-11-08)

- **D11 cerrado para MVP** por decisión del usuario (opción recomendada): eliminar cuenta crea una solicitud persistida, auditada y revisable. No hay purga automática, borrado irreversible ni eliminación de historial financiero. No es una declaración de cumplimiento legal.
- **Migración `0034_account_deletion_requests`:** tabla `solicitud_eliminacion_cuenta` (estados `PENDIENTE`/`CANCELADA`/`ATENDIDA`/`RECHAZADA`, motivo ≤500, resolución con actor/fecha/nota). Un CHECK garantiza campos coherentes por estado; un índice único parcial permite una sola pendiente por cuenta; FKs `RESTRICT`. `safe_dev` en head `0034`; la suite reconstruye desde base y verifica conteos de objetos.
- **API titular** (`/api/v1/account/deletion-request`): `GET` última solicitud, `POST` crea (`201`) o devuelve la pendiente existente (`200`, idempotente; lock de fila del usuario + índice único), `POST /cancel` cancela la pendiente (`409 DELETION_REQUEST_NOT_PENDING` si no hay). Solo EMPRESA/COLABORADOR; la cuenta sigue activa y la sesión no se cierra.
- **API Admin:** `GET /api/v1/admin/deletion-requests` (filtro por estado/búsqueda, página ≤100) y `POST /api/v1/admin/deletion-requests/{id}/resolve` con step-up + CSRF y nota obligatoria. `ATENDIDA` pasa la cuenta a `INACTIVO` y revoca sesiones (sale del Marketplace por el filtro de cuenta activa); `RECHAZADA` no cambia la cuenta y el titular ve la nota. Cada transición escribe `auditoria_cambio` en la misma transacción.
- **Frontend:** `SolicitudEliminacionCuenta` reemplaza el modal que solo cerraba sesión en Empresa y habilita la acción en Colaborador (la exportación de Colaborador sigue deshabilitada, con texto que ya no cita una fase). Copy nuevo: la cuenta sigue activa, se puede cancelar y parte del historial puede conservarse por ley. En Tour la acción queda deshabilitada. Nueva pestaña Admin "Eliminación de cuentas" (`/app/admin/usuarios?tab=deletions`). Se eliminó `EliminarCuentaColaboradorModal` (no se usaba); `desactivarCuentaColaborador` del contexto local queda sin uso, no se tocó.
- **Pruebas:** TDD RED observado (404 en las rutas nuevas). Integración nueva 5/5 (crear/leer/cancelar por rol, idempotencia y concurrencia de 5 POST → una fila, auth/CSRF/rol/payload manipulado, step-up, nota, 404/409, inactivación, revocación y auditoría sin borrar filas); matriz de lecturas Admin ahora 18 rutas. Backend **612/612**, `check.py` 7/7. Frontend **395/395** (nuevos: componente titular 5, panel Admin 4), OpenAPI al día, build PASS, lint 0 errores/57 avisos preexistentes.
- **Browser QA del agente:** Chrome DevTools MCP no disponible; Playwright con Chrome local headless contra backend/Vite locales y actores `qa` desechables en `safe_dev` (limpiados: 0 filas restantes). 9/9: login Empresa, estado inicial, 503 inyectado visible y recuperable en el diálogo, reintento `201`, PENDIENTE tras recargar con sesión activa, login Admin con MFA, deep link `?tab=deletions` con motivo, resolución con step-up `200`, y la sesión Empresa redirige a `/login` tras atenderse. Errores de consola solo esperados (401 previo al login, 503 inyectado, 403 del reto MFA, 401 tras revocar). Se corrigieron dos detalles detectados: transición de color al alternar botones y un copy que prometía un aviso que no se envía.
- **Pendiente en PROD-13:** exportación propia a nivel de cuenta (incluido Colaborador; hoy solo existe la exportación por empresa) y plazos de retención con revisión legal. No se marca QA manual como realizada.
- **QA manual sugerida:** (1) como Empresa en Configuración → Opciones avanzadas, solicitar eliminación con motivo y comprobar que sigues dentro del portal; (2) recargar y ver "en revisión", cancelar y volver a solicitar; (3) como Colaborador repetir el flujo y confirmar que "Exportar mis datos" sigue deshabilitado; (4) como Admin en Usuarios → Eliminación de cuentas, rechazar una solicitud con nota y verla como titular; (5) atender otra y confirmar que el titular ya no puede iniciar sesión ni aparece en Marketplace; (6) verificar que la exportación JSON por empresa sigue funcionando y que el resto de Configuración no cambió.

## PROD-13 — inventario inicial y gate D11 abierto (79/86; 2026-11-06)

- **Alcance revisado:** no se inició borrado ni cambio de esquema. El gate D11 sigue abierto y el plan PROD-13 exige resolverlo antes de implementar políticas de retención/borrado.
- **Exportación existente:** `GET /api/v1/companies/{company_id}/exports/{kind}` exporta finanzas, diagnóstico y simulaciones de una empresa activa propia; valida sesión/propiedad, limita tamaño/cantidad, registra `DATA_EXPORT` y responde `no-store`. No es una exportación integral de la cuenta ni cubre colaboradores.
- **Borrado actual:** la pantalla Empresa anuncia que la cuenta se marcará para eliminación pero solo cierra sesión; la pantalla Colaborador desactiva datos semilla locales y cierra sesión. Ninguna crea una solicitud persistida ni elimina datos en backend. No se debe presentar como una eliminación real.
- **Recomendación para avanzar sin inventar plazos legales:** mantener exportación propia acotada; convertir la acción de eliminación en una solicitud revisable y auditable; no ejecutar purgas automáticas ni borrar historial financiero; decidir retención por finalidad y obligación aplicable, con revisión/retención legal antes de una eliminación irreversible. Esto es una recomendación de producto, no una determinación legal ni una declaración de cumplimiento.
- **D06 confirmado:** SAFE no tendrá cobros ni movimiento de dinero. Los mocks que sobreviven en local/test son simulaciones técnicas sin cargo; no se habilitan como cobro de usuario ni en despliegues. No se incorpora proveedor, checkout cobrable ni servicio pagado.
- **Siguiente paso:** cerrar D11 para MVP o definir revisión legal antes de implementar el flujo persistido de solicitudes. PROD-13 permanece en curso hasta entonces.

## PROD-10 completada por agente: confiabilidad de correo y plantillas (76/86; 2026-11-05)

- **Alcance:** `NEW_REQUEST` y `NEW_REVIEW` encolan correo en PostgreSQL dentro de la transacción que guarda la notificación interna. Se retiró el envío best-effort de los handlers de pagos y reseñas. D07 sigue abierto: el worker conserva el sink idempotente local y limitado a `local/test`; no se configura proveedor productivo ni credenciales.
- **Preferencias vigentes:** el productor encola solo para frecuencia `INMEDIATA` y correo activo. Antes de enviar, el worker consulta de nuevo las preferencias actuales de colaboradores y usuarios Empresa; si se desactivaron o la frecuencia dejó de ser inmediata, completa el evento sin enviar. Las preferencias actuales de recordatorios Empresa ya se respetaban al encolar y ahora también se comprueban durante la entrega.
- **Payload y plantillas:** el evento de colaborador guarda solo `notification_id`, con clave idempotente derivada de ese ID. El handler resuelve correo, tipo y contenido al despachar; usa asuntos fijos y cuerpos de texto renderizados por `notifications/email_templates.py`. No persiste correo, tokens, HTML ni cuerpo renderizado. Los correos de verificación, reset y activación siguen en el sink inmediato para no guardar tokens en la outbox. D04 mantiene las plantillas editables del Admin como referencia de solo lectura.
- **Reintentos:** el handler colaborador usa el sink idempotente existente y la política de reintentos/backoff de PROD-09. Un fallo del sink deja el pago y la notificación interna confirmados y programa el evento para reintento con `HANDLER_FAILED`.
- **Cambios de esquema/UI:** no se necesita migración; se reutiliza `outbox_event` de `0033_transactional_outbox`. No hay cambio visual ni de contrato API; browser QA no aplica.
- **Pruebas/verificación:** RED observado para la nueva plantilla y el envío best-effort previo. Suite backend **593/593** PASS en `safe_test`; pruebas focales de colaborador, reseñas, preferencias de ambos perfiles y plantillas **20/20**. Ruff, formato, mypy (175 módulos), compileall y `git diff --check` PASS. Sin migración nueva; no se cambió `safe_dev`.
- **QA manual:** pendiente; el cambio no tiene superficie visual. El usuario puede validar con un pago Marketplace y una reseña con preferencia inmediata, y después observar el correo generado en el sink local. No se marca como QA manual realizada.
- **Decisiones abiertas:** D07 proveedor productivo y D04 plantillas editables siguen abiertos/fuera de alcance. No se agregan batches para categorías configuradas como diaria/semanal/mensual; las notificaciones internas continúan disponibles aunque no se encole correo inmediato.
- **Decisión D06 (2026-11-06):** el usuario no quiere cobros. No habrá proveedor externo ni movimiento de dinero. PROD-11 queda fuera de alcance; `SAFE_MOCK` solo puede simular local/test y los despliegues deben usar `SAFE_PAYMENT_PROVIDER=NONE`.
- **Siguiente fase:** PROD-12 (78/86), backups, restore y PITR.

## PROD-11 — fuera de alcance por decisión D06 (2026-11-06)

- El usuario decidió no integrar proveedores ni procesar cobros. No se harán pruebas UAT, checkout, webhooks, reembolsos ni conciliación externa.
- `SAFE_MOCK` representa únicamente flujos simulados para desarrollo y test, sin mover dinero. `NONE` deshabilita checkout, tokenización y webhooks; se exige en staging y production.
- La fila de PROD-11 se marca `N/A`, no como fase implementada ni como QA aprobada. Se retira el scaffolding Kushki no conectado que se había iniciado en esta rama.
- El siguiente trabajo del roadmap es PROD-12.

## PROD-12 — en curso, restore local limitado por permisos

- **D12:** para desbloquear el diseño se seleccionaron objetivos RPO ≤1 hora y RTO ≤4 horas, conforme a la autorización previa del usuario para escoger las opciones recomendadas. Son metas, no SLA ni resultados medidos.
- **Herramienta local:** `backend/scripts/postgres_backup_drill.py` valida que la fuente sea `safe_test` en loopback, rechaza parámetros de conexión y limpia overrides `PG*`, genera dump custom y SHA-256, restaura en un clúster temporal aislado y compara conteos de filas. El proceso temporal escribe su log a archivo y tiene timeout. No toca `safe_dev` ni producción, y no crea servicios facturables.
- **Bloqueo de base compartida:** la URL habitual del rol `safe_app` conecta con `safe_test`, pero carece de permiso de lectura sobre `public`; el conteo falla con `permission denied for schema public`. No se alteraron grants ni roles. No había rol administrativo `postgres` disponible localmente.
- **Restore drill sintético:** una instancia temporal PostgreSQL 17 con base sintética `safe_test` produjo un dump, checksum SHA-256 y restauración completa en un segundo clúster efímero. Coincidieron las filas de 1 tabla/3 registros; el ensayo también pasó con `PGHOSTADDR` y `PGSERVICE` apuntando a valores hostiles, confirmando que se usaron conexiones loopback. El clúster origen se apagó y eliminó.
- **Estado productivo:** falta un backup de la base SAFE completa con un rol local autorizado. No se configuraron backups programados, almacenamiento fuera del equipo, retención cifrada ni archivado WAL/PITR; PROD-12 no está completa y no se afirma recuperación productiva.
- **Revisión y verificación de código:** revisión independiente encontró problemas P1 de aislamiento/arranque y P2 de conexión libpq; se corrigieron y re-revisaron. TDD observó RED para overrides de host, log del servidor y limpieza de `PG*`; tests focales **8/8**, Ruff/formato y mypy del runner PASS. Runbook: `PROD-12_BACKUP_RUNBOOK.md`.
- **Siguiente paso (superado 2026-11-08):** proporcionar una URL local dedicada de backup para `safe_test` con permisos de lectura y repetir el ensayo.
- **Ensayo con esquema SAFE completo (2026-11-08, otra máquina del equipo):** con `safe_app` de esa instalación, que sí lee `public` en `safe_test`, el runner pasó sin crear roles ni cambiar grants: **64 tablas, 166 filas, SHA-256 válido, restore verificado en clúster efímero y conteos iguales**. La URL debe usar `127.0.0.1`; el runner rechaza `localhost` a propósito (solo IP loopback literal). Antes se corrigieron dos fixtures de tests de producción que no declaraban `SAFE_PAYMENT_PROVIDER=NONE` tras D06; backend 7/7 puertas y frontend 386/386, build y lint 0 errores.
- **Pendiente para cerrar PROD-12:** elegir plataforma PostgreSQL de producción, backups programados con almacenamiento externo cifrado/retención, archivado WAL/PITR y medir RPO/RTO allí. Nada de esto se configura sin aprobar infraestructura.

## PROD-09 completada por agente: scheduler, worker y transactional outbox (75/86; 2026-11-01)

- **D09:** el usuario autorizó outbox local respaldada por PostgreSQL, sin Redis/cola externa. Esto cerró solo el alcance local de la fase. En la fecha de este checkpoint D06 aún estaba abierto; el 2026-11-06 el usuario lo cerró fuera de alcance al descartar cobros. D07 (correo productivo), operaciones/topología de producción y despliegue siguen pendientes.
- **Migración:** `0033_transactional_outbox` agrega `outbox_event`, payload JSONB mínimo, claves de idempotencia únicas, disponibilidad, lease recuperable, intentos, estado/código de error y un índice parcial de pendientes. Upgrade desde cero, downgrade y re-upgrade comprobados contra `safe_test`; Alembic current/head `0033_transactional_outbox`.
- **Scheduler/worker:** `python -m app.modules.notifications.worker` corre solo en `local/test`; cada día encola, por usuario con preferencias activas, tareas identificadas por fecha. `SKIP LOCKED` permite reclamo concurrente; lease de 5 minutos recupera crashes; backoff exponencial con máximo de 1 hora y estado `DEAD` después de diez intentos. Error persistido es código estable, sin texto de excepción.
- **Transacción/entrega:** crear recordatorio de inbox y encolar email comparte la transacción de PostgreSQL. API informa `email_queued_count`; entrega se procesa fuera del request. Payload guarda solo IDs UUID; el worker vuelve a leer correo/título/mensaje. El sink local deriva nombre de archivo de SHA-256 de la clave idempotente y escribe de forma atómica/idempotente, evitando duplicado si cae después del efecto y antes del commit.
- **Límites:** no hay proveedor productivo de email ni cobros/renovaciones reales. El scheduler usa fecha del host; timezone empresarial, ventana horaria, métricas/alertas y topología de despliegue requieren definición antes de producción. No se afirma disponibilidad ni entrega productiva.
- **Pruebas:** RED por módulo ausente confirmado. Focales outbox/API/sink y migraciones **27/27**; backend completo **589/589**, Ruff, formato, mypy y compileall PASS; frontend **386/386**, OpenAPI, build PASS; lint **0 errores/57 avisos preexistentes**. Alembic `0033_transactional_outbox` current/head. Browser QA no aplica a una pantalla: el cambio frontend se limita a tipos generados y la ruta se cubre con integración httpx.
- **QA manual:** pendiente; `✅†` representa la autorización general para avanzar, no una sesión de QA. Pasos locales en `PROD-09_OUTBOX_RUNBOOK.md`.
- **Siguiente fase:** PROD-10 (76/86), confiabilidad de email y plantillas; respetar D07 abierto y no activar proveedor externo sin decisión.

## PROD-08 completada por agente: pruebas de carga/capacidad RNF-01/02 (74/86; 2026-11-01)

- **Runner local:** `backend/scripts/load_capacity.py` usa `httpx`/`asyncio` ya instalados; no añade dependencias ni configura CI (D62). Solo permite `safe_test`, verifica `current_database()`, crea datos sintéticos y los elimina en `finally`.
- **Carga medida:** 1.000 empresas propias con 24 periodos cada una (24.000 registros históricos); 100 GET autenticados al dashboard y 100 confirmaciones financieras concurrentes que ejecutan y persisten indicadores. ASGI de un proceso, pool 5 + 5; las 100 solicitudes comparten la sesión sintética. No incluye TCP/proxy/múltiples workers ni representa 100 cuentas separadas.
- **Resultados:** dashboard p50/p95/p99 **41,55/46,85/48,09 ms**, 0 errores, p95 ≤3 s; confirmación + indicadores **175,22/292,97/304,86 ms**, 0 errores, p95 ≤5 s. Ambas metas se cumplen en esta ejecución local. El pool llegó a **10/10 conexiones** en ambas superficies: límite de capacidad observado para vigilar; esta medición no demuestra demora atribuible al pool ni un SLA productivo.
- **Limpieza:** en `safe_test`, 0 cuentas/empresas/registros `PROD-08` tras la ejecución; 0 triggers de aplicación deshabilitados. Sin cambios de esquema, endpoint o frontend.
- **TDD y verificación:** RED observado al faltar el módulo; tests focalizados del runner 4/4; backend **7/7 puertas**, **586/586 tests**, Ruff, formato, mypy y compileall PASS; Alembic `0032_collab_response_window_idx` en current/head. Frontend **386/386 tests**, OpenAPI y build PASS; lint 0 errores y 57 warnings existentes. La suite imprime trazas de error de un componente QR en un test negativo esperado, pero termina 386/386 PASS.
- **Browser/QA:** browser QA no aplica; no hubo cambio visual. QA manual acumulada sigue pendiente y no se marca como realizada; `✅†` refleja la autorización general para avanzar. Método, resultado reproducible y limitaciones en `PROD-08_LOAD_RUNBOOK.md`.
- **Siguiente fase:** PROD-09 (75/86), scheduler, worker y transactional outbox.

## PROD-07 completada por agente: Query/index performance pass (73/86; 2026-11-01)

- **Baseline:** rama `codex/prod-07-query-index` desde `bcea54c6496c21286c49e30d4ce2f62e876a33d1`; backend 7/7 puertas y 579 tests; frontend 386 tests, build, OpenAPI y lint (57 warnings existentes); Alembic `0031_admin_ops_audit_indexes`. No se configura CI por decisión D62.
- **Superficies medidas:** dashboards Empresa/Colaborador/Admin y búsqueda Marketplace. Los dashboards Empresa y Colaborador ya tienen consultas agregadas y límites de consultas de integración; los índices vigentes de registros financieros, obligaciones, citas y solicitudes cubren sus filtros principales. No se encontró N+1 que justificara reescribir lecturas.
- **Índice añadido:** el agregado del dashboard de Colaborador filtra respuestas por `colaborador_id` y rango de `fecha_respuesta`; el índice previo `(colaborador_id, estado, created_at DESC)` no cubría ese rango. La migración `0032_collab_response_window_idx` añade el índice parcial `(colaborador_id, fecha_respuesta) WHERE fecha_respuesta IS NOT NULL` con `CREATE INDEX CONCURRENTLY`. Detecta y elimina concurrentemente un índice inválido dejado por un intento interrumpido antes de reintentar. Si ya está válido, comprueba que la definición completa coincida con tabla, columnas y predicado esperados antes de dejar que Alembic avance; ante una colisión válida incompatible, falla de forma explícita. El downgrade es transaccional para mantener alineados esquema y `alembic_version` ante un fallo posterior.
- **Evidencia EXPLAIN:** experimento reversible en tabla TEMP de `safe_test`, clonada desde `solicitud_contacto`, con 100.000 filas sintéticas, 10.000 para el colaborador consultado y 597 coincidencias en 60 días. Antes: Bitmap Heap Scan, 9.403 filas descartadas, 1.655 bloques locales (10 hit/1.645 read), 2,152 ms. Con el índice: Bitmap Heap Scan, 178 bloques (101 hit/77 read), 0,155 ms; ~9,3× menos bloques y ~13,9× menos tiempo en esta ejecución. Es evidencia sintética de selección, no SLA ni medición productiva; no persisten filas del experimento.
- **Pruebas/verificación:** test de catálogo comprueba columnas, predicado y validez; regresión de migración rechaza un índice válido homónimo incompatible y comprueba que un fallo en downgrade anterior no quite el índice. Un test unitario fuerza `indisvalid=false` y comprueba que se pidan `DROP` y `CREATE INDEX CONCURRENTLY`; esta recuperación se cubre con operaciones simuladas, no con una creación concurrente interrumpida real. Upgrade/downgrade `0032↔0031` en `safe_test`; `safe_dev` y Alembic current/head en `0032_collab_response_window_idx`. Backend **7/7 puertas**, **582/582 tests** (suite de migraciones **52/52**). Ruff, formato, mypy y compileall PASS. La verificación de frontend disponible de la línea base es 386 tests/build/OpenAPI/lint PASS (57 warnings existentes); PROD-07 no cambia archivos frontend.
- **Revisión/QA:** las revisiones independientes confirmaron resueltos los hallazgos de recuperación, colisión de definición y aritmética. La prueba del catálogo acota la búsqueda a `public.solicitud_contacto`. Browser QA no aplica a este cambio exclusivamente de backend/esquema. QA manual del usuario sigue pendiente y no se marca como realizada; `✅†` solo representa autorización general para continuar el roadmap.
- **Siguiente fase:** PROD-08 (74/86), pruebas de carga/capacidad contra RNF-01/02.

## PROD-06: métricas protegidas y trazas opcionales sin proveedor (2026-10-31)

- **Estado:** PROD-06 (72/86) completada por agente; QA manual pendiente (`WAITING_USER_QA`). `✅†` registra únicamente la autorización general de continuar el roadmap, no una sesión ni aprobación manual. La QA acumulada sigue pendiente para el cierre global.
- **Decisión D63:** Prometheus 0.0.4 y OpenTelemetry/OTLP HTTP protobuf, opt-in y sin destino externo predeterminado. No se elige SaaS/receptor ni se configura CI (D62). Propietario operativo, SLO/umbrales definitivos, retención/acceso, collector/backend y entrega real de alertas quedan pendientes antes de producción; proxy/TLS/red final siguen en PROD-15.
- **Implementación:** counter HTTP por método normalizado, plantilla registrada y status; histograma en segundos con buckets acotados; rutas desconocidas `unmatched`, métodos desconocidos `OTHER`. Registro por app/proceso, sin IDs, IPs, host, query strings, payloads o cabeceras como labels. Scrape `/metrics` excluido de OpenAPI, deshabilitado por defecto y protegido con token propio obligatorio de >=32 caracteres ASCII imprimibles, comparado en tiempo constante; cookies Admin no autorizan. Despliegue requiere además red privada y TLS conforme al runbook.
- **Trazas:** provider por app, endpoint explícito validado (HTTPS en staging/production), sampling local configurable 0–1 con entropía local para padres remotos (no controlable por `traceparent`), cola/lotes/timeouts acotados y descarga al cerrar el lifespan. W3C `traceparent` sin baggage/tracestate. Solo método/plantilla/status y UUID de request en span; logs capturan trace/span ID para correlación diferida. Sin auto-instrumentación SQL ni eventos/texto de excepciones exportados.
- **Privacidad de logs:** se conserva JSON/redacción/request ID y se elimina la ruta concreta del access log; `path` conserva la clave pero contiene la plantilla. Los errores retienen clase y ubicaciones del stack sin mensaje de excepción, código fuente ni locales, que podían incluir datos sensibles. Los errores y respuestas existentes mantienen su contrato.
- **Alertas/configuración:** `observability/alerts.yml` contiene target caído, 5xx >5% y p95 >1 s, con ventanas y umbral mínimo de tráfico; `prometheus.example.yml` usa token montado como secreto. Runbook en `observability/README.md`, defaults en `.env.example`, dependencias runtime neutrales fijadas en `uv.lock`.
- **TDD y verificación:** RED observado para scrape/config/métricas/trazas, rutas concretas y bypass del sampling por `traceparent`; segundo RED para texto sensible del stack y configuración malformada. Focal **47/47**, incluida exportación OTLP protobuf real hacia HTTP local efímero con flush del lifespan. Backend **7/7 puertas**, **579/579 tests** con PostgreSQL desechable, Ruff/formato/mypy/compileall/Alembic PASS; current=head `0031_admin_ops_audit_indexes`. Frontend **386/386** en 67 archivos, `build:ci`, OpenAPI y lint PASS (0 errores/57 warnings preexistentes). Sin cambios de DB ni UI.
- **Límites operativos explícitos:** un worker por target/réplica; agregación multiproceso no configurada. Scrape y preflight atendido por CORS se excluyen de medición para preservar middleware actual. Cola de trazas no durable, con posible pérdida bajo saturación. No se acredita infraestructura desplegada ni entrega externa de alertas.
- **Browser QA:** no aplica a esta fase sin integración visual. Cinco pasos de QA manual operativa quedan en el runbook; usuario pendiente.
- **Siguiente fase:** PROD-07 (73/86), query/index performance pass, tras revisión de esta fase.

## PROD-04: pipeline de archivos verificado y cobertura polyglot (2026-10-30)

- **Estado:** PROD-04 (70/86) completada y revisada independientemente; `✅†` permite avanzar por la instrucción explícita de continuar el roadmap. No representa sesión manual ni aprobación de QA manual; la QA acumulada sigue pendiente para el cierre global.
- **D08/D50:** storage local/test privado fuera del webroot; staging/production requieren S3 compatible privado y ClamAV INSTREAM. Claves aleatorias generadas por servidor, sin URLs firmadas de upload al cliente, validación exacta de tipos/tamaños, imágenes decodificadas y reserializadas, escaneo fail-closed y lecturas autorizadas como attachment. CV PDF ≤10 MiB, credencial PDF/JPEG/PNG ≤10 MiB, foto JPEG/PNG ≤5 MiB, body ≤28 MiB.
- **Cambio:** test unitario de PNG con HTML/JavaScript anexado comprueba eliminación del payload y formato/dimensiones válidos; test de integración del endpoint comprueba que scanner y storage privado reciben los bytes normalizados sin el payload. Solo tests y documentación; sin cambios runtime, esquema/migraciones, endpoints ni UI. Los tests pasan contra la implementación existente de COL-S6-01.
- **Evidencia aportada:** ambas suites focales PASS; backend `check.py` **7/7**, **557 tests**, incluidos descargas Admin y matriz de roles PROD-02; Ruff, formato, mypy, compileall y Alembic PASS, current=head `0031_admin_ops_audit_indexes`. Frontend build, Vitest **386/386**, contrato API y lint PASS (0 errores; 57 warnings existentes). Revisión del diff y `git diff --check` antes del commit.
- **Browser QA:** no aplica una sesión nueva para esta ampliación de tests. COL-S6-01 ya verificó 503 recuperable→201, multipart/CSRF, persistencia PostgreSQL, doble clic/refresh y ausencia de excepciones JS con scanner/storage en memoria; esa evidencia no usa infraestructura real S3/ClamAV.
- **Fuera de fase:** despliegue e integración reales de S3 privado y ClamAV en staging/production, y retención legal D11. No se afirma verificación productiva de extremo a extremo ni cierre de D11.
- **Publicación:** commit `ff18c87` (`test(prod-04): verify polyglot upload sanitization`) publicado en `main` y sincronizado con `origin/main`.
- **Siguiente fase:** PROD-05 (71/86), secrets y supply-chain security, ahora en curso.

## PROD-05: lock Python y auditoría local de dependencias/secretos (2026-10-31)

- **Estado:** PROD-05 (71/86) completada por agente; revisión independiente limpia tras corregir dos hallazgos; este commit la publica en `main`. `✅†` permite continuar conforme a la instrucción general del usuario y no representa QA manual. La QA manual acumulada sigue pendiente para el cierre global.
- **Decisión D62:** el usuario difiere CI por ahora. La fase entrega herramientas locales reproducibles; no crea workflows ni servicios automatizados.
- **Cambios preparados:** `backend/uv.lock` fija las dependencias directas y transitivas para Python 3.13+; `frontend/package-lock.json` fija frontend. El extra opcional `security` incluye `pip-audit`, `detect-secrets` y `cyclonedx-bom`, sin añadirlas al runtime de producción. `scripts/security-check.sh` ejecuta npm audit, pip-audit, detector de secretos y genera SBOM CycloneDX ignorados por Git en `artifacts/sbom/`. `scripts/staged_secret_scan.py` lee los blobs exactos del índice, incluye ambos lockfiles y elimina solo sus hashes de integridad antes de escanear.
- **Hallazgo y corrección:** npm audit online encontró 14 alertas moderadas de `minimatch`; el fix disponible directamente requería downgrades mayores. Un override versionado fija `minimatch` 11.0.3 a través de las ramas afectadas; `npm install` auditó 347 paquetes con 0 vulnerabilidades y la regresión frontend pasó con las dependencias actualizadas.
- **Actualización backend:** el entorno anterior tenía Pillow 12.3.0, aunque `pyproject.toml` ya exige >=13; el lock fija Pillow 13.0.0 y también fija versiones corregidas de Starlette y python-multipart. `pip-audit` no reporta vulnerabilidades conocidas; omite únicamente el paquete local `safe-backend` por no publicarse en PyPI.
- **Escaneo de secretos existente:** el escaneo heurístico del repositorio encontró candidatos históricos en IDs de `MANIFEST.json`, ejemplos de entorno y fixtures/pruebas. No se creó un baseline global que silencie todos esos candidatos; la rutina local revisa cambios staged nuevos. Se documenta el resultado como revisión del histórico pendiente si se requieren alertas sobre todo el repositorio.
- **Regresión con locks actualizados:** backend `check.py` 7/7, **557 pruebas** en Python 3.13 y en el `.venv` local Python 3.14; frontend Vitest **386/386**, build, OpenAPI y lint 0 errores (57 warnings existentes). npm audit online queda en cero. `./scripts/security-check.sh` PASS: pip-audit sin vulnerabilidades conocidas, detección staged sin hallazgos y SBOM CycloneDX válidos (frontend 63 componentes; backend 45 runtime). Las pruebas unitarias del escáner verifican snapshot staged y normalización segura de lockfiles.
- **Revisión:** dos hallazgos P2 iniciales fueron corregidos: escanear el blob staged para evitar discrepancias con working tree, y escanear lockfiles excluyendo únicamente hashes de integridad. La revisión de seguimiento solicitó una actualización documental, ya aplicada.
- **Publicación:** se incluye en este commit enfocado de `main`; el push sincroniza el checkpoint con `origin/main`.
- **Siguiente fase:** PROD-06 (72/86), observabilidad. La decisión sobre proveedor SaaS de telemetría se revisará contra el alcance real y se evitará acoplamiento de vendor.

## PROD-03: cierre del alcance aprobado; throttling global por IP pendiente en PROD-15 (2026-10-30)

- **Estado:** PROD-03 (69/86) completada para el alcance aprobado por el usuario (opción 1), registrado en D61. QA aceptada para avanzar con `†` por la instrucción explícita de continuar; no representa una sesión manual. La QA manual acumulada sigue pendiente para el cierre final.
- **Alcance verificado existente:** CORS con allowlist/preflight/credenciales y validación HTTPS productiva, CSRF double-submit para mutaciones, headers de seguridad, límites de tamaño de recursos y controles acotados con `429` (bloqueo TOTP administrativo); los uploads excedidos responden `413`. No se afirma throttling global por IP.
- **Evidencia baseline aportada para este cierre:** backend `check.py`, 7 gates y **556 tests** aprobados; Alembic current=head `0031_admin_ops_audit_indexes`. Frontend build, Vitest **386/386**, contrato OpenAPI y lint aprobados (0 errores; 57 warnings existentes). Suites de referencia: `backend/tests/security/test_cors.py`, `test_csrf.py` y `test_security_headers.py`, además de integración TOTP/uploads.
- **Cambios:** únicamente documentación del roadmap. Sin cambios de código, comportamiento runtime, esquema/migraciones, endpoints ni UI; no hace falta integración frontend. Browser QA no aplica a este cierre documental. La revisión documental incluye `git diff` y `git diff --check`.
- **Pendiente productivo nombrado — PROD-15: throttling global por IP:** definir topología de proxies de confianza y derivación segura de IP cliente; después establecer e implementar políticas/límites y pruebas de `429` y spoofing de headers junto con reverse proxy/HTTPS. Este trabajo permanece abierto y no se declara terminado el hardening completo de producción.
- **Orígenes:** D21 sigue vigente; `SAFE_CORS_ORIGINS` explícita y HTTPS en staging/production, sin `*`. El dominio real y el proxy se fijan en PROD-15.
- **Siguiente fase:** PROD-04 (70/86), completada. PROD-15 conserva su estado pendiente.

## PROD-02: matriz cross-role y cobertura BOLA/BFLA (2026-10-30)

- **Estado:** autorización del lado servidor completada por agente; PROD-02 (68/86) queda lista para avanzar. Por la instrucción explícita del usuario de continuar el roadmap, se registra aceptación para avanzar, no una sesión manual de QA.
- **Cambio:** `tests/integration/api/test_admin_authorization.py` recorre 17 lecturas Admin y comprueba que anónimo recibe `401 UNAUTHENTICATED` y EMPRESA/COLABORADOR reciben `403 ADMIN_REQUIRED`; cubre IDs de tutorial, postulación y archivo. `AUTHORIZATION_MATRIX.md` relaciona perfiles, ownership, campos protegidos y suites por dominio.
- **Cobertura existente auditada:** autorización por empresa, perfil/servicio/solicitud Colaborador, marketplace, pagos propios y objetos Admin; MFA/permisos dinámicos, step-up, CSRF y rechazo de campos no permitidos se prueban en módulos focales.
- **Verificación:** test focal de la matriz PASS; suite completa backend **556 passed**; gates Ruff, formato, mypy, compileall y Alembic head/current PASS; frontend Vitest **386/386**, build y OpenAPI PASS, ESLint 0 errores / 57 warnings existentes.
- **Browser QA:** no aplica: el cambio solo amplía pruebas backend y documentación, sin cambiar endpoints ni integración visible. Sin migraciones DB.
- **Siguiente fase:** PROD-03 (69/86), rate limits, abuso, CORS/CSRF y headers.

## PROD-01: inventario de cierre y bloqueos de contrato (2026-10-30)

- **Estado:** implementación del alcance migrable completada por agente; PROD-01 (67/86) se cierra para avanzar. La QA manual acumulada del usuario sigue pendiente.
- **Trabajo entregado:** 30 cortes verticales en commits independientes. Los consumers con operaciones y schemas de respuesta estructurados ahora usan el cliente generado; se conservan cookies, CSRF, errores, MFA, step-up y el Tour explícito de solo lectura.
- **Exclusiones verificadas en `schema.d.ts`:** pagos/suscripciones, drafts/records/indicadores financieros, procesamiento de recordatorios y respuestas de catálogos/operaciones Admin siguen publicando respuestas `Record<string, unknown>` o arrays equivalentes. No son contratos de respuesta aptos para migración tipada sin cambio de backend, excluido por el diseño aprobado.
- **Transportes dedicados:** postulación profesional multipart y exportaciones `Blob` permanecen con adapters explícitos, según el diseño aprobado.
- **Datos semilla restantes:** datos del Tour confirmado por servidor, fixtures de pruebas y dominios sin API/response contract usable quedan documentados como exclusiones; parámetros Admin globales siguen en modo referencia de solo lectura por D60.
- **Gates:** la última regresión de PROD-01 pasó Vitest **386/386 en 67 archivos**, `build:ci`, `api:check` y ESLint (0 errores; 57 warnings existentes). Los commits están publicados en `main`.
- **Siguiente fase:** PROD-02 (68/86), matriz completa de autorización.
- **QA manual:** pendiente; se deja sin aprobar para continuar según la autorización del usuario.

## PROD-01: onboarding y Tour de Empresa usan OpenAPI; QA manual acumulada pendiente (2026-10-30)

- **Estado:** trigésimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** catálogos de onboarding, validación de formato RUC, registro de empresa y marcador de Tour usan operaciones y schemas generados. La validación/registro mantienen CSRF por middleware; Tour sigue siendo de solo lectura y server-confirmed.
- **Prueba de comportamiento:** tests verifican rutas, cuerpos, resultados y que Tour no escriba datos demo; las nuevas expectativas fallaron antes de migrar.
- **Verificación:** Vitest **386/386 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, persistencia ni diseño del onboarding.
- **Siguiente acción:** inspeccionar lecturas públicas de planes y recursos de suscripción; migrar solo operaciones con respuestas y requests estructurados, dejando finanzas sin contrato afuera.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: activación y edición de empresa usan OpenAPI; QA manual acumulada pendiente (2026-10-30)

- **Estado:** vigésimo noveno corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** activar la empresa de la sesión y editar una empresa propia usan operaciones generadas, parámetros de ruta y `CompanyPatchRequest`; el middleware conserva cookies y CSRF. La confirmación de datos sensibles continúa explícita.
- **Prueba de comportamiento:** tests verifican rutas, parámetros, body tipado y resultado de ambas mutaciones; las nuevas expectativas fallaron antes de migrar.
- **Verificación:** Vitest **386/386 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, sesión, persistencia ni UI.
- **Siguiente acción:** revisar registro y catálogos de Empresa que publiquen contratos estructurados; dejar finanzas y catálogos fuera si carecen de schemas de respuesta adecuados.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: registro, correo y restablecimiento de contraseña usan OpenAPI; QA manual acumulada pendiente (2026-10-30)

- **Estado:** vigésimo octavo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** registro, verificación de correo, activación de cuenta colaborador y solicitud/restablecimiento de contraseña usan operaciones generadas. Los tokens de un solo uso viajan solo en el body; cuerpos y status 202/204 se conservan.
- **Prueba de comportamiento:** tests verifican rutas, payloads, status vacíos y error estable de correo duplicado; las nuevas expectativas fallaron antes de migrar.
- **Verificación:** Vitest **386/386 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, sesión, persistencia ni UI.
- **Siguiente acción:** revisar endpoints de Empresa/finanzas restantes, priorizando respuestas estructuradas y retirando fallbacks solo cuando su fuente autoritativa esté probada.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: login, sesión y logout usan OpenAPI sin cambiar el reto MFA; QA manual acumulada pendiente (2026-10-30)

- **Estado:** vigésimo séptimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** login, lectura `/auth/me` y logout usan el cliente generado. Se conserva el body TOTP, `MFA_CODE_REQUIRED` con status 401, CSRF en escrituras y logout vacío 204.
- **Prueba de comportamiento:** tests verifican operación y payload; un caso verifica además que el error del reto MFA conserva código, mensaje y status.
- **Verificación:** Vitest **385/385 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios de backend, sesión, persistencia ni UI.
- **Siguiente acción:** migrar registro, verificación de correo y recuperación/activación de contraseña, manteniendo cuerpos con tokens y errores estables.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: cambio de contraseña y MFA usan operaciones OpenAPI; QA manual acumulada pendiente (2026-10-30)

- **Estado:** vigésimo sexto corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** cambio de contraseña, alta TOTP, activación y desactivación de MFA usan operaciones y cuerpos generados. El middleware conserva cookies y CSRF; las respuestas 204 se resuelven sin parsear JSON.
- **Prueba de comportamiento:** pruebas verifican métodos, rutas, payloads y respuestas vacías; la prueba API focal pasó con la nueva fachada.
- **Verificación:** Vitest **385/385 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, persistencia ni UI.
- **Siguiente acción:** revisar login, registro y recuperación de contraseña, que también tienen operaciones publicadas, preservando exactamente los errores MFA y los flujos de token.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: perfil de cuenta y preferencias propias usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo quinto corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** lectura y actualización del perfil de la cuenta, y lectura/actualización de preferencias, usan operaciones y schemas generados. Se preserva la fachada `email` y su traducción a `correo`; las mutaciones mantienen CSRF por middleware.
- **Prueba de comportamiento:** tests verifican operaciones, payloads y traducción del correo; la ruta manual anterior falla ante la prueba nueva de cliente generado.
- **Verificación:** Vitest **384/384 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, persistencia ni UI.
- **Siguiente acción:** continuar con otros métodos de cuenta que publiquen contratos, preservando factores MFA y errores estables.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: documentos legales vigentes usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo cuarto corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** la lectura pública de documentos legales vigentes consume la operación generada y el schema `LegalDocument`; no cambia el registro ni la política de publicación.
- **Prueba de comportamiento:** la prueba del facade exige la ruta OpenAPI generada y pasó luego de fallar con el transporte manual.
- **Verificación:** Vitest **383/383 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios de backend, persistencia ni UI.
- **Siguiente acción:** continuar con otros facades que tengan respuestas explícitas; conservar el upload multipart en su adaptador específico.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: step-up y cambios de estado de usuario Admin usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo tercer corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** step-up TOTP y cambio de estado de usuario Admin usan operaciones OpenAPI generadas. El cliente central conserva cookies y CSRF; el backend mantiene la autorización step-up y la transacción.
- **Prueba de comportamiento:** pruebas verifican las rutas, parámetros y bodies generados; el comportamiento de error 403 de la autorización Admin se conserva.
- **Verificación:** Vitest **383/383 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, persistencia ni UI.
- **Siguiente acción:** continuar con otros recursos Admin que publiquen responses tipadas; `operations-audit` y `security-alerts` quedan pendientes hasta publicar `response_model` explícitos.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: detalle y revisión de postulaciones Admin usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo segundo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** el detalle de postulación y su comando de revisión usan operaciones tipadas. El body conserva evidencia y estado, el middleware común conserva cookies y CSRF, y el backend mantiene permisos Admin y step-up. La descarga de archivos privados sigue en su transporte binario dedicado.
- **Prueba de comportamiento:** tests verifican ruta, ID y body tipado; el nuevo contrato de operación falló antes de migrar la fachada.
- **Verificación:** Vitest **383/383 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios de backend, persistencia ni UI.
- **Siguiente acción:** revisar operaciones Admin restantes con responses OpenAPI estructuradas; diferir descargas y endpoints sin contrato de respuesta.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: listados administrativos de usuarios y colaboradores usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo primer corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** los listados admin de usuarios y colaboradores usan operaciones y schemas generados. Filtros, paginación y estados permitidos quedan tipados en frontend; búsqueda vacía se omite como antes. El backend mantiene autorización Admin.
- **Prueba de comportamiento:** las pruebas verifican operación y mapping de parámetros de usuarios, empresas y colaboradores; la expectativa migrada falló antes del cambio.
- **Verificación:** Vitest **383/383 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios backend, persistencia ni UI.
- **Siguiente acción:** migrar otros métodos Admin que ya tengan contratos OpenAPI; mantener file downloads en el transporte dedicado y no tipar respuestas incompletas.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: notificaciones Empresa y Colaborador usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** vigésimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** lectura de bandejas, marcado de lectura, lectura de preferencias de notificación y actualización de preferencias del colaborador usan operaciones generadas. Cookies, CSRF, IDs en path y payload permanecen gestionados por el middleware/contrato publicado.
- **Prueba de comportamiento:** pruebas verifican rutas generadas, parámetros y payloads; regresión de bandejas y preferencias pasa.
- **Verificación:** Vitest **383/383 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** `git diff --check` PASS. Sin cambios de backend, persistencia ni UI.
- **Siguiente acción:** seguir inventariando consumers con respuestas OpenAPI publicadas; endpoints financieros sin `response_model` permanecen fuera del alcance hasta establecer contrato.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: mutaciones y estado de pagos marketplace usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** décimo noveno corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** reserva, creación de intención de checkout, consulta del estado de pago, publicación de reseña y simulación de eventos de pago usan operaciones OpenAPI generadas con parámetros, body y header de idempotencia tipados. El middleware común conserva cookies y CSRF en mutaciones; la simulación sigue limitada al endpoint explícito `SAFE_MOCK`.
- **Prueba de comportamiento:** tests de API verifican método, ruta, datos, header de idempotencia, CSRF y cookies; las pruebas de reserva, lectura de pago, reseña y evento fallaron inicialmente frente al facade manual y pasan con cliente OpenAPI.
- **Verificación:** Vitest **382/382 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff enfocado y `git diff --check` PASS. Sin cambios de backend, persistencia ni UI.
- **Siguiente acción:** inventariar las llamadas manuales restantes para identificar grupos con operaciones OpenAPI generadas y contratos response seguros; no migrar respuestas sin contrato estructurado.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: perfil, reseñas y disponibilidad de marketplace usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** décimo cuarto corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** ficha profesional, reseñas paginadas y disponibilidad consultan operaciones generadas con IDs en path y filtros tipados. Se preserva la deduplicación de lecturas concurrentes con la misma clave. Contratos y permisos del backend no cambian.
- **Prueba de comportamiento:** tests verifican rutas, parámetros, IDs y deduplicación; regresión focal y global pasan.
- **Verificación:** Vitest **381/381 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Sin cambios backend, persistencia ni visuales.
- **Siguiente acción:** revisar la reserva de marketplace, que requiere preservar CSRF e idempotencia.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: búsqueda de marketplace usa cliente OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** décimo tercer corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** `getMarketplaceProfessionals` usa la operación generada; conserva trim de búsqueda, filtros opcionales, orden y paginación. El endpoint mantiene respuesta `MarketplaceSearchResponse` y requiere sesión.
- **Prueba de comportamiento:** pruebas verifican filtros convertidos a parámetros tipados y que valores vacíos no se envíen; fallaron antes de migrar y pasan ahora.
- **Verificación:** Vitest **381/381 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Sin cambios backend ni UI.
- **Siguiente acción:** migrar otras lecturas de marketplace con modelos tipados; las rutas financieras detalladas aún carecen de `response_model` y necesitan definir el contrato antes de usarlas como tipos generados.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: operaciones de solicitudes del colaborador usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** duodécimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** listado paginado, detalle, aceptar y rechazar solicitudes usan operaciones generadas. Se conservan el motivo de rechazo, el método POST sin body al aceptar, cookies y CSRF del middleware. El backend mantiene autorización y ownership.
- **Prueba de comportamiento:** los tests verifican parámetros de paginación, path por ID y body de rechazo; primero fallaron con el cliente manual y pasan tras la migración.
- **Verificación:** Vitest **381/381 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Sin cambios backend ni visuales.
- **Siguiente acción:** continuar inventario de consumers con contratos estructurados, priorizando lecturas financieras y de compañía.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: operaciones de servicios propios del colaborador usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** undécimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** GET paginado, POST y PATCH de servicios usan operaciones generadas. El POST conserva `Idempotency-Key`; el middleware del cliente adjunta CSRF y cookies; PATCH serializa el ID de servicio por parámetro de ruta. Backend ya valida ownership y publica modelos de request/response.
- **Prueba de comportamiento:** tests verifican query, body, header de idempotencia y path. Inicialmente fallaron con las llamadas manuales; pasan con las operaciones generadas.
- **Verificación:** Vitest **379/379 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Sin cambios backend, persistencia ni UI.
- **Siguiente acción:** continuar inventario, priorizando lecturas de compañía/finanzas con modelos OpenAPI y evitando respuestas `unknown` sin contrato.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: listado de servicios propios del colaborador usa OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** décimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** `getMyCollaboratorServices` usa la operación generada y serializa `page`, `page_size=100` y `active_only` como parámetros tipados. El backend ya restringe la consulta al colaborador autenticado y define `ServicesPageResponse`. POST/PATCH de servicios quedan fuera de este corte.
- **Prueba de comportamiento:** prueba nueva exige la operación y los parámetros generados; falla con la petición manual y pasa tras el cambio.
- **Verificación:** Vitest **377/377 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Sin cambios de backend, persistencia ni UI.
- **Siguiente acción:** revisar POST/PATCH de servicios para verificar payload, idempotencia, CSRF y permisos antes de decidir su migración.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: lista de empresas propias usa cliente OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** noveno corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** `getOwnedCompanies` usa la operación GET generada de `/companies`; el backend ya limita el resultado a empresas del usuario autenticado y publica `CompanyRecordResponse`. No se alteran selección de empresa ni persistencia.
- **Prueba de comportamiento:** test actualizado para exigir el cliente tipado; pasó después de fallar con la petición manual.
- **Verificación:** Vitest **376/376 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff enfocado, sin cambios de backend ni UI; `git diff --check` PASS.
- **Siguiente acción:** seguir inventariando consumers con respuestas OpenAPI estructuradas. Las rutas de historial de pagos y suscripción no declaran `response_model`; mantenerlas fuera hasta publicar contratos.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: esquema de captura financiera usa cliente OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** octavo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** `getMyFinancialInputSchema` usa GET generado para el endpoint autenticado que devuelve el esquema de la empresa activa. El `response_model` ya existía. Se mantienen DTOs y reglas de selección de empresa actuales; no hay cambios de UI ni backend.
- **Prueba de comportamiento:** el test exige que el método llame la operación generada y pasó luego de fallar contra el facade manual anterior.
- **Verificación:** Vitest **376/376 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings existentes.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. Autorización y selección de empresa siguen validadas por backend.
- **Siguiente acción:** continuar el inventario de lecturas existentes con respuesta OpenAPI tipada y dependencias claras.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: catálogos de tutoriales Empresa y Colaborador usan OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** séptimo corte vertical completado; PROD-01 (67/86) sigue abierto.
- **Alcance:** `getMyTutorials` y `getMyCollaboratorTutorials` ahora usan GET generados para rutas autenticadas existentes, con `response_model` publicado. No cambia backend, permisos, filtro de audiencia ni UI.
- **Prueba de comportamiento:** pruebas de facade demostraron que ambos métodos pasan por sus operaciones generadas; la suite de pantalla de colaborador verifica la ruta y las cookies leyendo el `Request` del cliente OpenAPI. La expectativa anterior falló porque inspeccionaba el formato de `fetch` previo.
- **Verificación:** Vitest **376/376 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings preexistentes.
- **Revisión:** cambios limitados a dos facades, sus pruebas y una expectativa de transporte en la prueba de pantalla. Sin cambios visuales que requieran Browser QA.
- **Siguiente acción:** inventariar otras operaciones de lectura con contratos OpenAPI para escoger el próximo corte migrable.
- **QA manual acumulada:** pendiente; no se marca como aprobada.

## PROD-01: perfil propio del colaborador usa operaciones OpenAPI; QA manual acumulada pendiente (2026-10-29)

- **Estado:** sexto corte vertical completado; PROD-01 (67/86) sigue abierto. QA manual acumulada pendiente.
- **Alcance:** GET y PATCH de `/collaborators/me/profile` llaman las operaciones generadas; el body PATCH usa el tipo de request OpenAPI. El middleware existente mantiene cookies y CSRF; autorización y ownership siguen a cargo del backend. No se cambió el backend ni la interfaz.
- **Compatibilidad de dominio:** se conservan los DTO públicos existentes. Una conversión directa a `CollaboratorProfileResponse` detectó que OpenAPI publica `dia_semana` como `number`, mientras las pantallas restringen ese valor a 1–7; ampliar el tipo público causaría errores en varias pantallas y tests. Esta tarea no modifica dicho contrato.
- **Prueba de comportamiento:** pruebas GET/PATCH cambiadas para exigir rutas del cliente OpenAPI; ambas fallaron con el facade manual anterior y pasan con el nuevo.
- **Verificación:** Vitest **376/376 en 67 archivos**; `build:ci` PASS; `api:check` PASS; ESLint sin errores y 57 warnings preexistentes. Sin cambios backend, persistencia ni visuales.
- **Revisión:** diff inspeccionado y `git diff --check` PASS. El middleware de cliente tiene pruebas existentes de cookies y CSRF.
- **Siguiente acción:** seguir el inventario de llamadas manuales y elegir un corte con tipos OpenAPI compatibles con el contrato de dominio.
- **QA manual acumulada:** sigue pendiente de confirmación del usuario; no se registra como aprobada.

## PROD-01: dashboard de colaborador usa cliente OpenAPI tipado; QA manual acumulada pendiente (2026-10-29)

- **Estado:** quinto corte vertical completado en `main`; PROD-01 (67/86) sigue abierto y la QA manual acumulada no se marca como aprobada.
- **Alcance:** `getMyCollaboratorDashboard` usa `apiClient.GET` generado para la ruta actual y sus tipos públicos se derivan de `components['schemas']`. El endpoint y su respuesta ya estaban publicados en OpenAPI; no hubo cambios de backend, permisos, datos ni interfaz.
- **Prueba de comportamiento:** se actualizó el test para exigir la operación OpenAPI. Primero falló usando la petición manual anterior; pasó después de la migración.
- **Verificación:** Vitest **376/376 en 67 archivos**; `api:check` PASS; `build:ci` PASS; ESLint sin errores, con **57 warnings existentes**. `backend/check.py` completo PASS: **555/555** y siete puertas (Ruff, mypy, compileall, pytest y checks Alembic).
- **Revisión:** diff revisado; `git diff --check` PASS. No hay cambio visual que requiera Browser QA para este corte de cliente API.
- **Siguiente acción:** continuar el inventario de consumidores manuales de `public.ts` y contextos para escoger el siguiente corte seguro de PROD-01.
- **QA manual acumulada:** sigue pendiente de confirmación de usuario; esta tarea no modifica ni da por aprobada esa QA.

## PROD-01: biblioteca Admin de tutoriales con cliente tipado; QA manual pendiente (2026-10-26)

- **Estado:** cuarto corte vertical completado y revisado en `codex/prod-01-openapi-client`; PROD-01 sigue abierto. La QA manual acumulada sigue pendiente.
- **Alcance:** el GET existente de la biblioteca publica un contrato explícito para módulos, tutoriales y auditorías. Las fachadas frontend del catálogo y CRUD usan las operaciones OpenAPI generadas; cookies, CSRF, errores y rutas codificadas se conservan. Las mutaciones siguen requiriendo step-up y CSRF.
- **Sin cambios funcionales de API:** no se añadieron endpoints ni persistencia. Se mantiene el permiso Admin para lecturas, POST 201, PUT 200 y DELETE 204.
- **Verificación:** Vitest **376/376 en 67 archivos**; `api:check` PASS; `build:ci` PASS; ESLint focal PASS; `backend/check.py --fast` PASS (Ruff check/formato, mypy 169 archivos y compileall). El test de exportación del nuevo esquema PASS. Las pruebas de integración PostgreSQL no se ejecutaron porque `SAFE_TEST_DATABASE_URL` no está configurada.
- **Revisión/commits:** diseño/plan e implementación recibieron revisión independiente PASS. Commits: `a7049a4` plan; `3d965c9` contrato OpenAPI; `f7706b9` operaciones tipadas; `b2790cf` compatibilidad del formulario.
- **Siguiente acción:** inventariar los consumidores restantes de `public.ts` y los contextos de datos para elegir el siguiente corte seguro de PROD-01.
- **QA manual:** pendiente. No se marca aprobada ni se da por cerrada la fase.

## PROD-01: actividad reciente Admin conectada a API; fase y QA manual pendientes (2026-10-26)

- **Estado:** tercer corte vertical de PROD-01 completado y revisado en `codex/prod-01-openapi-client`; la fase sigue abierta. La QA manual acumulada sigue pendiente y no se registra como aprobada.
- **Alcance:** las tarjetas “Empresas recientes” y “Solicitudes recientes” de `AdminRecentActivity` consultan las APIs de gestión existentes, con contratos generados desde OpenAPI. El administrador ve hasta cuatro registros por tarjeta, carga/vacío/error y reintento independiente, sin datos seed como fallback.
- **Contrato conservado:** `/admin/applications` mantiene por defecto su orden anterior (pendientes/en revisión primero y fecha ascendente). El parámetro opcional `orden=recientes` ordena por fecha descendente solo para la tarjeta del dashboard. No se agregaron endpoints, tablas ni permisos.
- **Verificación:** Vitest **375/375 en 67 archivos**; `api:check` PASS; `build:ci` PASS; ESLint completo terminó sin errores y con 57 warnings del repositorio; `backend/check.py --fast` PASS (Ruff check/formato, mypy 169 archivos y compileall). La prueba de integración de orden reciente está añadida, pero pytest la omitió porque `SAFE_TEST_DATABASE_URL` no está configurada; no se afirma verificación contra PostgreSQL.
- **Revisión/commits:** revisión independiente PASS de plan, API y UI. Commits: `d39a968` plan; `4570874` API tipada y orden opcional; `eeb2e5d` tarjetas conectadas a API.
- **Siguiente acción:** inventariar los consumidores restantes de `public.ts`, `AdminDataContext` y `PortalDataContext` para escoger el próximo corte pequeño de PROD-01.
- **QA manual:** pendiente. El usuario aún debe confirmar visualmente el dashboard real y escenarios de error/reintento; no se marca como aceptada.

## PROD-01: operaciones de Obligaciones tipadas; fase y QA manual pendientes (2026-10-26)

- **Estado:** segundo corte vertical de PROD-01 completado y revisado en `codex/prod-01-openapi-client`; la fase continúa abierta. El usuario autorizó seguir sin convertir la QA manual acumulada en aprobada.
- **Alcance:** `getCompanyObligations`, `generateCompanyObligations`, `completeCompanyObligation` y `updateCompanyObligationReminder` llaman ahora al cliente OpenAPI. Sus respuestas se derivan de `schema.d.ts`; parámetros y cuerpos usan los tipos de operación generados. Firmas públicas y comportamiento de PortalDataContext/Tour no cambiaron.
- **Verificación:** Vitest focal **71/71**; `api:check`, ESLint focal y `build:ci` PASS; Playwright de producción `obligations.spec.ts` **5/5** PASS. La primera ejecución E2E en Vite dev expuso el doble efecto de React StrictMode (2 GET al montar frente a expectativa de 1); la ejecución de producción pasó 5/5 sin modificar comportamiento del producto.
- **Revisión/commit:** revisión independiente PASS; commit `e9a4421 refactor(prod-01): type obligations API operations`. Diseño y plan revisados están en `2026-10-26-prod-01-obligations-typed-client.md`.
- **Próxima acción:** inventariar los consumidores restantes de mocks/contextos y escoger el siguiente dominio API-backed. Finance mantiene más estado de borradores en `PortalDataContext`; partes de AdminDataContext aún combinan datos de referencia y capacidades persistidas. No eliminar esos contextos de forma global.
- **QA manual:** pendiente. La lista del primer corte Dashboard está en la entrada PROD-01 anterior; los recorridos de Obligaciones siguen sin aprobación manual del usuario.

## PROD-01: piloto OpenAPI entregado; fase y QA manual pendientes (2026-10-26)

- **Estado:** piloto vertical completado en `codex/prod-01-openapi-client`; PROD-01 (67/86) sigue abierto. No se declara terminada la retirada de mocks ni aprobada la QA manual.
- **Trabajo incluido:** exportador local de OpenAPI sin iniciar la aplicación ni conectar la base de datos; JSON y declaraciones TypeScript reproducibles; cliente `openapi-fetch` con cookies, CSRF y errores normalizados; Dashboard y Diagnóstico de Empresa consumen sus respuestas generadas. Se agregó un `response_model` a la respuesta actual del dashboard para publicar sus campos reales en OpenAPI, sin cambiar la consulta ni el contrato JSON servido.
- **Seguridad funcional:** el Tour conserva datos sembrados solo cuando el servidor confirma explícitamente `is_demo` y `read_only`; los errores de una empresa real muestran error y reintento, sin fallback a datos de Tour. Los demás métodos de `public.ts`, AdminDataContext y PortalDataContext siguen fuera de esta migración gradual.
- **Verificación frontend:** `api:check` PASS; Vitest **367/367 en 66 archivos**; ESLint PASS (warnings existentes); `build:ci` PASS. Browser QA focal de dashboard **3/3 PASS** en la verificación de Task 4.
- **Verificación backend:** `check.py --fast` PASS (Ruff check/formato, mypy, compileall); exportador **3/3 PASS**. Los casos de integración con PostgreSQL se omitieron porque `SAFE_TEST_DATABASE_URL` no está configurada; no se ejecutó `alembic current` contra una base de datos real.
- **Revisión/commits:** tareas 1–4 recibieron revisión independiente y están guardadas en commits enfocados: `8639493` exportador; `17db28f` contrato; `b22de5f` cliente; `99a8d60` dashboard/diagnóstico. El último gate corrigió el formato Ruff del test del esquema.
- **Siguiente acción:** inventariar el siguiente dominio candidato (fuente de datos, APIs existentes y consumidores de mocks/contextos), elegir un piloto pequeño y preparar su tarea antes de migrar.
- **QA manual del usuario (pendiente):** (1) abrir Dashboard de una empresa real y confirmar cifras persistidas; (2) cambiar de empresa y confirmar que se muestra su propio Dashboard; (3) provocar o simular un error recuperable, comprobar el estado de error y usar Reintentar; (4) comprobar que un fallo real nunca muestra cifras de Tour; (5) entrar al Tour confirmado por el servidor y comprobar sus datos de demostración. Esta lista no representa aprobación manual.

## ADM-S6-12 cerrada por agente; QA de usuario pendiente (2026-10-24)

- **Estado:** `AGENT_DONE`; User QA sigue pendiente y no se registra como aprobada. El usuario autorizó continuar el roadmap aunque la QA manual acumulada quede pendiente.
- **Alcance D60:** cuenta propia del administrador conectada mediante las APIs existentes: perfil, contraseña, MFA y preferencias personales. Los ajustes globales de seguridad, SMTP, recordatorios y datos operativos permanecen de solo lectura; no se agregaron modelos, migraciones ni endpoints globales.
- **Revisión de main:** `git fetch origin main` confirmó que `main`, `origin/main` y `FETCH_HEAD` siguen en `c5829fb`. La rama de trabajo parte de ese mismo commit; no había cambios nuevos que incorporar.
- **Commits enfocados:** `269a1a3` perfil Admin; `190125d` preferencias/seguridad; `2088255` reintento y cobertura; `37c095d` tipo de preferencias en fixture; `e4e0204` Browser QA de ajustes Admin. La documentación de cierre se registra en un commit separado.
- **Regresión frontend:** Vitest **354/354 en 64 archivos**; build de producción `build:ci` PASS; ESLint focal de las pantallas de configuración y el spec Playwright PASS.
- **Backend:** no se modificaron APIs productivas ni esquema en esta fase. El baseline completo previo sigue vigente (`backend/check.py`: 7/7 gates, pytest 549/549, Ruff, mypy 169 archivos, compileall y Alembic checks PASS). El runner E2E y sus pruebas focales pasan **7/7**, junto con Ruff.
- **Browser QA de producción:** Playwright **1/1** PASS contra API y PostgreSQL local con administrador temporal MFA. Verificó login en dos pasos (403 challenge → 200), perfil propio (PATCH 200 y persistencia en `/auth/me`), preferencia (GET 200; PATCH 503 inyectado → reintento real 200 → persistencia tras recarga), contraseña incorrecta (401) y cambio exitoso (204, cierre de sesión y protección de ruta), y ausencia de controles globales editables. Build y runner finalizaron con código 0; fixtures desechables eliminados.
- **Consola/navegador:** sin `pageerror` ni errores de consola adicionales. La lista exacta de mensajes `Failed to load resource` corresponde a las respuestas negativas deliberadas del recorrido (401/403/503), no a errores inesperados.
- **QA manual:** queda pendiente para cierre global conforme a la autorización expresa de continuar. No marcar como aceptada por el usuario.
- **Siguiente fase:** PROD-01 (67/86), retiro progresivo de mocks y cliente OpenAPI, sin convertir la QA manual pendiente en aprobada.

## ADM-S6-12 bloqueada por decisión de producto (2026-10-23)

- **Estado:** `BLOCKED_DECISION`. No se ha iniciado implementación. `main`, `origin/main` y `codex/adm-s6-12-admin-settings` parten del commit `fa9ab81`.
- **Baseline vigente en ese HEAD:** backend `backend/check.py` 7/7 puertas y 549/549 pruebas; frontend 339/339, `build:ci` y ESLint focal PASS. Corresponde al estado justo anterior a cualquier cambio de ADM-S6-12.
- **Hallazgo del gate:** `AdminSettingsScreen` mezcla cuenta propia con políticas globales de contraseña/sesión, ajustes SMTP y recordatorios, además de versión/licencia/estado de servicios. `AdminEditAccountScreen` usa `AdminDataContext` y guarda solo en memoria. No hay API/modelo para esos ajustes globales.
- **Capacidades persistidas disponibles:** `/api/v1/account` para la cuenta propia, `/account/password/change`, `/account/preferences` y `/account/mfa/*`; aplican a la identidad autenticada. No representan configuración global de SAFE.
- **Decisión pendiente del usuario:** (a) limitar ADM-S6-12 a la cuenta propia del administrador, incluyendo las capacidades personales ya soportadas y dejando lo global de solo lectura/no editable; o (b) definir cuáles ajustes globales deben persistirse y su comportamiento antes de diseñar el contrato y almacenamiento.
- **Estado de trabajo:** sin cambios de código; rama limpia creada desde `origin/main`. Se espera la respuesta a la pregunta de alcance. No avanzar ni registrar una decisión D64 hasta resolverla.

## ADM-S6-11 cerrada por agente; siguiente ADM-S6-12 (2026-10-23)

- **Estado del roadmap:** ADM-S6-11 (65/86) completada por agente y revisión independiente. Se inicia ADM-S6-12 por la instrucción vigente de continuar el roadmap. La QA manual acumulada de usuario sigue pendiente y no se declara aprobada.
- **Contrato implementado:** `GET /api/v1/admin/dashboard-metrics`, protegido por `ADMIN_ACCESS`, solo lectura y una consulta agregada. Devuelve cuatro totales actuales y doce buckets mensuales en `America/Guayaquil`; la respuesta no incluye datos personales/financieros. No requirió migración.
- **Frontend:** `/app/dashboard` consume el endpoint tipado; conserva las cuatro tarjetas, aclara que son totales actuales y reemplaza el mock solo para los KPIs/gráfico. Muestra carga, error y reintento sin fallback a cifras sembradas. La actividad reciente sigue fuera de alcance.
- **Regresión backend posterior a la implementación:** `backend/check.py` **7/7 puertas**; pytest **549/549**; Ruff check/formato, mypy (169 archivos), compileall y Alembic heads/current PASS (head `0031_admin_ops_audit_indexes`).
- **Regresión frontend:** Vitest **339/339 en 63 archivos**, `build:ci` PASS y ESLint focal PASS. Las pruebas nuevas cubren carga, cifras API, ausencia de valores mock, doce meses con cruce de año, ceros y error/reintento.
- **Browser QA:** Chrome/Playwright contra API y PostgreSQL local, usuario temporal MFA y fixtures eliminados. El E2E ADM-S6-11 focal pasó **1/1**: inyección 503, retry con GET real 200, cuatro totales, doce buckets, refresh 200 y consola/página sin errores.
- **Ejecución ampliada:** el primer intento de los 19 E2E detectó una ruta errónea en el test nuevo, corregida y verificada con el pase focal anterior. También hubo un timeout de 90 s al navegar en el E2E preexistente de administración de usuarios; no forma parte de ADM-S6-11 y no fue reproducido de forma aislada. El gate de esta fase se verificó después con el E2E focal exitoso.
- **Revisión y commits:** backend `4e39bc1` y frontend `5fe2b8e` aprobados por revisores independientes. Browser QA y actualización del roadmap se guardaron en commits enfocados adicionales. Los cambios quedaron integrados y publicados en `main`/`origin/main` en `fa9ab81`.
- **QA manual:** pendiente y acumulada para cierre global según autorización expresa previa; no cambia a aprobada por esta automatización.
- **Siguiente acción:** esperar la resolución del gate ADM-S6-12 registrado al inicio de este archivo.

## ADM-S6-10 cerrada por agente; inicio ADM-S6-11 (2026-10-23)

- **Estado del roadmap:** ADM-S6-10 (64/86) supera sus gates automáticos y de agente. Se continúa con ADM-S6-11 (65/86) por la instrucción expresa del usuario; la QA manual acumulada sigue pendiente para el cierre global y no se registra como aprobada.
- **Revisión de main:** rama de trabajo `codex/adm-s6-10-browser-qa` rebasada sobre `main` 134a34a. La fase ya tenía Browser QA con API/DB real: 18/18 escenarios, incluyendo permiso admin, step-up TOTP, resolución de incidencia, alertas derivadas, refresh y sin errores de consola/página.
- **Regresión frontend actualizada:** Vitest controlado `npm run test:run:ci` pasó **334/334 en 62 archivos**. El runner tomó dos workers y evita cargar `vite.config.ts`; el intento `--maxWorkers=1` no aplica porque contradice los mínimos/máximos configurados. `npm run build:ci` pasó; ESLint focal sobre los tres archivos modificados pasó sin diagnósticos.
- **Revisión final y endurecimiento de cobertura:** se añadió una comprobación post-recarga que espera el GET de alertas con 200 y confirma que la IP fixture conserva sus 3 intentos. El test de foco ahora retiene explícitamente el callback RAF, escribe antes de liberarlo y comprueba el valor completo. Vitest focal pasó **10/10**, ESLint focal y `git diff --check` pasaron; revisor independiente aprobó sin hallazgos materiales. El spec E2E actualizado no pudo lanzarse en este worktree porque Playwright intenta ejecutar una ruta `backend.venvScripts...python.exe` inexistente en macOS; la ejecución Browser QA previa con API/DB real sigue vigente (18/18).
- **Hallazgos corregidos:** se actualizó `LoginPage.test.tsx` al paso de verificación separado aprobado; `AdminParameterFormDialog` ahora conserva el foco del usuario si este ya entró a un campo antes del foco diferido al título. El test de obligación confirma que `ROADMAP_FRONTEND_TEST` llega íntegro a la API. La suite QR inicialmente resolvió una segunda copia de React por un symlink de desarrollo; se corrigió solo en `node_modules` ignorado del worktree, sin cambios de manifiestos.
- **Commits de reanudación:** `a8fa121` Browser QA de ADM-S6-10 (rebased); `6a10f50` gate frontend (prueba login y fix de foco compartido); `cd8e285` endurecimiento de dos regresiones revisadas. La revisión de tarea aprobó los cambios; los warnings React Router y `scrollTo` de jsdom son heredados y no bloquean.
- **QA manual:** permanece acumulada para el cierre global conforme a la instrucción de continuar; ADM-S6-10 queda marcada como completada por agente, con User QA pendiente.
- **Siguiente acción:** iniciar investigación y baseline de ADM-S6-11; no iniciar ADM-S6-12 hasta pasar los gates de la fase 65/86.

## Revisión de main y reanudación ADM-S6-10 (2026-10-10)

- **Sincronía Git:** `main`, `origin/main` y `FETCH_HEAD` coinciden en `b91c137` (`test(frontend): cubrir reintentos, errores y foco de las pantallas divididas`, 2026-10-04); se actualizó `origin/main` desde el remoto antes de comparar. El trabajo continúa aislado en `codex/adm-s6-10-browser-qa`.
- **Cambios posteriores al checkpoint del 2026-10-02:** main añadió la unificación de overlays, rutas por portal con carga diferida y extracción de formularios/pantallas grandes, además de cobertura de errores, reintentos y foco. Estos cambios no alteran los contratos API ni el siguiente gate de ADM-S6-10. El baseline anterior de frontend (271 tests/50 archivos y aviso de chunk principal) ya no describe HEAD.
- **Verificación frontend actual:** `npm run build:ci` PASS; Vitest completo: **315/323 PASS**, **8 fallos** en 4 archivos/suites fuera del alcance de ADM-S6-10. Entre las diferencias observadas, `AdminParametersScreen` recibe códigos de 1–2 caracteres frente a los valores completos esperados por tres tests; tests de administración de usuarios esperan mensajes distintos a los que muestran los formularios actuales. Se dejaron intactos por estar fuera de la fase. Las pruebas focales de las tres pantallas refactorizadas más recientes y de auditoría/alertas pasan **24/24**.
- **Ajuste de prueba de ADM-S6-10:** el test de resolución de incidencia dependía de una carrera con el foco inicial programado del drawer. Ahora espera el foco del título antes de escribir TOTP, conforme al contrato cubierto por `useOverlay`; las dos pruebas de auditoría pasan en corrida focal.
- **Browser QA headless parcial:** preview de producción con Chrome local; se recorrieron `/app/admin/incidencias-auditoria` y `/app/admin/alertas-seguridad`, incluyendo acceso protegido y redirección anónima, respuesta 503 y reintento, recargas/deep links, chunk lazy y viewport móvil. Requests observadas: auditoría **503 → 200 → 200** y alertas **200** en cada carga de portal; **sin errores de página ni consola**. Las respuestas auth/API se simularon con Playwright para poder probar la UI aislada.
- **Browser QA con API/DB real:** completado con Chrome/Playwright en un entorno PostgreSQL desechable sobre la migración 0031. Pasaron **18/18** escenarios del runner de navegador. La cobertura de ADM-S6-10 inició sesión con MFA, confirmó el primer 503 recuperable y el reintento real 200, resolvió una incidencia con step-up TOTP y verificó la alerta derivada de tres fallos de login desde una IP. Revisó recarga, rutas directas, permisos, red, foco y privacidad; no hubo errores de página ni de consola. Solo el primer GET de auditoría fue interceptado intencionalmente para producir el 503; los reintentos, mutación y alertas usaron API/DB reales. El runner confirmó la limpieza de fixtures.
- **Estado de fase:** sigue **en curso**. El gate de navegador del agente ya pasó, pero Vitest completo en HEAD mantiene **8 fallos preexistentes al alcance de esta fase** (315/323 pasan), y la QA manual del usuario sigue pendiente según el plan. No marcar ADM-S6-10 terminada ni abrir ADM-S6-11.
- **Siguiente acción segura:** entregar pasos de QA manual de ADM-S6-10 y esperar resultado del usuario; mantener anotados los 8 fallos de regresión frontend para triage antes del cierre de fase. El entorno PostgreSQL temporal se detendrá y eliminará al terminar esta verificación.

## Pausa segura intermedia ADM-S6-10 (2026-10-02)

- **Estado:** ADM-S6-10, orden 64/86, sigue en curso. Este es un checkpoint recuperable; no marcar la fase terminada ni avanzar a ADM-S6-11. El usuario pidió commit, push y pausa hasta nuevas instrucciones.
- **D05 decidido para MVP, revisable:** no se agrega una tabla de alertas. El backend deriva alertas temporales de `log_sistema`: 3 o más fallos de login consecutivos desde una IP dentro de 10 minutos; un login exitoso interrumpe la secuencia. Gravedad MEDIA para 3–9 y ALTA para 10+. No se persisten email/cuenta en el evento fallido ni se infiere cuenta o geolocalización en la alerta.
- **Backend implementado:** endpoints `GET /admin/operations-audit`, `GET /admin/security-alerts` y `POST /admin/operations-audit/incidents/{id}/resolve`; lecturas exigen `ADMIN_ACCESS`, resolución además step-up TOTP y CSRF, repetición idempotente y auditoría before/after. Incidencias, logs y auditorías salen de PostgreSQL con paginación y redacción. Fallos de credenciales/MFA se registran sin usuario, correo ni credenciales. `redact_text` cubre secretos embebidos en texto.
- **Migración:** `0031_admin_ops_audit_indexes` agrega índices para historial operativo y eventos de autenticación. El primer intento de full check descubrió que el revision ID excedía `varchar(32)`; se acortó. `safe_dev` está actualizado y `alembic current` confirma 0031 (head). En `safe_test`, upgrade desde cero y ciclo downgrade a 0030 / upgrade a 0031 pasaron; los cuatro índices existen en ambas bases.
- **Frontend implementado:** API y tipos conectados; auditoría/incidencias y alertas usan datos del backend, muestran carga/error/reintento y no caen a seeds. Resolver incidencia solicita TOTP. Alertas se comparten entre topbar y pantallas; no se inventan prioridad, asignación, cuenta ni ubicación.
- **Pruebas backend:** focal operaciones + redacción **7/7**; `backend/check.py` **7/7 puertas** y pytest **544/544**. Ruff, formato (277 archivos), mypy (168 fuentes), compileall y Alembic heads/current PASS. Queda una advertencia no bloqueante: pytest no pudo escribir `.pytest_cache` (WinError 5); la suite completó al 100% con código 0.
- **Pruebas frontend:** Vitest **271/271 en 50 archivos**, `build:ci` PASS, ESLint **0 errores / 70 avisos**. Vite conserva el aviso de chunk principal, **1,278.29 kB** sin comprimir.
- **Debug de suite:** el ID de revisión inicial de Alembic excedía `varchar(32)` y se acortó; una aserción del test de alertas asumía una tabla vacía, pero la regresión había generado cuatro fallos legítimos desde `127.0.0.1`. El test ahora comprueba las IPs de sus fixtures y excluye umbral insuficiente, éxito intermedio y ventana vencida.
- **Pendiente para reanudar:** Browser QA Playwright (happy/error path, refresh, requests y consola) y QA manual del usuario al cierre global. Chrome DevTools MCP no está disponible; usar el fallback Playwright documentado en este plan.
- **Commits:** `cff30d4` integra la UI Admin; `eb861ce` limpia el filtro por fecha; `aefbc4e` agrega API, reglas, migración y pruebas backend. Este checkpoint se guarda en el commit documental siguiente.
- **Siguiente acción segura:** hacer push de los commits a `origin/main` y detenerse por instrucción del usuario. Al reanudar, completar Browser QA de ADM-S6-10; no saltar de fase.

## Punto seguro ADM-S6-09 implementado y verificado (2026-10-02)

- **Estado:** fase 63/86 completada por automatizacion. El checkpoint esta committeado; QA manual de esta fase y anteriores se mantiene acumulada para el cierre global, segun la instruccion explicita del usuario. El goal sigue activo y continua en ADM-S6-10.
- **Decision D04:** comunicaciones y plantillas siguen como referencia de solo lectura. No hay persistencia, publicacion, renderizado dinamico ni envio desde Admin. Se reabrira cuando existan casos de uso, audiencias, ciclo de retencion/publicacion, proveedor productivo y entrega confiable (D07, PROD-09/10). No se conectan plantillas editables al correo de identidad.
- **Contrato de tutoriales:** GET requiere `ADMIN_ACCESS`; crear/editar/eliminar requieren step-up TOTP y CSRF. Schemas estrictos, actor y fechas server-owned, auditoria before/after atomica y `published_at` definido por el servidor. Audiencia `TODOS` se entrega a Empresa y Colaborador. Se admiten enlaces HTTPS directos; no hay upload hasta el pipeline de archivos PROD-04 y no se generan metricas de vistas.
- **Backend/API:** `GET/POST/PUT/DELETE /api/v1/admin/tutorials` mas lectura por ID, PostgreSQL sobre `video_tutorial`; no hizo falta migracion. No se cambio el head Alembic 0030. Se agregaron reglas para URL publica segura y errores estables, y cobertura de autorizacion, CSRF, step-up, auditoria, audiencia, estado y transaccion.
- **Frontend:** la biblioteca Admin reemplaza las semillas por la API y muestra carga/error/reintento; altas y cambios exigen TOTP. Comunicaciones/plantillas muestran explicitamente modo solo lectura. Se eliminaron conteos de visualizaciones simulados y el falso flujo de carga blob.
- **Pruebas backend:** focales **27/27**; regresion completa **537/537** (pytest llego al 100% y finalizo con codigo 0; `--collect-only` conto 537). `check.py --fast`: **4/4** puertas; Ruff, formato (273 archivos), mypy (166 fuentes) y compileall PASS.
- **Pruebas frontend:** Vitest **265/265 en 48 archivos**; `build:ci` PASS (TypeScript + build de produccion). ESLint: **0 errores / 71 avisos** en el repo. El bundle mantiene el aviso de tamano: 1,274.25 kB sin minificar por chunks despues del build.
- **Browser QA:** Playwright headless sobre build de produccion **17/17**. Incluyo recuperacion 503, CRUD/publicacion real con step-up, refresh, URL HTTP rechazada sin mutacion, D04 solo lectura y regresiones Admin/colaborador. El spec nuevo termino sin errores de pagina ni consola; el runner confirmo limpieza de fixtures descartables. Chrome DevTools MCP no estuvo disponible y se uso el fallback documentado.
- **Debug de pruebas:** dos corridas E2E intermedias detectaron aserciones incorrectas del spec (tabla ausente en estado 503 y validacion nativa que bloqueaba el submit al dejar TOTP vacio). Se corrigieron las precondiciones; corrida integral final 17/17 PASS.
- **Revision independiente:** se corrigio una normalizacion IDNA que podia convertir digitos Unicode a loopback despues de la primera comprobacion. Las mutaciones y lecturas de auditoria reemplazan valores query/fragmento de URLs de video/miniatura por `***`; las URLs funcionales siguen intactas en el catalogo. Se probaron el rechazo API con host Unicode y los JSONB persistidos de INSERT/UPDATE/DELETE. Revisor independiente confirmo las correcciones y cobertura.
- **Riesgo/alcance pendiente:** los enlaces se validan tambien en backend; Admin no solicita los recursos remotos. Carga segura de archivos y comunicaciones reales siguen diferidas a PROD-04 y D04. No hay migracion ni datos E2E residuales.
- **QA manual acumulada para el cierre global:** (1) crear/editar/publicar un tutorial real y confirmar persistencia tras refresh; (2) probar rechazo de HTTP, IP/host privado y TOTP invalido; (3) confirmar que Empresa y Colaborador ven `TODOS`; (4) confirmar que Comunicaciones/Plantillas no ofrecen controles de escritura/envio; (5) revisar auditoria y copy/diseno.
- **Siguiente fase:** `ADM-S6-10`, orden 64/86. Antes de implementarla resolver D05 con base en el esquema append-only `log_sistema`/`auditoria_cambio` y la tabla operativa `incidencia`.

## Punto seguro ADM-S5-08 implementado y verificado - 2026-10-02

- **Estado:** fase 62/86 terminada por automatizacion; QA manual de esta fase y fases previas sigue diferido al cierre global por instruccion expresa del usuario. El goal sigue activo y continua en ADM-S6-09.
- **Contrato aplicado:** catalogo Admin de escenarios/variables/resultados; GET requiere `ADMIN_ACCESS`, y cada mutacion requiere step-up TOTP y CSRF. Las escrituras usan schemas estrictos, locks por escenario, codigos/parentales inmutables y auditoria before/after dentro de la transaccion. `formula_validada` y su revision son server-owned. La publicacion es derivada por D15; una configuracion activa que deje de ser publicable se rechaza hasta desactivar el escenario.
- **Migracion/base:** `0030_simulation_rule_versions` agrega `version_formula` y `version_formula_snapshot`, positivas y server-initialized en `1`. `safe_dev` se migro de `0029_norm_param_versions` a `0030_simulation_rule_versions`. El upgrade/downgrade/upgrade se verifica en base desechable y se preservan snapshots historicos al editar reglas.
- **Backend:** `backend/check.py` **7/7 puertas**, pytest **514/514**, Ruff check/formato, mypy (164 archivos), compileall y Alembic heads/current PASS. La regresion cubre D15, formulas inseguras/referencias no soportadas, auth/rol/step-up/CSRF, atomicidad/auditoria, revision de formula y snapshots/exports historicos.
- **Frontend:** Vitest **259/259 en 46 archivos**; `build:ci` PASS (aviso conocido de chunk principal ~1,285.73 kB); ESLint **0 errores / 73 avisos heredados**. La pantalla Simulador lee/escribe el catalogo DB, reintenta errores y no cae a datos de semilla; el formulario no puede enviar `formula_validada` ni `version_formula`.
- **Browser QA:** Playwright headless sobre build/preview de produccion **16/16**; verifico el catalogo Simulador real, error 503 recuperable, reintento, revision visible, refresh, MFA y regresiones Admin/colaborador. Sin errores de pagina o consola en el spec nuevo. Chrome DevTools MCP no esta disponible; el fallback Playwright esta documentado. El runner limpio sus fixtures.
- **QA manual pendiente al cierre global:** (1) crear escenario borrador con entrada numerica y resultado valido y publicar; (2) probar que falta de entradas/resultados validos o formula/referencia invalida no permite publicar; (3) editar formula y confirmar incremento de revision, editar solo descripcion y confirmar que no incrementa; (4) intentar enviar `formula_validada`/revision manipuladas y confirmar rechazo; (5) ejecutar una simulacion, cambiar luego la formula y confirmar que historial/export conservan la revision anterior; (6) revisar auditoria, TOTP/CSRF y regresion visual/copy.
- **Commits de la fase:** `eef533e` backend/migracion/tests; `b5e6e59` portal Admin/API/Playwright. El checkpoint documental se registra en un commit separado; push a `origin/main` se intenta despues.
- **Siguiente fase:** `ADM-S6-09`, orden 63/86. Durante el kickoff de S6-09 se cerró D04 para MVP en modo revisable: contenido/comunicaciones/plantillas quedan de referencia sin persistencia ni envío. El usuario autorizó continuar el roadmap sin esperar QA manual.

## Punto seguro ADM-S4-07 implementado y verificado - 2026-10-02

- **Estado:** backend y portal admin completados con automatización; QA manual de S4-07 y fases anteriores permanece pendiente para el cierre global por instrucción del usuario. Continuar el goal en ADM-S5-08 (62/86), sin detenerse por la QA diferida.
- **Contrato:** GET agregado y CRUD de conceptos, asociaciones por cluster, magnitudes, indicadores, asociaciones y benchmarks. Mutaciones ADMIN requieren `ADMIN_ACCESS`, step-up TOTP y CSRF; referencias, fórmulas, dirección/umbrales, percentiles, fuente y muestra se verifican en servidor; `formula_validada` es server-owned y cambios/auditoría son atómicos. Una referencia usada o una fórmula activa ilegible bloquea la desactivación con conflicto.
- **Base:** no hizo falta migración; `safe_dev` y `safe_test` siguen en `0029_norm_param_versions`. Los benchmarks de ejemplo sin procedencia no se promovieron y no cambió el cálculo financiero de Empresa.
- **Backend:** `backend/check.py` **7/7 puertas**, pytest final **499/499**, Ruff check/formato, mypy (**161 archivos**), compileall y Alembic heads/current PASS. En la primera ejecución integral hubo tres fallos no reproducidos (deadlocks/locks y columna ausente en login); los casos pasaron aislados y tres suites completas posteriores pasaron (**497/497**, **498/498**, **499/499**).
- **Frontend:** Vitest **255/255 en 46 archivos**; ESLint **0 errores / 73 warnings preexistentes**; `build:ci` PASS con el warning ya existente del bundle JS (~1,284 kB).
- **Browser QA:** Playwright headless de producción **51/51**, API real, MFA, recovery desde 503, persistencia después de refresh, flujo email y regresión de Empresa/colaborador/finanzas/Marketplace. Chrome DevTools MCP no disponible; Playwright quedó como fallback. Runner eliminó fixtures temporales. El primer intento usó por error el puerto API 18000 ocupado y recibió respuestas de otro proceso; se agregó guard de puerto y test RED/GREEN. La corrida final usó 18183/15183.
- **QA manual pendiente al cierre global:** (1) crear/editar un concepto y verificar el catálogo tras refresh; (2) comprobar step-up válido y rechazo con TOTP inválido; (3) guardar un indicador con umbrales coherentes y probar la dirección MAYOR/MENOR; (4) intentar fórmula insegura, código/referencia inexistente y percentiles desordenados; (5) comprobar fuente/muestra obligatorias para benchmark y auditar cambios; (6) confirmar regresión del wizard financiero de Empresa y revisar diseño/copy.
- **Commits de S4-07:** `4a21e8b` backend/API/tests; `ca5c584` frontend/API/Playwright; `bc869b5` estabilidad de prueba UI. Este checkpoint documental se cierra en un commit separado. Push de `origin/main` se intentará si la red responde.
- **Gate siguiente:** D15 `CLOSED`, resuelto por `UE-S5-02` como estado derivado: activo + variable numérica soportada + resultado numérico validado y sin otros resultados activos inválidos. No requiere columna ni estado `PROXIMAMENTE` persistido. `ADM-S5-08` administra la configuración necesaria para que aparezcan escenarios. QA manual de UE-S5-02 sigue pendiente hasta tener configuración Admin revisada.

## Punto seguro ADM-S4-06 implementado y verificado - 2026-10-02

- **Estado:** implementación de backend/frontend completa y automatizada; QA manual queda pendiente para el cierre global por instrucción expresa del usuario. El goal del roadmap sigue activo y continúa en ADM-S4-07.
- **Migración y base:** `0029_norm_param_versions` permite versiones fechadas del mismo código sin solapamiento; downgrade comprueba duplicados antes de recrear la unicidad. `safe_dev` está en `0029_norm_param_versions`, con cero filas normativas de prueba residuales.
- **Backend:** catálogo agregado y CRUD de normas/obligaciones/reglas/parámetros con ADMIN_ACCESS, step-up TOTP y CSRF en mutaciones, auditoría transaccional, validación de fuente/formato/tipo y versionado prospectivo. Fórmulas se parsean como sintaxis, nunca se ejecutan ni se aprueban; instancias existentes quedan intactas.
- **Pruebas:** pruebas focales de esta fase 15/15; `backend/check.py` 7/7 gates y pytest 482/482; `backend/check.py --fast` 4/4. Frontend Vitest 251/251 en 46 archivos; `build:ci` PASS; ESLint 0 errores/73 avisos preexistentes; Playwright de producción 50/50. `git diff --check` PASS.
- **Browser QA:** Chrome DevTools MCP no está disponible; Playwright headless sobre preview de producción verificó recuperación desde 503 al catálogo real, refresh, mutaciones administrativas/regresiones y ausencia de errores de página. Los fixtures E2E fueron limpiados por el runner. Los helpers TOTP de dos suites se hicieron robustos al cambio de ventana.
- **Limitación conocida:** build mantiene un warning preexistente de chunk grande (~1,281 kB); ESLint mantiene 73 warnings heredados. No bloquean build ni lint.
- **QA manual pendiente para el cierre global:** (1) crear una norma con fuente HTTPS y revisar el catálogo tras refresh; (2) crear y versionar un parámetro con fecha futura, confirmar cierre de la versión anterior y auditoría; (3) comprobar rechazo de fechas pasadas/solapadas y de sintaxis de fórmula inválida; (4) confirmar que no se puede marcar una fórmula revisada desde el formulario; (5) verificar mutación con TOTP/CSRF y regresión de planes de ADM-S3-05, además de diseño/copy.
- **Final review:** self-review (no subagent tool); se revisaron migración reversible y constraint de rangos, schemas estrictos, permisos/transacción/auditoría, versión concurrente, errores recuperables de UI y alcance de las pruebas.
- **Commits de la fase:** `5998bf3` migración/downgrade; `17144b4` backend y cobertura; `0331000` portal admin/E2E. Este checkpoint documental se registra por separado.
- **Siguiente fase:** `ADM-S4-07`, orden 61/86 — indicadores, benchmarks y conceptos.

## Punto seguro ADM-S3-05 implementado y verificado - 2026-10-02

- **Estado:** backend y frontend integrados; commits locales descriptivos en `main`; QA manual pendiente para el cierre global a solicitud del usuario. Se continúa con ADM-S4-06 sin esperar intervención.
- **Contrato:** `GET/POST/PUT/DELETE /api/v1/admin/plans` y `GET /api/v1/admin/roles/permissions`; roles/permisos desde DB; mutaciones step-up TOTP + CSRF y auditoría before/after transaccional. D58 protege suscripciones activas, cambios programados y pagos pendientes. `disponible_venta` oculta nuevas ventas sin revocar entitlements ni renovaciones.
- **Backend:** CRUD agregado validado y con locks; borrado solo sin historial; ESENCIAL permanente; módulos y los cuatro límites canónicos validados. Pruebas focales **8/8**, regresión completa **467/467**; `check.py --fast` **4/4** (Ruff, formato, mypy, compileall).
- **Migración:** `0028_plan_sale_availability` agrega `plan.disponible_venta`. Upgrade/downgrade protegido verificado en DB desechable; tras confirmar `environment=local` y `current_database()=safe_dev`, el entorno local quedó aplicado en `0028_plan_sale_availability` (head).
- **Frontend admin:** catálogo/API reemplaza planes y permisos de semilla; contadores de suscripciones/pagos protegen términos contractuales; alta/edición/borrado exige step-up, CSRF y estados recuperables. Los códigos de planes configurables se aceptan también en suscripción, checkout y catálogo público; un plan nuevo no hereda beneficios de Corporativo ni rompe la vista actual.
- **Frontend QA:** `npm run build:ci` PASS (bundle JS 1,276.59 kB, warning de chunk); Vitest **245/245 en 45 archivos**; ESLint **0 errores / 74 warnings**; `git diff --check` PASS. Runner Vitest limitado a 2 workers y timeout 15 s para la suite controlada.
- **Browser QA:** DevTools MCP no está disponible; Playwright headless sobre preview de producción. En la pasada integral los **33 tests ejecutables pasaron** y **16 fueron omitidos** porque faltaban credenciales/fixtures locales; no quedaron fallos. La suite verificó catálogo real, login/verificación de email, planes/suscripciones, pagos, finanzas, marketplace y obligaciones. Se repitieron y pasaron los casos de catálogo y correo tras la migración.
- **Limitación del runner:** Playwright mostró resultado de los 49 casos, incluido el último, pero mantuvo vivo el proceso/servidores Windows sin escribir resumen ni salir; se interrumpió tras guardar los resultados. El modo `vite dev` sigue bloqueado por acceso sandbox a `../../..`; se usó correctamente preview de producción.
- **Hallazgo y corrección:** el primer E2E real del catálogo recibió 500 porque `safe_dev` seguía en 0027. Se confirmó que era DB local, se aplicó la migración aditiva a 0028 y los tests de catálogo y planes pasaron al repetirlos. Un fallo de login en una primera pasada de email verification no se reprodujo en dos repeticiones posteriores.
- **QA manual pendiente al cierre global:** administrar un plan de prueba con step-up válido/inválido; confirmar contrato bloqueado con historial y disponibilidad de venta editable; ocultar y comprobar renovación existente/nuevo cambio bloqueado; revisar roles DB-backed; alta de un plan con límites válidos y rechazo de inválidos; probar catálogo, checkout y suscripción con código nuevo; revisar refresh, errores recuperables y diseño/copy; repetir regresión de ADM-S6-04.
- **Siguiente fase:** `ADM-S4-06`, orden 60/86 — normativa, obligaciones y parámetros.

## Investigación inicial ADM-S4-06 (superada) - 2026-10-02

- **Baseline:** backend `check.py` PASS 7/7, pytest 467/467, Alembic current/head 0028. Se aisló pytest en `.pytest-adm-s4-06-baseline-check` para evitar que el cleanup toque temporales protegidos de AppData. Frontend de HEAD: build:ci PASS, Vitest 245/245, ESLint 0 errores/74 warnings; Playwright preview producción 33 pasó y 16 omitidos por fixtures/credenciales ausentes.
- **Dependencias:** ADM-S2-01 y UE-S4-08 implementadas por agente; QA manual queda pospuesta al cierre global por instrucción del usuario.
- **Comportamiento actual:** la pestaña Tributarios de `AdminParametersScreen` lee obligaciones, reglas, normas, parámetros y auditoría desde seed local. La DB local segura `safe_dev` está en 0028, con cinco obligaciones sembradas y cero normas, reglas, parámetros o instancias generadas.
- **Hallazgo estructural:** `parametro_normativo_codigo_key UNIQUE(codigo)` impide guardar más de una versión aunque el evaluador selecciona parámetros por fecha. Migración planeada para permitir versiones con el mismo código y excluir solapamientos de rangos activos.
- **Decisión D59:** el usuario autorizó resolver la vigencia hacia adelante sin pedir intervención. Versiones efectivas no se editan retroactivamente; la nueva versión empieza después de CURRENT_DATE y cierra la anterior el día previo; auditoría captura cierre e inserción en la misma transacción. Instancias generadas no se reescriben. La sintaxis de fórmula se valida sin ejecutarla; D02 sigue siendo revisión experta antes de producción.
- **Siguiente:** TDD de migración, catálogo y mutaciones ADMIN; después integrar exclusivamente el área Tributarios sin quitar los mocks de Indicadores, Simulador u Otros catálogos.

## Investigación inicial ADM-S3-05 (supersedida) - 2026-10-02

- **Inicio seguro:** HEAD era 02c0f3d y el arbol estaba limpio. Aun no cambia codigo de producto; D58 y la investigacion se registran en un commit documental separado.
- **Baseline antes del codigo:** backend check.py PASS, 458/458 y 7/7 controles. Frontend build:ci PASS; ESLint 0 errores/75 avisos; Vitest 43/43 archivos, 233/233 con 2 workers/timeout 15 s; Playwright produccion previo 47/47. La corrida default paralela fallo por timeouts, pero la suite controlada completa paso. `npm run build` se intento dos veces y Vite no pudo cargar vite.config.ts porque el sandbox denego acceso a ../../..; build:ci valida TypeScript y produccion sin cargar ese archivo. Alembic actual/head 0027.
- **Comportamiento actual:** entitlements leen el precio, modulos y limites del plan actual; checkout de renovacion toma el precio actual de ese plan. Editar esos campos in-place cambia beneficios y el siguiente cobro sin fecha efectiva versionada ni snapshot.
- **D58 resuelta por autorizacion explicita del usuario:** proteger suscripciones vigentes, cambios programados hacia un plan y pagos pendientes de cambios contractuales. Separar disponibilidad para nuevas ventas del estado que concede entitlements. Ocultar un plan preserva renovaciones y cambios ya programados. La politica completa esta en 14_DECISIONS_GATES.md.
- **Direccion tecnica:** gestion agregada de planes/modulos/limites con validacion server-side, auditoria before/after y step-up + CSRF; permisos por rol se leen del catalogo DB y siguen de solo lectura. Se necesita una migracion aditiva para plan.disponible_venta; los snapshots de precio de pagos existentes no cambian.
- **Contrato acordado:** agregado `GET/POST /admin/plans`, `PUT/DELETE /admin/plans/{id}` y `GET /admin/roles/permissions`; mutaciones con step-up + CSRF, auditoria transaccional y proteccion D58, incluso para cambios programados que apunten al plan.
- **TDD RED confirmado:** 8 pruebas API y 1 de migracion fallaron inicialmente por rutas/columna ausentes; la migracion y las 8 pruebas focales ahora pasan.
- **Backend ADM-S3-05 implementado:** `GET/POST/PUT/DELETE /admin/plans`, permisos de rol DB-backed, auditoria de agregado y protecciones D58. Pruebas bloquean cambios contractuales por suscripciones vigentes, cambio programado o pago pendiente; eliminacion exige ausencia total de historial y ESENCIAL es permanente.
- **Disponibilidad verificada:** la columna `disponible_venta` controla catalogo publico, trials y nuevos cambios. Cambios existentes y renovaciones siguen funcionando aunque se oculte el plan; el checkout bloquea el plan mientras registra el pago pendiente.
- **Regresion backend:** 467 pruebas pasan; `check.py --fast` 4/4 (Ruff, formato, mypy y compileall). Head Alembic `0028_plan_sale_availability`; la base principal configurada sigue en `0027_admin_step_up`, mientras DB desechables validan upgrade/downgrade/upgrade. Aplicar migracion al entorno de desarrollo antes de usar su API.
- **Siguiente:** integrar AdminPlansScreen/Dialog con estos endpoints, eliminar semilla/hardcode, cubrir servicio y UI, y ejecutar regresion frontend + navegador.

## Punto seguro ADM-S6-04 implementado y verificado - 2026-10-02

- **Estado:** verificación automatizada completada; QA manual del usuario pendiente. Este checkpoint es local y seguro para retomar el roadmap.
- **Contrato:** la lista ADMIN expone active_appointments, contado desde citas PROGRAMADA o CONFIRMADA cuya hora de fin sigue vigente. Citas canceladas, completadas o vencidas no se cuentan. La suspensión conserva las citas y el perfil profesional; la consulta pública ya excluye cuentas que no están ACTIVO, y la reactivación restablece la visibilidad cuando el resto del perfil es publicable. Se reutiliza la revocación de sesiones existente. No se agregó migración.
- **Backend:** check.py 7/7 puertas, 458/458 tests; Ruff check/formato, mypy (153 archivos), compileall y Alembic head/current PASS. La migración actual permanece en 0027_admin_step_up.
- **Frontend:** Vitest 233/233 en 43 archivos; ESLint 0 errores / 75 avisos existentes; build:ci PASS. Persiste la advertencia de chunk principal (~1,271 kB).
- **Browser QA:** Playwright de producción 47/47. El flujo ADMIN mostró 1 cita confirmada vigente, completó suspensión/reactivación con TOTP y refresco; no hubo errores de página. Chrome DevTools MCP no está disponible, así que se documenta Playwright headless como fallback. El runner limpió sus fixtures desechables.
- **Cobertura nueva:** test de integración confirma conteo de programada/confirmada e ignora cancelada/completada/vencida; el ciclo real confirma perfil oculto en búsqueda y ficha durante suspensión, cita preservada y visibilidad restaurada al reactivar. Vitest verifica aviso con y sin citas. git diff --check PASS.
- **Commits ADM-S6-04:** 479035d backend/reglas y pruebas; 11961b6 contrato UI, aviso y Playwright. No se hizo push.
- **QA manual pendiente:** (1) abrir Administración > Colaboradores y confirmar el conteo; (2) suspender a alguien con citas vigentes y verificar el aviso; (3) enviar TOTP inválido y confirmar que no cambia estado; (4) suspender con TOTP válido y comprobar que el perfil no aparece en Marketplace, la sesión queda revocada y la cita sigue confirmada; (5) reactivar y comprobar que requiere iniciar sesión otra vez y vuelve a ser visible si el perfil cumple los otros requisitos; (6) repetir con cero citas y revisar que el mensaje no invente reservas; (7) revisar diseño/copy y que empresa, finanzas y expediente no sean editables desde esta pantalla.
- **Siguiente fase autorizada:** ADM-S3-05, orden 59/86. La instrucción del usuario autoriza seguir sin esperar la QA manual; esta queda pendiente para el cierre de roadmap.

## Punto seguro ADM-S6-03 completado - 2026-10-02

- **Estado:** fase implementada y verificada por automatización; QA manual del usuario pendiente. Los commits locales están en `main`; no se hizo push. Este es el checkpoint desde el que otra persona puede retomar sin fixtures E2E.
- **Contrato aplicado:** revisión de credenciales sigue siendo humana. SAFE registra evidencia breve al aprobar, actor, instante y estado en la auditoría existente; el rechazo exige motivo y `EN_REVISION` no crea acceso. La lista/detalle son proyecciones ADMIN; no filtran storage keys ni URL privadas. Adjuntos solo salen por rutas autenticadas con MFA, `ADMIN_ACCESS`, `private, no-store`, `nosniff` y descarga `attachment`.
- **Lifecycle:** aprobación transaccional reutiliza `review_professional_application`, crea usuario y colaborador `INACTIVO`, guarda token de activación de un uso y lo envía por el adapter existente; nunca devuelve el token. Fallo de correo revierte estado, usuario y auditoría. No se agregó migración.
- **Backend:** `check.py` **7/7 puertas**, **457/457 tests**; Ruff check/formato, mypy (**153 archivos**), compileall y Alembic PASS. `safe_dev` y `safe_test` permanecen en `0027_admin_step_up`.
- **Frontend:** Vitest **232/232 en 43 archivos**, ESLint **0 errores / 75 warnings restantes**, `build:ci` PASS. Los componentes nuevos no agregan warnings. Persiste la advertencia existente de chunk principal (~1,270 kB).
- **Browser QA:** Playwright de producción con API real **47/47**. Incluye revisión/descarga de los dos adjuntos, step-up, auditoría y aprobación; también regresión completa de autenticación, colaborador, empresa, finanzas, marketplace, pagos, suscripciones y tutoriales. El spec de email verification ahora toma `SAFE_EMAIL_SINK_DIR`, que el runner configura en una carpeta desechable. DevTools MCP no está disponible; Playwright headless es el fallback.
- **Fixtures/DB:** storage y correo E2E se aislaron en un directorio temporal; el runner los eliminó. Consulta de `safe_dev` tras el E2E: **0** usuarios de prueba y **0** postulaciones de prueba; DB en `0027_admin_step_up`.
- **Hallazgos corregidos durante validación:** el build encontró el tipo de ReactNode del diálogo; Playwright encontró colisión de TOTP entre dos pruebas y un selector `role=status` ambiguo; la suite completa detectó el path fijo del email sink. Se corrigieron y la repetición completa quedó verde.
- **Commits ADM-S6-03:** `22e3a97` backend/reglas/API; `ec956c8` integración del portal; `50a9e6d` runner y Playwright. Commits locales descriptivos; no push.
- **QA manual pendiente para cierre global:** (1) buscar/filtrar/paginar postulaciones; (2) abrir expediente y descargar CV/credencial como ADMIN con MFA; (3) confirmar credencial en fuente externa, documentar evidencia y aprobar; (4) comprobar que la cuenta no accede hasta activar y que el enlace no se reutiliza; (5) rechazar con motivo y confirmar que no aparece cuenta; (6) probar TOTP vencido/incorrecto y error temporal sin perder el formulario; (7) repetir gestión de usuarios ADM-S2-02 y revisar diseño/copy.
- **Siguiente fase autorizada:** `ADM-S6-04`, orden 58/86 — gestión de colaboradores. La plantilla de fase indica STOP tras QA; el usuario autorizó expresamente continuar el roadmap sin intervención. Se conserva QA manual pendiente y se continúa desde este checkpoint seguro.

## Cierre de revision de codigo ADM-S2-01 - 2026-10-02

- Se corrigieron los cuatro hallazgos del review: login TOTP ADMIN inicia el step-up de cinco minutos; cuentas ADMIN sin MFA quedan limitadas a `/auth/me`, logout y enrolamiento propio incluso en APIs autenticadas compartidas; la pantalla de permiso denegado permite cerrar sesion; `0027_admin_step_up` rechaza un `ADMIN_ACCESS` preexistente sin modificarlo.
- Verificacion fresca: backend `check.py` **7/7 puertas**, **445/445 tests**, Ruff check/formato, mypy (149 archivos), compileall y Alembic head/current `0027_admin_step_up`; frontend Vitest **221/221 en 42 archivos**, ESLint **0 errores / 77 warnings existentes**, `build:ci` PASS; Playwright de produccion con API real **13/13**. `git diff --check` PASS. Los fixtures E2E se limpiaron.
- Un primer gate completo encontro que la expectativa `COLLABORATOR_REQUIRED` usaba un ADMIN sin MFA. Se ajusto el fixture al rol real `EMPRESA` y se completo su limpieza de pagos/suscripciones; la prueba de rol y la suite final pasan.
- Chrome DevTools MCP no esta disponible; Playwright headless en produccion fue el fallback documentado. Se conserva el warning conocido de chunk JS de ~1,280 kB y los 77 warnings preexistentes del linter.
- QA manual del usuario sigue pendiente y no se declara aprobada. No se hizo push.
- Punto seguro: ADM-S2-01 queda cerrado tras este fix pass; siguiente fase autorizada: `ADM-S2-02`, gestion de usuarios y empresas.

## Punto seguro - ADM-S2-02 completada - 2026-10-02

- **Estado:** trabajo automatizado del agente terminado; QA manual del usuario pendiente y no aprobada. La rama `main` conserva commits locales sin push; `safe_dev` sigue en `0027_admin_step_up`, sin migración para esta fase.
- **Contrato:** listados paginados de usuarios, empresas y colaboradores; escritura solo `ACTIVO <-> SUSPENDIDO` para cuentas no ADMIN. Suspender revoca sesiones en la misma transacción; reactivar no restaura sesiones. Se exigen ADMIN MFA, `ADMIN_ACCESS`, CSRF, step-up reciente y auditoría before/after atómica. Finanzas y secretos no forman parte de DTOs/payloads mutables; empresa queda de solo lectura. Revisión de postulaciones queda para ADM-S6-03.
- **Endpoints:** `GET /api/v1/admin/management/users`, `/companies`, `/collaborators`; `PATCH /api/v1/admin/management/users/{user_id}/state`.
- **Revisión independiente:** detectó que la búsqueda de usuarios no encontraba el nombre completo. Se añadió el caso `Ada Lovelace`, se confirmó primero el fallo (`total=0`) y se corrigió tanto la consulta paginada como su `COUNT`.
- **Backend:** `check.py` 7/7; pytest **450/450**; Ruff, formato, mypy (151 archivos), compileall y Alembic heads/current PASS en `0027_admin_step_up`. Tests de integración de esta fase **5/5**. Para evitar la ACL del temporal global se usó `PYTEST_ADDOPTS='-p no:cacheprovider --basetemp=./.pytest-adm-s2-02-review-full-check'` desde `backend/`.
- **Frontend:** Vitest **228/228 en 43 archivos**, ESLint **0 errores / 76 warnings preexistentes**, `build:ci` PASS con aviso conocido de chunk JS grande (~1,260 kB).
- **Browser QA:** runner Playwright de producción con API real **14/14**; cubre listados, suspensión/reactivación, refresh, deep link y recuperación de error; fixtures temporales limpiados y sin errores de página en el flujo nuevo. Chrome DevTools MCP no está disponible; se usó el fallback headless documentado.
- **QA manual pendiente:** (1) revisar empresas y colaboradores y paginar/buscar; (2) suspender una cuenta no ADMIN, refrescar e intentar usar la sesión revocada; (3) reactivar y confirmar que requiere un login nuevo; (4) verificar que el detalle no ofrece edición de empresa/finanzas ni borrado; (5) revisar error recuperable, diseño y copy.
- **Commits:** backend y cobertura focal, integración de portal/E2E, y checkpoint documental se guardan en commits separados inmediatamente después de esta actualización. No se hizo push.
- **Siguiente fase autorizada:** `ADM-S6-03`, orden 57/86 — revisión y aprobación de postulaciones. Registrar evidencia/estado; no automatizar la verificación profesional humana.

## Checkpoint 2026-10-02 - ADM-S2-01 implementada y verificada

- **Estado:** verificacion automatizada del agente completada. QA manual se conserva pendiente para el cierre global; no se presenta como aprobacion visual del usuario.
- **Autorizacion backend:** `/api/v1/admin/me/authorization` devuelve permisos efectivos de la sesion ADMIN con MFA; `POST /api/v1/admin/step-up` valida un TOTP no repetido y extiende la ventana ligada a la sesion. Rol, MFA y permisos activos se vuelven a consultar en cada request. Cinco fallos bloquean step-up por 15 minutos.
- **MFA y UI:** ADMIN sin MFA solo puede consultar su sesion y enrolar MFA propio; las rutas administrativas fuerzan Configuracion. La pantalla ADMIN reutiliza setup/enable TOTP, no expone baja de MFA ni simula una politica global. LOGIN MFA y setup API quedan integrados.
- **Migracion:** `0027_admin_step_up` anade el estado temporal a `sesion`, siembra `ADMIN_ACCESS` y lo vincula al rol ADMIN activo. La base local `safe_dev` esta en `0027_admin_step_up`; pruebas de migracion verifican catalogo y reversibilidad.
- **Fallo de integracion corregido:** el primer E2E revelo que `PortalLayout` requiere `PortalDataContext`, que no se montaba para ADMIN. La traza capturo `usePortalData debe usarse dentro de <PortalDataProvider>` y pantalla en blanco; el branch ADMIN ahora monta `PortalDataProvider` alrededor del guard y `AdminDataBoundary`.
- **Pruebas finales:** backend `check.py` **7/7 gates**, pytest **443/443**, Ruff, formato, mypy (149 archivos), compileall, Alembic heads/current PASS. Frontend Vitest **220/220 en 42 archivos**, ESLint **0 errores / 77 avisos existentes**, `build:ci` PASS con aviso conocido de chunk ~1,280 kB. Playwright de produccion con API real **13/13** (incluye setup TOTP, reto login MFA, permisos ADMIN, bloqueo de baja MFA y regresion colaborador). Fixtures desechables limpiados.
- **Browser QA:** Chrome DevTools MCP no esta disponible en este entorno; se uso Playwright headless como fallback documentado. Consola sin errores de pagina en el flujo ADMIN y endpoints/estados esperados comprobados por E2E/API.
- **Rulings:** D13 y D57 siguen vigentes. TOTP es el MFA MVP y no ofrece resistencia al phishing; WebAuthn/passkeys es gate antes de privilegios en produccion. No se agrega bypass de recuperacion.
- **QA manual acumulada:** iniciar como ADMIN sin MFA y abrir URL admin directa; enrolar app TOTP y confirmar re-login requerido; confirmar `ADMIN_ACCESS`; revisar Configuracion con MFA activa y ausencia de baja; probar que cuenta no ADMIN y flujos de colaborador siguen igual; revisar diseno/copy.
- **Commits de ADM-S2-01:** `089dd32`, `8c4eaf6`, `4c152bb`, `34f25e7` (backend); `c4a1faf` (portal/UI); `abe3006` (browser E2E/runner). El checkpoint documental se guarda por separado. No se hizo push.
- **Siguiente fase:** `ADM-S2-02`, orden 56/86, gestion de usuarios y empresas.

## Registro de inicio 2026-10-02 - ADM-S2-01

- **Punto de entrada seguro:** COL-S6-12 quedó en `f03fe7b`; `main` estaba limpio antes de abrir esta fase. El intento de publicar los 40 commits locales en `origin/main` fue rechazado por auto-review; no se hizo push.
- **Baseline inmediato heredado de COL-S6-12:** backend 7/7 puertas y 434/434 tests; frontend 211/211, lint 0 errores/77 avisos, build de producción PASS; Playwright producción/API real 44/44. Este baseline es previo a cambios de ADM-S2-01.
- **Contexto actual:** `/auth/me` ya devuelve permisos por `rol_permiso`, pero el repo no tiene un helper común de autorización ADMIN ni un catálogo de permisos sembrado; las rutas Admin de React solo filtran por rol y su MFA global es mock. MFA TOTP y antireplay ya existen para login y cuenta.
- **Ruling D13:** MFA TOTP obligatorio para obtener permisos ADMIN; cuenta sin MFA solo puede enrolarse; permisos se validan server-side por código en cada request; MFA ADMIN no se desactiva con endpoint común. Acciones sensibles usan step-up reciente de 5 min, ligado a sesión y antireplay; 5 códigos inválidos bloquean step-up 15 min. WebAuthn/passkeys se conserva como gate de producción privilegiada.
- **Ruling D57:** implementar permiso base `ADMIN_ACCESS` ahora; permisos específicos se añaden junto a cada módulo Admin futuro. El paso de configuración MFA queda accesible con la misma sesión del enrolamiento y las demás rutas admin se redirigen/deniegan.
- **Fuentes:** guía vigente de [OWASP MFA](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html), [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) y [NIST SP 800-63-4 DIRM](https://pages.nist.gov/800-63-4/sp800-63/dirm/). El MVP TOTP no ofrece resistencia al phishing ni se declara conforme a NIST.
- **Acciones que estaban pendientes al inicio y ya se completaron:** tests de permisos/MFA/step-up, migracion del catalogo y estado de step-up por sesion, API/dependencias, UI ADMIN, pruebas completas y cierre de browser QA automatizado.

## Checkpoint 2026-10-02 - COL-S6-12 perfil publico y privacidad

- **Estado:** fase implementada, validaciones automatizadas y revisión independiente terminadas. Se mantiene el QA manual acumulado pendiente; la autorización expresa de continuar permite abrir ADM-S2-01 sin presentar ese QA como aprobación manual.
- **Contrato publico:** D44: CV solo expone URL cuando `cv_visible=true`; nunca se publican archivo de credencial, numero de licencia ni entidad emisora. La foto de perfil solo se serializa con URL HTTPS absoluta; se descartan claves internas, rutas relativas y el sentinel `private-asset://`. No hubo migración; Alembic continúa en `0026_col_notif_prefs`.
- **Backend:** la ficha pública valida URL absoluta HTTPS de CV/foto, host presente y ausencia de credenciales embebidas. La prueba de integración conserva una URL externa válida y demuestra que locators internos de CV y foto quedan fuera del JSON. También verifica snapshot de campos sensibles, CV invisible y perfil suspendido oculto.
- **Frontend:** los documentos públicos rechazan rutas relativas, protocolos inseguros o inválidos y permiten HTTPS/blob válidos. La vista previa no ofrece credenciales; cuando el CV está marcado público pero no hay enlace seguro, muestra un estado claro. El E2E de Marketplace fuerza locator privado, recarga, verifica que no se convierte en enlace y vuelve a comprobar el URL HTTPS.
- **Pruebas:** backend `check.py` 7/7 puertas y pytest 434/434 (temporal dedicado dentro de `backend/`); Vitest 211/211 en 38 archivos; ESLint 0 errores y 77 avisos existentes; `build:ci` PASS con aviso conocido de bundle principal de ~1,278 kB; Playwright de producción con API real 44/44. Chrome DevTools MCP no disponible; se usó el runner Playwright documentado.
- **Revisión independiente:** el primer pase encontró posible fuga de locator de foto. Se reprodujo en rojo, se corrigió con proyección HTTPS y prueba de integración, y el segundo pase no encontró hallazgos. `git diff --check` queda registrado al cierre.
- **Ruling:** las claves privadas de foto también se omiten en el perfil público porque D50 mantiene uploads privados y los datos actuales no definen un consentimiento separado para publicar un locator; URLs absolutas HTTPS siguen siendo aptas para fotos públicas. Riesgo residual si existen URLs heredadas HTTP: dejan de exponerse hasta migrarlas a HTTPS.
- **QA manual acumulada de COL-S6-12:** validar un perfil Empresa con CV público HTTPS, perfil con `cv_visible=false`, perfil visible sin locator seguro, foto pública HTTPS y cuenta suspendida/no visible; confirmar que licencia, emisor, credencial y claves internas nunca aparecen; revisar preview, refresh y copy.
- **Commits COL-S6-12:** `1fa6328` backend/API; `29ed97b` UI y tests unitarios; `a064366` cobertura E2E. Este checkpoint se guarda en commit documental aparte; no se hizo push.
- **Siguiente fase:** ADM-S2-01, orden 55/86, autorización server-side y step-up admin. D13 permanece pendiente de ruling autónomo antes de tocar autorización/MFA.

## Checkpoint 2026-10-02 - COL-S6-10 implementada y verificada

- **Contrato API:** `GET /api/v1/collaborators/me/dashboard` deriva perfil y permisos de la sesión. Un agregado SQL acotado entrega KPIs, serie semanal, calificación publicada y una solicitud reciente con proyección segura; no incluye contacto ni descripción privada de la empresa. No hubo migración; Alembic head/current permanece en `0026_col_notif_prefs`.
- **Métricas y zona horaria:** se preservaron las reglas visibles de `calculo.ts`. Los límites mensual/semanal usan la zona IANA del perfil del colaborador; las métricas incluyen solicitudes pendientes, citas del mes, servicios completados históricos, reseñas públicas, horas/servicios mensuales, tiempo medio de respuesta y tasa de aceptación. Los periodos sin base de comparación devuelven variación nula.
- **Frontend:** el dashboard carga KPIs, solicitud reciente y rendimiento desde el endpoint propio, muestra carga/error/reintento y no mezcla información de otro perfil; disponibilidad continúa leyendo el perfil autenticado. El hook limpia estados al cambiar sesión.
- **Pruebas backend:** `check.py` 7/7 puertas; pytest **432/432**; Ruff check/formato, mypy, compileall y Alembic heads/current PASS. Tests cubren límites locales de mes, datos vacíos, presupuesto de consultas, autenticación/rol/ownership, privacidad de la proyección y aislamiento frente a solicitudes/citas/reseñas de un segundo colaborador.
- **Pruebas frontend:** Vitest **195/195**; ESLint 0 errores / 77 avisos preexistentes; `build:ci` PASS con aviso conocido de bundle principal de ~1,279 kB.
- **Browser QA:** Playwright focal sobre build de producción **12/12**; regresión de toda la app **43/43**, repetida tras el fix de fecha local. Se verificaron 503 recuperable/reintento, privacidad, refresh, requests/responses y ausencia de errores de página; fixtures temporales se limpiaron. Chrome DevTools MCP no disponible; Playwright headless fue el fallback documentado.
- **Revisión independiente:** el único hallazgo fue una fecha reciente que podía reflejar UTC. La prueba de frontera falló primero, se corrigió el formateo con `zona_horaria` del perfil y la prueba pasó; quedó en `90db9d1`.
- **QA manual:** pendiente para el cierre global por instrucción explícita de continuar; `✅†` representa autorización de avance, no aceptación manual. Pasos acumulados: revisar el dashboard con y sin reseñas/solicitudes; confirmar que periodos locales y variaciones coinciden con los datos; cambiar sesión/perfil y comprobar que no quedan datos previos; forzar error y reintentar; inspeccionar que solicitudes recientes no revelan RUC/contacto/datos internos; revisar diseño/copy y repetir la regresión de notificaciones COL-S6-09.
- **Commits COL-S6-10:** `cc92da1` agregado/API; `9cbf7db` pruebas backend y runner; `97fb454` integración frontend y Vitest; `56b0b26` Playwright; `90db9d1` fix de fecha local y regresión. El checkpoint documental se guarda aparte. No hacer push.
- **Siguiente fase:** COL-S3-11 — tutoriales y configuración colaborador. Las dependencias COL-S2-03 y UE-S3-05 constan terminadas por agente; su QA manual permanece acumulada para el cierre global.

## COL-S3-11 completada por el agente - tutoriales y configuraci?n colaborador

- **Estado:** implementaci?n, validaci?n y revisi?n independiente terminadas. Los dos hallazgos del revisor quedaron corregidos; no encontr? regresiones en el segundo pase. QA manual se conserva pendiente para el cierre global por autorizaci?n expl?cita del usuario.
- **Contrato:** `GET /api/v1/collaborators/me/tutorials` usa la sesi?n y exige un perfil colaborador activo/aprobado. Devuelve solo publicaciones `PUBLICADO` para `COLABORADOR`/`TODOS`, ordenadas y limitadas a 200; no incluye estado interno, progreso ni URL de video vac?a. No hubo migraci?n; Alembic permanece en `0026_col_notif_prefs`.
- **Frontend:** tutoriales reutiliza cuadr?cula, categor?as, b?squeda y modal con error/reintento. Modo guiado persiste v?a `/account/preferences`; cambio de contrase?a usa `/account/password/change`, requiere 12 caracteres y cierra sesi?n al ?xito; el error del servidor se anuncia con `role=alert`. MFA utiliza setup/enable/disable TOTP y fuerza un nuevo login. Tema contin?a local. Exportaci?n/baja siguen deshabilitadas hasta PROD-13. Notificaciones conservan los endpoints de COL-S6-09.
- **Rulings:** `TODOS` es visible al colaborador conforme al enum existente; export/delete quedan diferidos a PROD-13; sin cambio de esquema.
- **Backend:** `check.py` repetido: **7/7 gates**, pytest **434/434**, Ruff check/formato, mypy (145 archivos), compileall y Alembic heads/current PASS. Los tests focales API nuevos pasaron **2/2**. pytest us? un basetemp dedicado dentro de `backend/`.
- **Frontend:** Vitest **207/207 en 36 archivos**; ESLint **0 errores / 77 avisos** de la l?nea base; `build:ci` PASS, con aviso conocido de bundle principal (~1,280 kB).
- **Browser QA:** Playwright de producci?n con API real **44/44**, fixtures desechables limpiados. Este recorrido cubri? 503/reintento, inclusi?n de `TODOS`, exclusi?n de Empresa/borrador, tutorial sin video, modo guiado y refresh, rechazo de contrase?a incorrecta sin logout, setup MFA, reto MFA en login, ingreso con TOTP, baja de MFA y login final sin segundo factor. Chrome DevTools MCP no estaba disponible; Playwright headless fue el fallback documentado.
- **Revisi?n independiente:** ambos hallazgos P2 anteriores resueltos; no quedaron hallazgos nuevos en la revisi?n de solo lectura. `git diff --check` PASS.
- **QA manual acumulada de esta fase:** iniciar sesi?n Colaborador; buscar/filtrar tutorial propio y `TODOS`, confirmar que Empresa/borrador no aparece, probar video sin URL y refresh; cambiar modo guiado y validar persistencia; comprobar error de password incorrecto, cambiar password con credencial propia y volver a iniciar sesi?n; configurar y desactivar MFA con app TOTP; confirmar que exportar/eliminar siguen inactivos hasta PROD-13; revisar tema, copy y regresi?n de notificaciones COL-S6-09.
- **Commits locales COL-S3-11:** `f884a82` backend/cat?logo; `f6b1b12` integraci?n frontend y pruebas unitarias; `1fe54ae` fixture y E2E. Documentaci?n se registra en commit separado. No se hizo push.
- **Siguiente fase:** COL-S6-12, orden 54/86. El alcance de publicaci?n est? resuelto por D44: CV solo expone su URL con `cv_visible=true`; licencia, emisor y archivo de credencial nunca se exponen en la ficha Empresa. D50 mantiene almacenamiento privado y lectura controlada como requisitos; D11 retenci?n contin?a siendo gate legal fuera de esta decisi?n. Revisar implementaci?n, DTOs y pruebas actuales contra ese contrato, sin reabrir lo ya decidido.

## Historial COL-S6-09

- Preferencias server-side por categoría, inbox privado propio, estado de lectura y entrega inmediata local/test. Migración `0026_collaborator_notification_preferences`; `safe_dev` y `safe_test` quedaron en `0026_col_notif_prefs`.
- Contrato: `GET/PATCH /api/v1/collaborators/me/notification-preferences[/{category}]`, `GET /api/v1/collaborators/me/notifications?limit=50` y `PATCH /api/v1/collaborators/me/notifications/{id}/read`. El colaborador se obtiene de la sesión; el inbox limita resultados a 100 y la lectura ajena devuelve 404.
- Pago de solicitud aprobado crea `NEW_REQUEST` una sola vez; reseña publicada crea `NEW_REVIEW`. Correo inmediato respeta `correo_activo` y se intenta después del commit usando el adapter local/test. Frecuencias diaria/semanal/mensual se persisten; su despacho programado queda para PROD-09/PROD-10. No hay proveedor productivo (D07 abierto); recordatorios, cancelaciones y novedades esperan productores de sus fases fuente.
- La migración verificó upgrade/downgrade/re-upgrade y constraints. Backend `check.py` 7/7, pytest 426/426; Vitest 189/189; ESLint 0 errores / 77 warnings; `build:ci` PASS; Playwright producción 42/42.
- La revisión corrigió actualización concurrente de categorías en UI y sincronización del estado leído entre campana e historial. El historial aún no pagina ni avisa cuando muestra solo los registros recientes; queda para una fase posterior.
- QA manual de S6-09 queda pendiente para el cierre global; los resultados automatizados no representan aprobación del usuario.
- Commits locales: `b1153b9`, `5b0a279`, `885658f`, `819bbf2`, `f11b55c`. No se hizo push.

## Historial resumido hasta COL-S6-08

- COL-S6-06 quedo implementada y verificada. D54 define agenda recurrente en hora local de la zona IANA del colaborador; horas exactas `HH:mm`; intervalos semiabiertos; sin cruce de medianoche; bloques adyacentes permitidos y cualquier solapamiento prohibido entre modalidades. La modalidad heredada `NULL` sigue siendo comodin. Las citas existentes conservan sus snapshots UTC.
- **Backend COL-S6-06:** GET/PATCH del perfil propio incluye agenda y `disponibilidad_version`. El PATCH valida zona, modalidad, propiedad de IDs y rangos, y actualiza perfil/agendas en una transaccion bajo lock. Version obsoleta distinta da 409; reintento identico es no-op. Migracion `0024_collaborator_availability` agrega versionado, preflight contra solapamientos y exclusion GiST diferida; downgrade conserva filas de agenda.
- **Frontend:** disponibilidad persistida en edicion, perfil, vista previa y dashboard. El editor valida formato, modalidad y overlap; conserva modalidad heredada nula. Se corrigio un caso de fila historica incompatible al guardar un campo personal, con regresion observada RED->GREEN.
- **Pruebas COL-S6-06:** `backend/check.py` **7/7 puertas**, pytest **394/394**; Ruff check/formato, mypy, compileall y Alembic heads/current PASS. Vitest **163/163 en 25 archivos**, `npm run build:ci` PASS, ESLint **0 errores / 77 avisos preexistentes**. Playwright produccion **39/39**, sin skips; disponibilidad, auth, perfil, servicios y regresion previa.
- **Migracion/fixtures:** downgrade/upgrade conserva filas; prueba nueva confirma que un solapamiento legado rechaza upgrade sin cambios parciales. `safe_dev` y `safe_test` en `0024_collaborator_availability`; 0 usuarios, postulaciones y horarios sinteticos restantes; puertos 15173 y 18000 cerrados despues de Playwright.
- **Infra de pruebas Windows:** Playwright dejaba descendientes vivos al cerrar wrappers `cmd/npm` (taskkill denegado en sandbox). El runner ahora inicia API y preview como hijos directos y los cierra en `finally`. Vitest/build/preview usan Vite por API con `configFile:false` cuando el CLI intenta leer fuera del workspace.
- **Revision final:** auto-revision del autor en pases separados para backend, frontend, migracion y runner; no se uso agente revisor por la instruccion de ejecucion vigente. No quedan hallazgos criticos/importantes conocidos. Chrome DevTools MCP no estaba disponible; se uso Playwright headless, verificando response PATCH, refresh y errores de pagina.
- **Commits locales COL-S6-06:** `322601a` API/migracion/reglas; `096510d` integracion frontend; `cd9fe9c` runners Windows. Documentacion se guardara aparte. No se hizo push: una revision automatica rechazo antes el destino remoto y no se reintento.
- **Rulings y costos:** commits separados por backend/UI/infra a pedido del usuario, en vez del commit unico del plan (costo si esta mal: mas historia que revisar); QA manual acumulada queda para el cierre global por autorizacion del usuario (costo si esta mal: una regresion visual esperara esa revision). `??` significa autorizada/diferida, no probada ni aprobada por el usuario.
- **QA manual acumulada para el cierre global:** agregar/editar/quitar horarios y recargar; adyacencia y bloqueo de overlap; validar zona/modo; conservar modalidad heredada `NULL` al editar otro campo; dos sesiones concurrentes y conflicto recuperable; revisar dashboard/perfil/vista previa y copy; repetir regresion de servicios COL-S6-05.
- **COL-S6-07 implementada:** `GET /api/v1/collaborators/me/requests` y `GET /api/v1/collaborators/me/requests/{request_id}` derivan el perfil de la sesion y solo proyectan solicitudes propias aprobadas/visibles. Los estados impagos heredados no aparecen. El detalle limita empresa al nombre publico y omite RUC, representante, ubicacion fiscal y otros datos internos. Correo/telefono y fecha/enlace/ubicacion de la cita permanecen nulos hasta `CONTACTO_LIBERADO` o `FINALIZADA`. Aceptar/rechazar siguen en S6-08.
- **Frontend COL-S6-07:** `/app/solicitudes*` ya no lee fixtures de solicitudes/empresas/servicios/citas. Lista, historial, KPI, proxima cita y detalle usan el agregado API; hay paginacion, error reintentable y deep link. El monto es el cotizado persistido; no se muestran acciones sin endpoint.
- **Verificacion final COL-S6-07:** backend **398 passed**; Ruff check/format, mypy (**136 archivos**), compileall y Alembic heads/current PASS. Frontend Vitest **173 passed en 29 archivos**, ESLint **0 errores / 77 avisos heredados**, `build:ci` PASS. Playwright focal produccion **9/9** y suite completa **40/40**. El runner limpio confirmo eliminacion de fixtures. No hubo cambio de esquema; `safe_dev` sigue en `0024_collaborator_availability`.
- **Browser QA:** Chrome DevTools MCP no estaba disponible; Playwright/Chrome headless fue el fallback. El flujo verifico 503 recuperable/reintento, propiedad, privacidad antes de liberacion, deep link, contacto/cita liberados, refresh, respuestas HTTP y ausencia de errores de pagina.
- **Commits locales COL-S6-07:** `4b7b332` contrato/lista/detalle; `b97ca75` cita con liberacion segura; `8920363` integracion frontend y Vitest; `acdd729` fixtures/Playwright. No se hizo push.
- **Hallazgos no bloqueantes:** Vite advierte que el bundle JavaScript principal supera 500 kB (~1.266 MB sin comprimir); el code-splitting queda para hardening posterior. ESLint conserva 77 avisos heredados; la impureza nueva de `Date.now()` en render se corrigio y lint final quedo en 0 errores.
- **QA manual acumulada:** S6-06: agregar/editar/quitar horarios, adyacencia/solapamiento, zona/modalidad, conservar modalidad heredada, conflicto concurrente y regresion COL-S6-05. S6-07: revisar lista propia/paginacion; abrir pendiente y confirmar ausencia de correo, telefono, RUC, representante y datos fiscales; pegar deep link propio y recargar; forzar error de red y reintentar; confirmar que contacto/cita aparecen solo liberados; verificar ausencia de aceptar/rechazar hasta S6-08 y revisar copy/layout.
- **Estado QA:** el usuario autorizo continuar el roadmap. Segun el protocolo, `✅†` permite avanzar y no afirma inspeccion manual; las pruebas visuales acumuladas siguen para el cierre global.
- **Contrato COL-S6-08 decidido (D55):** aceptar solo `ENVIADA`, revalidar el slot UTC bajo el lock de reserva, crear una cita `CONFIRMADA` única y liberar contacto en la misma transacción; rechazo exige motivo 10–500. Un aprobado `SAFE_MOCK` se marca `REEMBOLSADO` junto con un evento `payment.refunded`; pago pendiente, múltiple o de proveedor externo falla cerrado. D06 sigue OPEN y no se llaman proveedores externos.
- **COL-S6-08 implementada:** `POST /api/v1/collaborators/me/requests/{id}/accept` acepta solo `ENVIADA`, revalida zona, servicio, agenda, snapshot UTC, holds y citas bajo el lock de reserva, y crea una cita `CONFIRMADA` mientras libera contacto dentro de la misma transacción. `POST .../{id}/reject` valida motivo normalizado de 10–500 caracteres. Reembolso únicamente para un pago aprobado `SAFE_MOCK` en local/test: pago `REEMBOLSADO` y evento `payment.refunded` se guardan atómicamente; proveedores externos, pago pendiente/múltiple y otros entornos fallan cerrados. D06 sigue abierto.
- **Migración y estado DB:** `0025_mock_payment_refunds` amplía el check del journal mock; downgrade se protege si hay reembolsos ya registrados. `safe_dev` está en `0025_mock_payment_refunds`; la suite reconstruyó `safe_test` desde migraciones y validó el head.
- **Integración frontend COL-S6-08:** acciones reales API desde lista y detalle; diálogos bloquean duplicados, conservan motivo ante error y actualizan lista/detalle tras respuesta. El detalle muestra la cita persistida y limita enlaces a HTTP/HTTPS.
- **Validación COL-S6-08:** `backend/check.py` **7/7 gates**, pytest **414/414**, Ruff check/formato, mypy (138 archivos), compileall y Alembic heads/current PASS. Frontend Vitest **178/178 en 29 archivos**, ESLint **0 errores / 77 warnings existentes**, `build:ci` PASS. Playwright de producción **41/41**, incluyendo respuesta aceptada/rechazada, refresh, reintento recuperable y regresiones mult perfil; el runner limpió fixtures. Chrome DevTools MCP no estaba disponible; Playwright headless es el fallback documentado.
- **Aislamiento pytest Windows:** el primer `check.py` llegó a ejecutar todos los tests, pero Windows negó limpiar el temporal global (`WinError 5`, `pytest-of-Fabian`) tras llegar a 100%. Se repitió el gate completo con `PYTEST_ADDOPTS='--basetemp=.pytest-tmp-col-s608 -p no:cacheprovider'`; resultado final 7/7. Se eliminaron el archivo temporal del pase RED y `.pytest-tmp-col-s608` antes de commitear.
- **Hallazgos conocidos:** el bundle principal queda en 1,277.74 kB minificado y Vite advierte sobre el umbral de 500 kB; ESLint mantiene 77 warnings preexistentes. No se observaron fallos nuevos.
- **QA manual acumulada para el cierre global de S6-08:** aceptar una solicitud disponible y revisar cita/contacto tras recargar; rechazar con motivo y confirmar el reembolso en el historial; intentar dos veces y comprobar el conflicto sin segundo efecto; usar motivo fuera de 10–500 y confirmar error recuperable; repetir las verificaciones de privacidad y disponibilidad de S6-06/S6-07 y revisar copy/layout.
- **Decisión D03 cerrada para S6-09:** tabla normalizada única por colaborador/categoría, con defaults server-side iguales a las cinco filas actuales del portal. Inbox interno sobre `notificacion_colaborador`; correo solo mediante sink local en local/test mientras D07 siga abierto. No se introduce proveedor productivo.
- **Commits locales COL-S6-08:** `1f8fc44` backend/transacción/migración; `6b639ae` UI/API; `75f8c53` runner y Playwright; documentación en commit separado. No se hizo push.
- **Siguiente paso:** COL-S6-09; baseline completo ya corrido antes de cambiar esa fase. Comenzar por pruebas rojas de lectura/actualización de preferencias, ownership, frecuencias y destinatario correcto; mantener la entrega de correo en el límite local de D07.

## Checkpoint 2026-10-01 - COL-S2-04 implementada y verificada

- El usuario reanudó el goal global: continuar las fases y pruebas sin intervención. QA manual acumulada diferida al cierre; las instrucciones STOP de plantillas no suspenden esta autorización.
- **Implementación:** GET/PATCH del perfil propio devuelve catálogo activo, asignaciones y licencia/emisor privados. El conjunto editado exige 1–50 UUIDs únicos activos, exactamente una principal y experiencia entera 0–120 o null. Baja lógica/reactivación conserva identidad. Bloqueo de colaborador y catálogo, índice parcial único `0022_collaborator_specialties`, transacción con auditoría y no-op sin eventos extra. La migración rechaza principales duplicadas sin reescribirlas.
- **Frontend:** especialidades y metadatos de credenciales se editan y guardan atómicamente con el perfil; borrador conservado ante errores. Se distingue null de cero y se pueden limpiar años. Perfil privado muestra nombres reales y presencia de archivos, sin locator. Vista previa excluye credenciales privadas y especialidades retiradas. El selector compartido limita su altura al espacio disponible; el E2E reprodujo el menú fuera de pantalla y verificó la corrección con clic normal. Servicios/horarios/reemplazo de archivos siguen en sus fases futuras.
- **Pruebas:** backend `check.py` **7/7**, **364 passed**; Ruff/formato/mypy/compileall/Alembic PASS. Frontend **139/139 en 22 archivos**, TypeScript/build PASS, ESLint **0 errores / 77 advertencias existentes**. Playwright completo **35/35 sin skips**, perfil y activación reales sobre safe_dev incluidos. Revisión independiente encontró y confirmó corregidos null/0 y catálogo retirado; sin hallazgos materiales pendientes.
- **Fallos descubiertos y resueltos:** pruebas antiguas de migración asumían head 0021; ahora usan el head real y limpian fixtures incluso ante fallo. Una corrida Vitest paralela con Chrome saturó el límite de 5 s del caso de postulación; la regresión final con dos workers pasó sin ampliar timeout ni modificar assertions. Basetemp local y cacheprovider desactivado evitan la ACL denegada del temporal global. Persiste la advertencia de bundle grande; corresponde a hardening posterior.
- **Reproducción:** desde backend, `python -m tests.e2e.run_collaborator_browser --all` crea fixtures locales aislados, pasa credenciales solo por entorno y limpia en finally. Solo acepta entorno local/safe_dev. Tras las pruebas: **0 usuarios y 0 postulaciones sintéticas restantes**, safe_dev en 0022; safe_test reconstruida y verificada en head. Chrome DevTools MCP no disponible; Playwright es el fallback documentado.
- **Commits:** `2e6cdef` diseño/D52; `48fb99b` backend y migración; `d17e2c3` integración UI/privacidad; `d61573c` E2E reproducible. Este registro se guarda en commit separado.
- **QA manual pendiente:** editar/agregar/quitar especialidades, elegir principal y recargar; probar null→0 y años→vacío; quitar la principal y corregir el aviso; completar/limpiar licencia y emisor juntos; provocar fallo temporal y reintentar sin perder borrador; revisar perfil/vista previa sin metadatos ni archivos privados. D52 no acredita habilitación profesional.
- **Siguiente fase:** COL-S6-05 — servicios profesionales; tomar este checkpoint verde como baseline y continuar según la autorización vigente.

## Checkpoint 2026-10-01 - COL-S2-03 implementada/verificada; espera QA de usuario

- **Alcance terminado:** perfil profesional propio de Colaborador. `GET/PATCH /api/v1/collaborators/me/profile` deriva identidad de la sesión y solo permite editar la lista explícita de campos; exige cuenta activa, correo verificado, rol COLABORADOR, colaborador activo y postulación aprobada. El correo es de solo lectura; IDs, estados, aprobación, visibilidad Marketplace y rutas/URLs privadas de archivos no son editables ni se devuelven.
- **Privacidad y persistencia:** `cv_presente` indica únicamente si existe un archivo privado, sin revelar locator/URL. Se rechazan campos extra, se validan límites y tipos, y los cambios junto con la auditoría se escriben en una transacción. No hizo falta migración; `safe_dev` y `safe_test` permanecen en `0021_collaborator_activation`.
- **Frontend:** `/app/perfil`, `/app/perfil/editar` y la vista previa cargan el perfil autenticado desde backend, permiten reintentar errores y guardan únicamente campos modificados. Se preservan nulos al editar campos no relacionados; identidad y correo quedan de solo lectura. Controles aún fuera de alcance (archivos, especialidades, servicios y disponibilidad) quedan deshabilitados y etiquetados como pendientes.
- **Validación final:** `backend/check.py` **7/7**, suite backend **356 passed**; Ruff, formato, mypy, compileall y Alembic heads/current PASS. Revalidación del checkpoint: pytest **356 passed** con basetemp local (un `PytestCacheWarning` por ACL del `.pytest_cache` preexistente, sin fallos de pruebas); Ruff formato **203 archivos**; mypy, compileall y Alembic PASS. Frontend Vitest **119/119**; TypeScript y build de producción PASS; ESLint **0 errores / 77 advertencias existentes**. Playwright completo en `safe_dev`: **34 passed, 1 skipped** (la activación real requiere variables/fixtures `SAFE_E2E_ACTIVATION_*` no configuradas). El caso real de perfil cubrió navegador → Vite → FastAPI → PostgreSQL, PATCH 503 recuperable, guardado 200, persistencia tras navegación/recarga y ausencia de URL privada del CV. La advertencia de Vite por bundle principal grande persiste.
- **Datos de prueba:** al terminar Playwright, `safe_dev` y `safe_test` tenían **0 usuarios QA y 0 postulaciones QA**. Los archivos `backend/.pytest-col-s203-final` y `backend/.pytest-col-s203-recovery` son basetemp ignorados del runner, no forman parte del cambio.
- **Browser QA:** no está disponible Chrome DevTools MCP en esta sesión; se usó Playwright headless como fallback. Se validaron flujos positivos, error recuperable, Network y persistencia.
- **QA manual del usuario pendiente:** (1) entrar como colaborador activo/verificado y revisar perfil, edición y vista previa; (2) cambiar campos permitidos, guardar, navegar y recargar para verificar persistencia; (3) comprobar correo no editable, ausencia de identificadores/estado/aprobación y que el CV solo muestre presencia; (4) forzar error temporal de carga/guardado, reintentar y verificar que no se pierdan datos; (5) confirmar rechazo de usuario no aprobado/inactivo y de otro rol.
- **Commits:** implementación `a10f82a` (`feat(col-s2-03): integrar perfil profesional propio`); el commit independiente de documentación guarda este checkpoint, el tablero y el estado final del plan.
- **Estado seguro:** `COL-S2-03` está terminada por agente y en `WAITING_USER_QA`; el QA manual no está aprobado. **Siguiente paso (NO iniciado):** `COL-S2-04 — Especialidades y credenciales`. Antes de implementar requisitos de licencias reguladas, revisar y resolver el gate “Rules for regulated license requirements by profession” en su plan. Al reanudar: leer este checkpoint, el plan/prompt de COL-S2-04 y los commits indicados; confirmar primero el resultado de QA manual COL-S2-03.

## Checkpoint 2026-10-01 - COL-S6-02 implementada/verificada; COL-S2-03 en curso

- D51 decide que solo una revisión administrativa provisiona la cuenta Colaborador. La cuenta nace inactiva y fuera del Marketplace; la persona crea su contraseña con un enlace aleatorio de un solo uso, guardado como hash y válido por defecto 24 horas, configurable entre 5 minutos y 24 horas. No se envían contraseñas temporales ni se abre sesión automáticamente; un correo ya ligado a otro rol causa conflicto. La decisión quedó en `14_DECISIONS_GATES.md`.
- Backend: `review_professional_application` valida un actor ADMIN activo, bloquea la postulación y permite `PENDIENTE/EN_REVISION` → `EN_REVISION/APROBADA/RECHAZADA`. El rechazo no crea usuario. Aprobar valida perfil/CV y correo único, y crea postulación, usuario inactivo, colaborador inactivo/no visible, token y auditoría en la misma unidad de trabajo. Una segunda revisión o actor no admin se rechazan.
- Migración `0021_collaborator_activation` agrega el tipo de token de activación y protege downgrade si quedan tokens activos. `POST /api/v1/auth/activate-collaborator` exige CSRF, verifica token vigente/no usado, cuenta Colaborador y postulación aprobada; valida contraseña de 12–128 caracteres, activa/verifica la cuenta y no crea sesión. Los tokens vencidos, repetidos o alterados no habilitan acceso. `safe_dev` y `safe_test` están en `0021_collaborator_activation`.
- Email: el adapter local escribe un enlace cuya credencial está en el fragmento URL, no en query/referrer; `index.html` usa `no-referrer`. La fase administrativa `ADM-S6-03` debe llamar el caso de uso de revisión y enviar `ActivationEmail`. El proveedor productivo sigue sujeto a D07.
- Frontend: página `/activate-account`, confirmación de contraseña, estados/error recuperables y llamada CSRF protegida. El fragmento permite refresh hasta completar; se quita de la barra tras éxito. La página de postulación ahora explica que la persona elegirá su contraseña tras aprobación.
- Verificación: `backend/check.py` **7/7**, pytest completo **349/349**, Ruff/format/mypy/compileall/Alembic PASS. `safe_dev` y `safe_test` migradas al head. Frontend Vitest **109/109**, TypeScript/build PASS, ESLint **0 errores / 77 advertencias** preexistentes; build mantiene aviso por bundle principal de ~1.259 MB (~325 kB gzip).
- Browser QA: Playwright **3/3** para activación: link y refresh, error de expiración visible, activación real pasando por Vite → FastAPI → PostgreSQL en `safe_test`, ausencia de sesión automática y login posterior correcto. Los fixtures de navegador se borraron.
- QA manual se difiere al cierre global por la instrucción explícita de continuar; no se marca como aprobada. Los pasos de aceptación pendientes se entregarán al final.
- Commits: decisión D51 `cfa3986`; implementación `5cb888e`; límite de vigencia `efab719`.
- **Siguiente fase en curso:** `COL-S2-03`, perfil profesional base.

## Checkpoint 2026-10-01 - COL-S6-01 implementada/verificada; COL-S6-02 en curso

- D50 cierra la política de archivos: local/test usan almacenamiento privado fuera del webroot; staging/production exigen S3 compatible privado y ClamAV. CV PDF hasta 10 MiB, credencial PDF/JPEG/PNG hasta 10 MiB, foto JPEG/PNG hasta 5 MiB; la solicitud completa queda limitada a 28 MiB. Las imágenes se decodifican y reserializan para retirar metadatos. No hay URL pública ni lectura de archivos en esta fase. La retención de D11 sigue siendo un gate legal.
- Backend: `POST /api/v1/professional-applications` valida CSRF, campos y archivos estrictamente; acepta como máximo tres archivos, limita cuerpo incluso en streaming/chunked, valida firmas/nombres/tamaños, analiza ClamAV y guarda bytes con claves UUID privadas. Si el escáner/almacenamiento falla, no persiste la postulación y compensa objetos, incluso cuando falla el ACK después de una escritura.
- DB: `0020_prof_app_files` agrega metadatos privados con checks para tipo/MIME/tamaño/hash/escaneo/clave, hace opcional el locator heredado de CV y evita downgrade mientras haya aplicaciones con locator nulo. Los perfiles públicos omiten locators internos. `safe_dev` y `safe_test` están en `0020_prof_app_files`.
- Frontend: el wizard envía multipart con CSRF, conserva el borrador entre pasos, valida extensión y tamaño, exige CV/consentimiento, conserva errores recuperables y evita doble envío. El error de CV faltante permanece visible al volver al perfil y se limpia cuando el usuario adjunta el CV.
- Backend: `check.py` 7/7; suite completa 343/343. Ruff, formato, mypy y compileall pasan. Tests focales 77/77 incluyen MIME falso, extensiones/nombres manipulados, consentimiento/CSRF, infección, ClamAV no disponible, tamaño, cuerpo chunked >28 MiB, multipart malformado, storage con ACK perdido, compensación, migración downgrade/re-upgrade y privacidad de perfiles.
- Frontend: Vitest 104/104; TypeScript `tsc -b` PASS; build de producción PASS (bundle principal ~1.255 MB, 324.5 kB gzip, advertencia de tamaño); ESLint 0 errores y 77 advertencias existentes en el repo.
- Browser QA: no hay Chrome DevTools MCP ni navegador integrado en esta sesión; usé Playwright/Chrome como fallback. El build de producción se probó con respuesta 503 y reintento 201, confirmando CSRF y los campos/archivos multipart, sin excepciones JS. Una segunda pasada de extremo a extremo cruzó el proxy a FastAPI real con `safe_test`, obtuvo 201, verificó persistencia de los tres metadatos en PostgreSQL, probó doble clic y refresh (un solo POST y formulario reiniciado); la fila de QA se borró después. Scanner y storage fueron dobles en memoria; no se usaron credenciales reales de S3 ni un daemon ClamAV externo.
- Los 401 de `/auth/me` en el browser son la respuesta esperada para visitante anónimo; el 503 del primer browser check fue intencional para probar recuperación. Google Fonts se aisló porque la red del sandbox bloquea recursos externos.
- QA manual de esta fase queda diferida al cierre final por instrucción explícita de continuar sin intervención; la marca † del board significa avance autorizado, no aprobación manual.
- **Siguiente fase en curso:** COL-S6-02, lifecycle de postulación y activación de cuenta.

## Checkpoint 2026-10-01 - UE-S6-06 implementada/verificada; COL-S6-01 en curso

- D49: la empresa propietaria puede dejar una resena cuando la solicitud esta FINALIZADA y la cita COMPLETADA. Se publica de inmediato conforme al default y lectura publica heredados. Esta fase no incluye moderacion; OCULTA queda disponible para trabajo futuro.
- UE-S6-06 agrega POST /api/v1/marketplace/requests/{id}/reviews; valida sesion, CSRF, empresa activa, rating 1-5, payload estricto, cita completada y duplicados con conflicto estable. Bloqueo de solicitud y UNIQUE cubren concurrencia. El detalle devuelve la resena al dueno solo tras FINALIZADA.
- Frontend: el seguimiento permite calificar y comentar una solicitud finalizada con cita completada, conserva errores recuperables y muestra la resena publicada. El cliente envia CSRF y no acepta empresa/autor en el payload.
- Verificacion: pytest backend completo 324/324; tests focales 3/3; Vitest 98/98; TypeScript/build/Ruff/mypy focal PASS; Playwright Marketplace 11/11 incluyendo publicar/reintentar y cambio de empresa; check.py --fast 4/4.
- QA manual acumulada para el cierre final: crear/seguir y pagar solicitud; cambiar empresa activa; revisar liberacion de contacto/cita; finalizar cita y publicar una rese?a; confirmar duplicado 409, intento antes de finalizar y otra empresa, rating fuera de rango y comentario >2000; revisar que OCULTA no sea publica cuando moderacion exista.

## Checkpoint 2026-10-01 - UE-S6-05 implementada y verificada

- UE-S6-05 agrega `GET /api/v1/marketplace/requests` con filtro/paginación y `GET /api/v1/marketplace/requests/{id}`. Ambos usan la empresa activa de la sesión; los IDs ajenos se ocultan como 404 y la API exige rol/entitlement Marketplace.
- La proyección SQL omite cita, ubicación/enlace y correo/teléfono antes de CONTACTO_LIBERADO. CONTACTO_LIBERADO y FINALIZADA conservan cita/contacto según D48. El listado expone el último snapshot de pago y el motivo de rechazo; solo lectura, sin migración. `safe_dev` sigue en `0019_marketplace_payment`.
- Frontend: la empresa puede filtrar/paginar solicitudes, abrir URL directa de seguimiento y consultar pago, reembolso, motivo, cita y contacto según el estado. Incluye vacíos, 404/error recuperable y reintento. La navegación conserva la ruta protegida de Empresa.
- Backend final: `check.py` 7/7; pytest 324/324; Ruff, formato, mypy, compileall y Alembic heads/current PASS. Los tests focales verifican 401 anónimo, 404 entre empresas, filtro/límite/paginación, REEMBOLSADO, contacto oculto antes de liberar y persistencia histórica en FINALIZADA.
- Frontend final: Vitest 97/97; TypeScript y build de producción PASS; ESLint 0 errores/77 advertencias del repo; Playwright headless de Marketplace 10/10. Browser QA revisó listado/filtro, detalle con contacto oculto, deep link con cita/contacto liberados y recuperación de 503. Chrome DevTools MCP no está disponible; el navegador headless se usó como fallback. Los endpoints reales se cubrieron con PostgreSQL desechable en integration tests; browser usa respuestas HTTP interceptadas.
- Revisión independiente posterior encontró datos de solicitud persistentes al cambiar la empresa activa. Se vinculó la carga a empresa/ruta/filtro/página, se oculta el contenido previo y se espera el contexto de empresa; el E2E reprodujo el fallo antes del fix y pasó después (10/10 en la suite).
- QA manual acumulada pendiente: cambiar empresa activa y validar aislamiento; revisar ENVIADA/Rechazada/REEMBOLSADO antes de liberar; comprobar aceptación/contacto/cita en CONTACTO_LIBERADO y acceso histórico FINALIZADA; refrescar un deep link; filtrar/paginar y recuperar error temporal; validar la regresión del pago S6-04 y el diseño/copy.
- **Siguiente fase en curso:** UE-S6-06, reseña post-servicio; habilitar una única reseña para una solicitud finalizada y propia, respetando el estado de moderación definido por el esquema.

## Checkpoint 2026-10-01 - UE-S6-04 implementada y verificada

- D47 cierra la tasa del MVP SAFE_MOCK en 0.00%: no existe fuente aprobada para una comision positiva. Cada pago conserva tasa, bruto, comision y neto con Decimal; D06 sigue abierto para proveedor/cobro real. Reserva y pago se rechazan fuera de local/test mientras no haya proveedor habilitado.
- Backend: `POST /api/v1/marketplace/requests/{id}/checkout-intents` calcula desde la cotizacion persistida, exige metodo SAFE_MOCK activo predeterminado, autentica y autoriza empresa propietaria, CSRF e idempotencia. El webhook firmado y deduplicado solo cambia PENDIENTE_PAGO a ENVIADA al confirmar antes de expirar el hold. Expiracion, discrepancia de importe/moneda, replay, firma invalida y fallos no liberan contacto.
- DB: `0019_marketplace_payment` agrega snapshots Decimal de comision/neto, constraints e indices parciales para idempotencia y un solo intento pendiente. `safe_dev` esta en `0019_marketplace_payment`; la prueba de migracion incluye upgrade/downgrade/reupgrade limpio.
- Frontend: el modal usa quote y estado del servidor, conserva `Idempotency-Key` en reintento de red y crea otra clave para un intento rechazado; SAFE_MOCK solo se muestra en local/test. La solicitud se presenta como enviada despues de confirmacion.
- Backend final: `check.py` 7/7; pytest 321/321; Ruff, format, mypy, compileall y Alembic heads/current PASS. Las temporales de pytest se limitaron a `backend/.pytest-s604-validation` por permisos del sandbox.
- Frontend: Vitest 96/96; `tsc -b` + Vite production build PASS; ESLint 0 errores/77 advertencias preexistentes; Playwright headless completo 26/26. Chrome DevTools MCP no esta disponible. Se sirvio el bundle de produccion y FastAPI real por proxy; las pruebas E2E usan fixtures HTTP salvo el flujo de verificacion de correo. Google Fonts se aislo en esa prueba porque la red del sandbox bloquea el recurso externo. El cargador CLI Vite/esbuild no puede leer directorios padre fuera del sandbox; build y Vitest se ejecutaron por API con `configFile:false` y los mismos plugins/configuracion.
- QA manual acumulada pendiente para el cierre final: SAFE_MOCK con metodo valido, total/comision 0.00%, fallo y reintento con clave nueva, misma clave tras perdida de respuesta, expiracion del hold y rechazo de confirmacion tardia; mantener las comprobaciones previas de S5-04 y UE-S6-01..03. No probar cobro real: D06 sigue abierto.
- D48 conserva la politica del mock/modelo: contacto privado solo en CONTACTO_LIBERADO/FINALIZADA, despues de aceptar y crear cita confirmada. La fuente binaria original del SRS no esta en el checkout; queda registrada como decision conservadora y revisable.
- **Siguiente fase entonces:** UE-S6-05, seguimiento de solicitud y cita para Empresa.

## Checkpoint 2026-10-01 - UE-S6-03 implementada y verificada

- D46 fija un hold de 10 minutos desde la inserción. Se conserva la cotización del servicio y el intervalo como snapshot UTC; solo bloquean disponibilidad las solicitudes PENDIENTE_PAGO cuyo hold no venció. Idempotency-Key queda limitado por empresa: mismo contenido devuelve la intención existente, otro contenido responde conflicto. El pago de UE-S6-04 debe validar la expiración.
- Backend: `POST /api/v1/marketplace/professionals/{id}/requests` toma la empresa activa de la sesión validada, exige rol/entitlement y CSRF, rechaza campos del cliente como precio/empresa y vuelve a calcular el slot exacto antes de insertar. Bloqueos advisory serializan clave y profesional/fecha local; servicio y perfil se leen con lock compartido. Slots activos también aparecen ocupados en disponibilidad.
- DB: `0018_market_res_holds` agrega precio, intervalo UTC, expiración e idempotencia con constraints/índices parciales. Upgrade limpio, downgrade a 0017 y upgrade a head se probaron contra DB desechable. `safe_dev` se migró a `0018_market_res_holds`.
- Frontend: ReservaModal envía al backend con CSRF y clave estable para reintentos; muestra PENDIENTE DE PAGO, cotización retornada y vencimiento del hold. Un conflicto por slot ocupado refresca disponibilidad y permite elegir otro. Se eliminó el escritor local que marcaba la solicitud ENVIADA.
- Backend final: `check.py` 7/7; pytest 303/303; Ruff check/formato, mypy, compileall y Alembic heads/current PASS.
- Frontend final: Vitest 95/95; build PASS (aviso existente del bundle principal ~1.229 MB); ESLint 0 errores/77 advertencias, igual que baseline; Playwright 25/25. Chrome DevTools MCP no está disponible, por lo que se verificó el flujo en navegador headless con Playwright. El E2E usa fixtures HTTP interceptadas; endpoints y persistencia se probaron contra PostgreSQL desechable.
- QA manual acumulada pendiente para el cierre final: confirmar reserva con una empresa real; cambiar de empresa en una sesión multicompañía; comprobar retención de 10 minutos y liberación después de vencer; comprobar que el pago no se complete tras vencer (UE-S6-04); revisar el conflicto visible y la elección de un nuevo horario. Mantener también los casos manuales acumulados de S5-04, S6-01 y S6-02.
- **Siguiente fase:** UE-S6-04, pago Marketplace, comisión y trazabilidad; debe consumir `monto_cotizado` y bloquear intents vencidas.
## Checkpoint 2026-10-01 - UE-S6-02 implementada y verificada

- D43 fija slots anclados al inicio de cada franja, duración completa del servicio, intervalos semiabiertos, horario IANA y política DST; D44 restringe CV y excluye credenciales/licencia del perfil público; D45 limita servicios individuales públicos a modalidad VIRTUAL o PRESENCIAL porque el flujo de cita no puede confirmar AMBAS.
- Backend: `GET /api/v1/marketplace/professionals/{id}`, `/reviews` y `/availability`. La proyección pública incluye solo datos permitidos, servicios/horarios activos, reseñas publicadas paginadas y slots derivados de citas no canceladas. El CV URL solo se entrega con consentimiento explícito. Sin migración; Alembic conserva `0017_marketplace_specialties`.
- Frontend: ficha profunda desde UUID real; detalle, especialidades, servicios, horarios, reseñas y agenda vienen del backend. Los filtros de reseñas y slots son server-side. Se deduplican lecturas simultáneas de React StrictMode y hay carga, no encontrado, error y reintento recuperables. La vista previa privada de Colaborador conserva licencia y credenciales; la vista Empresa las omite.
- Backend: `check.py` 7/7; pytest 297/297; Ruff, formato, mypy, compileall, `alembic heads/current` PASS. La limpieza de temporales se confinó a `backend/.pytest-s602-tmp` por restricciones del sandbox.
- Frontend: Vitest 94/94; TypeScript/Vite build PASS con aviso conocido del bundle principal ~1.229 MB; ESLint 0 errores y 77 advertencias heredadas; Playwright integral 24/24, incluidos deep link, filtro de reseñas, CV permitido, privacidad, disponibilidad libre/ocupada y reintentos de 503. Los casos Marketplace no registraron errores de página/consola.
- Chrome DevTools MCP no está disponible; se usó Playwright headless como fallback. El E2E usa fixtures interceptadas porque `safe_dev` no tiene perfiles Marketplace; los endpoints reales se probaron contra PostgreSQL desechable.
- QA manual acumulado pendiente para el cierre final: abrir un perfil real aprobado; revisar especialidades/servicios/horarios y CV visible/no visible; probar filtros/paginación de reseñas; elegir un slot libre y verificar los ocupados; confirmar errores recuperables y ausencia de licencia/credenciales. Mantener también las comprobaciones acumuladas de S5-04 y fases anteriores.
- Commit de fase: `feat(ue-s6-02): perfil público y disponibilidad`.
- **Siguiente fase:** `UE-S6-03`, crear intención de reserva y validar slot.
## Checkpoint 2026-10-01 - UE-S6-01 implementada y verificada; UE-S6-02 siguiente

- D42 define el contrato público del Marketplace: solo se listan perfiles de postulaciones aprobadas, cuentas activas y verificadas, rol Colaborador activo, perfil activo/visible/disponible y tarifa pública definida. El módulo `MARKETPLACE` es obligatorio. La búsqueda/acento, filtros, orden y paginación corren en SQL parametrizado; no se devuelven correo, teléfono, CV ni credenciales.
- `0017_marketplace_specialties` agrega las 17 especialidades que ya mostraba el filtro local, sin publicar perfiles ficticios. `safe_dev` quedó en `0017_marketplace_specialties`; no tiene colaboradores ni postulaciones, por lo que la pantalla muestra el estado vacío real.
- `GET /api/v1/marketplace/professionals` cubre búsqueda, filtros combinados, todas las órdenes soportadas, inclusión de perfiles mixtos, página acotada/clamp y selección de destacados. `MarketplaceScreen` consume catálogo/resultados destacados desde el endpoint, con estados de carga/error/reintento/catálogo vacío y filtros enviados al servidor. UE-S6-02 conectará a continuación las fichas públicas: los perfiles de marketplace ya usan UUIDs reales, mientras la ruta de detalle aún pertenece al flujo anterior.
- Backend: `check.py` 7/7; pytest 290/290; Ruff, formato, mypy, compileall, `alembic heads/current` PASS. Los nuevos tests verifican sesión, rol/entitlement, correo verificado, aprobaciones/visibilidad/estado, privacidad de respuesta, query literal/inyección, filtros y orden, modalidad mixta y límites de paginación. Migración probada desde cero y test de downgrade/upgrade completo PASS.
- Frontend: Vitest 91/91; build TypeScript/Vite PASS (aviso conocido del bundle principal ~1.225 MB); ESLint 0 errores/77 advertencias, igual a la línea base. Playwright integral 22/22, incluidos los 2 casos nuevos de búsqueda/filtros/paginación y recuperación 503/empty state; sin errores de página/consola en los casos Marketplace. La UI E2E usa respuestas interceptadas porque `safe_dev` no tiene perfiles reales; el endpoint y la persistencia se verificaron con la base PostgreSQL desechable.
- Chrome DevTools MCP no está disponible en este entorno; se usó Playwright headless según el fallback del plan. Un test enfocado coincidió inicialmente con otro proceso que reseteaba el mismo schema desechable; las suites se ejecutaron en serie y ambas pasaron sin fallos funcionales.
- QA manual acumulado pendiente para el cierre: revisar filtros y paginación con perfiles reales aprobados, estado vacío hasta que existan perfiles públicos, refresh del catálogo, recuperación de fallo, navegación al perfil (siguiente fase UE-S6-02) y que ningún dato privado aparezca; también revisar exportaciones de UE-S5-04 y flujos previos.
- Commit de fase: `feat(ue-s6-01): búsqueda paginada de profesionales`.
- **Siguiente fase:** `UE-S6-02`.

## Checkpoint 2026-10-01 - UE-S5-04 implementada y verificada; UE-S6-01 siguiente

- UE-S5-03 y UE-S5-04 quedaron aceptadas por el protocolo de continuidad: el usuario pidió proseguir con todo el roadmap y no reportó fallos. Esto registra aprobación para avanzar; no afirma que se haya realizado QA manual humano. La revisión manual acumulada queda para el cierre final.
- UE-S5-04 agrega `GET /api/v1/companies/{company_id}/exports/{kind}` para `financial`, `diagnostic` y `simulation`. Exige sesión Empresa y empresa activa propia; simulaciones requieren además `SIMULADOR`. Respuesta JSON versionada, descarga adjunta, `no-store`/`nosniff`; registra actor, IP, acción y módulo únicamente después de armar una exportación válida. Los errores de empresa ajena/inactiva quedan ocultos (404), rol/entitlement denegado (403), tipo inválido (422), exceso de recursos (413); exportación máxima 4 MiB, 250 registros principales y 10,000 filas relacionadas de simulación. Sin migración.
- D41 cierra el formato como JSON porque las exportaciones mezclan objetos anidados, snapshots y decimales que deben conservar precisión como cadenas. No se ejecutan textos con aspecto de fórmula en hojas de cálculo. El costo aceptado es que Excel no abre el archivo como tabla directamente; CSV/XLSX podrá añadirse con requisitos explícitos de aplanado y escape.
- La configuración reemplaza su mensaje ficticio de exportación por selector/descarga conectados. Tour queda bloqueado y los errores son reintentables. Pruebas cubren JSON/tamaño, datos financieros e indicadores, snapshots de simulación, ownership/rol/estado, sesión ausente, tipo inválido, límite 413 sin log de éxito y descarga de diagnóstico real.
- Validación final de fase: `backend/check.py` 7/7; pytest 284/284; Ruff, format, mypy, compileall y Alembic PASS en `0016_simulation_provenance`; Vitest 89/89; build TypeScript/Vite PASS (aviso existente: chunk JS ~1.22 MB); ESLint 0 errores/77 advertencias existentes; Playwright completo 20/20. Playwright headless se usó como fallback documentado porque Chrome DevTools MCP no está disponible. El flujo E2E revisa el contenido del archivo JSON descargado, además de respuesta, nombre y estado.
- QA manual acumulado para cierre: descargar finanzas, diagnóstico y simulaciones desde una empresa propia; repetir con empresa sin datos y Tour; comprobar denegación de rol/entitlement y empresa inactiva; verificar que un intento sobredimensionado no crea un evento de éxito; revisar que el diagnóstico mantiene `NO_FINANCIAL_DATA` cuando no hay registro. Simulaciones requieren entitlement y configuración revisada.
- UE-S6-01 terminó en checkpoint posterior; continuar desde `UE-S6-02`.

## Checkpoint 2026-09-29 - UE-S5-03 implementada y verificada; espera QA de usuario

- S5-03 agrega `POST /api/v1/companies/{company_id}/simulations` y `GET /api/v1/companies/{company_id}/simulations/{id}`. El POST exige sesión Empresa, empresa propia activa, entitlement `SIMULADOR`, CSRF y cupo `SIMULACIONES_MENSUALES`; bloquea concurrencia del cupo con advisory lock por usuario. Rechaza campos desconocidos, claves/valores no numéricos, entradas faltantes/desconocidas, precisión excedida y valores fuera de rango.
- El evaluador interpreta un AST aritmético limitado (`+`, `-`, `*`, `/`, unario y variables conocidas); limita longitud, nodos y profundidad, usa `Decimal`, y rechaza llamadas, atributos, potencia, nombres no definidos, divisiones por cero y resultados no finitos/fuera de rango. Run, entradas y resultados se escriben en una sola transacción.
- Migración `0016_simulation_provenance`: snapshots inmutables de escenario, límites/definiciones de entradas, fórmula/versión SHA-256/resultados; rellena historial previo y añade índice mensual. El downgrade se protege si ya hay historial, para no borrar procedencia. La base de desarrollo se migró a `0016_simulation_provenance`.
- La comparación con cifras reales queda `NOT_CONFIGURED`: el esquema no relaciona variables de escenario con conceptos/períodos financieros vigentes. El API expone comparación nula y disclaimer; no inventa recomendaciones ni niveles de riesgo. La ejecución requiere que Admin publique una configuración revisada. La base local no tiene escenarios configurados.
- Validación S5-03: `backend/check.py` 7/7; pytest 278/278; Ruff, format, mypy y compileall PASS; Alembic head único y `safe_dev` en `0016_simulation_provenance`. Vitest 84/84, build PASS (aviso existente por chunk >500 kB), ESLint 0 errores/77 warnings existentes. Playwright headless de regresión 20/20. Chrome DevTools MCP no disponible; fallback Playwright. No se modificó el frontend; no hay UI conectada a la ejecución del simulador en este alcance.
- QA manual pendiente: con ADM-S5-08 ya configurado, ejecutar escenario publicado con valores válidos y revisar resultado/disclaimer; probar fuera de rango y límite mensual; refrescar el detalle y editar/desactivar la configuración para comprobar snapshots; probar sesión/empresa incorrecta; revisar catálogo vacío mientras no existan escenarios. Sin UI de ejecución integrada en este alcance de backend, la interacción visual queda pendiente.
- Próxima fase `UE-S5-04` sigue en cola; no iniciar hasta aprobar QA manual de S5-03.

## Checkpoint 2026-09-29 - UE-S5-01 implementada y verificada; UE-S5-02 en curso

- UE-S5-01: agregado `GET /api/v1/companies/{company_id}/diagnostic`, de solo lectura y con ownership verificado. Lee el último registro financiero vigente y expone cobertura, valores/semaforización persistidos, fórmula y versión como evidencia; sin registro devuelve estado vacío explícito. La tarjeta del dashboard es recuperable ante fallos y solo consulta empresas reales, conservando el Tour.
- DOD S5-01 y gate: las reglas/pesos siguen sin definición validada. Por ello el contrato no persiste ni inventa score, salud, recomendaciones ni obligación de revisión profesional; reporta `REGLAS_NO_VALIDADA`/`NOT_CONFIGURED`, listas vacías y disclaimer. Sin cambio de esquema.
- Validación S5-01: `backend/check.py` 7/7, pytest 263/263, Ruff/format/mypy/compileall/Alembic PASS; base de desarrollo en `0015_durable_notifications`. Vitest 84/84; build PASS (aviso existente de chunk ~1.22 MB); ESLint 0 errores/77 warnings; Playwright headless completo 20/20 y test focal de dashboard PASS. Chrome DevTools MCP no está disponible; se documenta fallback Playwright.
- QA manual S5-01 pendiente: abrir el dashboard con registro financiero confirmado y revisar periodo, cobertura, valores y fórmula/versiones; abrir otra empresa sin registros; provocar 503 y reintentar; confirmar que Tour no dispara la consulta y que los datos del dashboard previo siguen igual.
- UE-S5-02 fue el siguiente paso tras S5-01; su checkpoint posterior cerró D15 mediante estado derivado, sin migración.

## Checkpoint 2026-09-29 - UE-S5-02 implementada y verificada; UE-S5-03 en curso

- UE-S5-02: `GET /api/v1/simulation-scenarios` y `GET /api/v1/simulation-scenarios/{scenario_id}` requieren sesión Empresa y entitlement `SIMULADOR`. El listado y detalle ocultan escenarios inactivos, sin variables compatibles, sin resultados validados o con cualquier resultado activo pendiente de validar. El detalle devuelve metadatos y esquema de entradas/resultados activos, nunca las fórmulas.
- D15 cerrada como estado derivado, sin migración/columna. La regla concreta está en `14_DECISIONS_GATES.md`. Esta fase no ejecuta fórmulas; eso corresponde a S5-03. La base local tiene 0 escenarios configurados, por lo que el catálogo vacío es correcto hasta que Admin cargue una configuración revisada.
- Revisión de compatibilidad para S5-03: la ejecución segura de esta entrega admite solo entradas y resultados numéricos. S5-02 también filtra tipos booleanos/texto aunque `formula_validada` sea true, porque el AST aritmético no tiene semántica booleana ni textual.
- Validación S5-02: `backend/check.py` 7/7, pytest 267/267, Ruff/format/mypy/compileall/Alembic PASS; base de desarrollo en `0015_durable_notifications`, sin migración nueva. Playwright regresión 20/20. Vitest 84/84, build PASS y ESLint 0 errores/77 warnings corresponden a la regresión de S5-01; S5-02 no cambió frontend. Sin ruta visual nueva, browser QA específico no aplica.
- QA manual S5-02 pendiente y dependiente de ADM-S5-08: una vez cargada una configuración revisada, validar listado/detalle con plan que incluya SIMULADOR; ocultar escenario inactivo, fórmula sin validar y entrada FECHA; verificar que otro rol o plan sin entitlement recibe 403. En la base local actual hay cero escenarios configurados, por lo que no hay happy path visual disponible.
- UE-S5-03 activo: diseñar la ejecución exclusivamente en backend, con parser AST seguro y casos dorados; validar límites y persistencia atómica; no inferir fórmulas ni reglas de negocio a partir de escenarios no configurados.

- UE-S4-10: migración `0015_durable_notifications` agrega destinatario de usuario y clave idempotente parcial a `notificacion_empresa`; se reutiliza `obligacion_empresa.antelacion_dias`. Inbox autenticado, lectura por usuario, configuración de recordatorio con ownership y procesamiento idempotente por fecha; respeta `recordatorios_tributarios` y `notificaciones_internas`. Notificación interna se confirma antes de intentar email; el fallo del adapter no la revierte.
- `GET /api/v1/notifications`, `PATCH /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/reminders/process?as_of=YYYY-MM-DD` y `PATCH /api/v1/companies/{company_id}/obligations/{obligation_id}/reminder` requieren sesión; escrituras requieren CSRF. API/UI limitan intervalos a 1–90 días. El inbox muestra solo notificaciones del usuario, y deduplica concurrentemente por usuario e instancia de obligación.
- D07 sigue OPEN: solo existe entrega opcional por el sink local JSON en `local/test`; no hay proveedor productivo. El procesamiento hoy ocurre al abrir Notificaciones; el scheduler durable corresponde a PROD-09.
- Validación S4-10: `backend/check.py` 7/7, incluyendo suite completa, Alembic limpio/downgrade-upgrade y `safe_dev` en `0015_durable_notifications`; Vitest 83/83; build PASS; ESLint 0 errores / 77 warnings existentes; Playwright headless 20/20. Se aisló el procesamiento de recordatorios para no mutar solicitudes en el Topbar; Playwright headless por falta de Chrome DevTools MCP.
- QA manual S4-10 pendiente para revisión final: desactivar y volver a activar `recordatorios_tributarios`; configurar 5 días en una obligación propia y refrescar; abrir Notificaciones en la fecha de aviso y verificar una sola entrada; marcarla leída y refrescar; repetir con el correo opcional local. Confirmar que las pantallas previas de obligaciones, Tour y suscripción siguen igual.
- UE-S4-09 se mantiene: reglas normativas deben ser revisadas; SRI no se consulta y no se atribuye confirmación externa.
- UE-S5-01 activo. Gate abierto: reglas y pesos de salud/recomendaciones requieren definición de negocio validada. Continuar con evidencia, disponibilidad de datos y contratos trazables sin inventar puntajes, pesos ni recomendaciones profesionales.

- UE-S4-09: generacion idempotente de obligaciones, listado/calendario persistido y registro de cumplimiento declarado por la persona usuaria. No se modifico el esquema: se reutiliza `uq_obligacion_empresa`.
- Contrato implementado: `POST /api/v1/companies/{company_id}/obligations/generate`, `GET /api/v1/companies/{company_id}/obligations` y `PATCH /api/v1/companies/{company_id}/obligations/{obligation_id}/complete`; autenticacion, ownership y CSRF en escrituras.
- La generacion solo habilita reglas revisadas para obligaciones MENSUALES y la formula de fecha exacta permitida; sin regla/parametro valido no inventa vencimientos. La UI solo usa backend para empresas propias, conserva Tour y muestra errores reintentables. El cumplimiento indica expresamente que no se verifico con SRI.
- Validacion S4-09: backend `check.py` 7/7 y pytest 259/259; Alembic `0014_obligation_catalog`; frontend Vitest 80/80; build TypeScript/Vite PASS; ESLint 0 errores y 77 advertencias preexistentes; Playwright completo 19/19 y obligaciones 4/4. Chrome DevTools MCP no disponible, se uso Playwright headless con servidores aislados.
- QA manual S4-09 pendiente: (1) abrir Obligaciones de una empresa real y refrescar; (2) generar con una regla revisada de prueba y comprobar vencimientos; (3) probar calendario/lista, filtros y enlace directo; (4) marcar una obligacion y confirmar que queda como declaracion de usuario, sin verificacion SRI; (5) provocar un error recuperable y usar Reintentar; (6) revisar que Tour y dashboard previo conserven su comportamiento.
- Limite de dominio: el catalogo base no trae reglas tributarias activas; las formulas/reglas requieren revision. D02 (`formulario` persistido o derivado) sigue abierto. En instalaciones nuevas puede verse calendario vacio hasta que Admin cargue reglas revisadas.
- Causa del 404 en E2E: Playwright reutilizaba un Uvicorn externo en localhost:8000, anterior a las rutas actuales. Las pruebas ahora inician servidores propios en puertos configurables (API 18000, Vite 15173) y ajustan `SAFE_FRONTEND_BASE_URL` para links de correo. No se detuvo ni modifico el proceso externo.
- UE-S4-10 en curso; D07 sigue abierto. Implementar notificacion interna durable y preferencias; no integrar proveedor productivo/email hasta que el gate D07 este autorizado.

## Checkpoint 2026-09-29

- **Historical checkpoint:** UE-S4-09 was active when this section was written. Current phase is UE-S5-01; accumulated manual QA remains pending for final review.
- **Ultima fase verificada por agente:** UE-S4-08. Manual QA for accumulated phases remains pending for final review.
- **UE-S4-07 checkpoint:** `GET /api/v1/companies/{company_id}/dashboard` returns one bounded aggregate over up to 12 confirmed financial periods, saved indicator results and existing active obligations; company ownership is checked before the aggregate query. No schema change was needed. The dashboard now uses persisted values, preserves the Tour's explicit reference dataset without calling the real-company endpoint, handles company switches, retry and empty states, and avoids chart gaps shifting period labels. A race in initial account-preference loading was fixed so a concurrent user edit stays visible after the server response.
- **S4-07 verification:** backend `check.py` 7/7; pytest 242/242; Ruff, format, mypy, compileall and Alembic pass at `0013_financial_indicators`. Frontend Vitest 74/74; production build passes (known ~1.21 MB main-chunk warning); ESLint 0 errors / 77 existing warnings; Playwright 15/15. Browser QA used Playwright headless because Chrome DevTools MCP was unavailable. Manual QA is pending.
- **S4-07 manual QA:** open `/app/dashboard` for a company with two confirmed periods and verify KPIs, chart and saved indicators; switch to another owned company and confirm no stale values; check a company with no saved records and the empty states; force a temporary dashboard API error and use Retry; enter Tour and verify reference data remains labeled and no real company dashboard request is made; revisit the previous financial confirmation/detail flow.
- **UE-S4-08 checkpoint:** Migration `0014_obligation_catalog` seeds the five obligation catalog entries already present in the UI. `GET /api/v1/companies/{company_id}/obligations/applicability?as_of=YYYY-MM-DD` is authenticated and owner-scoped, returns the active catalog and evaluates profile/ninth-digit conditions against inclusive rule validity. Effective normative parameters are date-scoped; formula references use explicit `${CODE}` placeholders and are never executed. Missing profile data, parameters, unvalidated formulas, ambiguous priority, or absent rules return `INDETERMINADA`; no tax rules were seeded or activated before domain review. D02 remains OPEN; no `formulario` field was added.
- **S4-08 verification:** backend `check.py` 7/7; pytest 257/257; Ruff, format, mypy, compileall, Alembic single-head and current all pass. `safe_dev` and the disposable test database are at `0014_obligation_catalog`. No frontend integration was made in this backend phase; browser E2E is not applicable to the new endpoint, which is covered by API integration tests. Manual QA remains pending.
- **S4-08 manual QA:** query the endpoint for an owned company and confirm catalog items; try another company's ID and confirm it is hidden; test rule start/end dates and ninth-digit boundaries with reviewed fixtures; remove/expire a referenced parameter and confirm `INDETERMINADA`; verify unreviewed formulas stay inactive and no `formulario` claim appears; revisit S4-07 dashboard and its empty state.
- **Proximo paso exacto:** UE-S4-09, obligation generation/calendar/compliance. D02 (`formulario` persisted vs derived copy) remains open; keep it out of the contract until an authorized product decision is recorded.
- **UE-S4-05 checkpoint:** Migration `0013_financial_indicators` seeds 23 validated MVP indicators and 12 derived magnitudes, persists configurable compatibility thresholds, makes result values nullable only for `NO_DISPONIBLE`, and stores immutable formula/version plus derived-formula snapshots. Confirmation calculates and inserts results in the same transaction; a nested authenticated read endpoint exposes saved history. `/app/indicadores` now loads real financial records/results and shows a recoverable provisional-view warning if the result endpoint is unavailable.
- **D39:** Thresholds use the current UI cutoffs until the admin editor exposes them; industry percentiles remain comparison data. The two formula differences between `semilla.json` and current UI formulas are recorded in `14_DECISIONS_GATES.md`.
- **S4-05 verification:** `backend/check.py` 7/7; pytest 231/231, including disposable migration downgrade/upgrade; `safe_dev` and `safe_test` at `0013_financial_indicators`; frontend Vitest 68/68, production build PASS (existing ~1.2 MB chunk warning), ESLint 0 errors/78 existing warnings, Playwright 13/13. Browser integration used Playwright headless because the required Node REPL tool for in-app Chrome DevTools was not available. S4-05 manual QA remains pending.
- **S4-05 manual QA:** Confirm a balanced record with the known fixture and check LIQ_01=4.00 and GES_04=18.25; refresh and confirm the same version/formula snapshots remain; confirm an all-zero record and verify denominator-based results display `No disponible`; verify a draft returns `FINANCIAL_INDICATORS_NOT_AVAILABLE` and another owner's company cannot read results; review `/app/indicadores` copy and the prior financial confirmation flow.
- **UE-S1-04:** login real en `POST /api/v1/auth/login`, sesion opaca almacenada solo como SHA-256 en `sesion_usuario`, restauracion en `GET /api/v1/auth/me` y revocacion en `POST /api/v1/auth/logout`. Cookie `HttpOnly`, SameSite y Secure segun ambiente; login/logout protegidos por double-submit CSRF y rotacion CSRF al login. Se requiere correo verificado antes de crear sesion.
- **Politica D23:** sesion normal de 12 horas con cookie de navegador (sin Max-Age); Recuerdame dura 14 dias y persiste cookie por el mismo plazo. Valores configurables dentro de limites tipados.
- **Politica D24:** cuenta no verificada recibe `EMAIL_NOT_VERIFIED` despues de validar la contrasena; usuario inexistente, bloqueado o contrasena incorrecta comparten `INVALID_CREDENTIALS` y el mismo mensaje.
- **Frontend:** eliminado mock de login y el usuario auth de localStorage; identidad en memoria restaurada via `/auth/me`. Login real recoge correo/contrasena/Recuerdame, rutas privadas esperan el chequeo y logout invalida cookie en servidor.
- **Backend:** `python check.py` 7/7; pytest 149/149; Ruff, format, mypy, compileall y Alembic PASS. No hubo cambio de esquema.
- **Frontend:** Vitest 20/20; lint PASS (0 errores, 78 warnings heredados); build PASS con warning de bundle principal ~1.15 MB.
- **Browser QA:** Chrome headless con Playwright (fallback documentado por falta de Chrome DevTools MCP/node_repl), viewport 390x844. Registro/verificacion/replay, credencial incorrecta, login, dashboard, refresh, sin token en localStorage, logout y ruta protegida: PASS 1/1; cero excepciones JavaScript. Respuestas HTTP 400/401 corresponden a casos negativos esperados. Cleanup deja sin cuentas QA en `safe_dev`.
- **Commit UE-S1-04:** `5a00988`.
- **Proximo paso exacto:** UE-S3-05, tutoriales para Usuario Empresa.

### UE-S3-01 - checkpoint 2026-09-29

- D31 closes the plan pricing/limits gate from the current admin seed (`frontend/src/portal/admin/data/semilla.json`), cross-checked against `frontend/src/lib/plans-data.ts`: Esencial $29/1 company/5 simulations, Crecimiento $59/3/20, Corporativo $119/10/999 (the existing 999 sentinel means unlimited). Trials: 7/14/14 days. All prices are USD.
- Migration `0007_plan_catalog_entitlements` seeds the canonical three plans, eight modules, 22 plan/module grants and 12 limits with deterministic reserved IDs. It fails before mutation if a matching code or reserved ID already exists; downgrade refuses to remove plans with subscriptions or modules used by another plan.
- Added public `GET /api/v1/public/plans` and authenticated `GET /api/v1/me/entitlements`. The central billing service resolves the current subscription, modules and limits; inactive/expired/missing plans grant no access. Cancelled plans retain access through their explicit period end only.
- Company creation enforces the active plan's company quota server-side and serializes concurrent quota checks per user. Company registration tests now create plan-backed fixtures; the next phase creates real trials for new accounts.
- The public pricing cards and plan screens consume backend price and quota values, retaining existing editorial copy. A catalog failure shows a recoverable message and does not fall back to stale static prices.
- Backend: pytest 184/184; Ruff, mypy and compileall PASS. Migration tests cover seed totals and a full downgrade/upgrade on the disposable DB. Development Alembic is at `0007_plan_catalog_entitlements`.
- Frontend: Vitest 34/34; ESLint 0 errors/78 existing warnings; build PASS (bundle warning ~1.17 MB). Playwright catalog browser QA 2/2 PASS: actual public prices/limits, plus recoverable 503 with no stale prices.
- User/manual QA remains pending for this phase and earlier phases as requested. Feature commit: `4f2c5d7` (`feat(ue-s3-01): planes y entitlements desde base de datos`).

### UE-S3-02 - checkpoint 2026-09-29

- D32 cierra el trial y la politica de cambios: primera autenticacion exitosa con correo verificado crea un trial ESENCIAL de 7 dias; cambio sin prorrateo al siguiente ciclo, condicionado a renovacion automatica activa, y se puede deshacer mientras este pendiente.
- Migration `0008_subscription_plan_lifecycle` agrega el cambio de plan futuro con constraint pareado para plan/fecha. La expiracion pasa PRUEBA/ACTIVA/CANCELADA a VENCIDA y limpia cambios pendientes. Cancelar tambien limpia el cambio futuro.
- El login de una cuenta Empresa verificada crea un solo trial aunque se repitan sesiones; `GET /api/v1/me/subscription`, renewal PATCH, cancel POST, change-plan POST y undo DELETE aplican ownership de cuenta, rol Empresa y CSRF en mutaciones.
- La UI de suscripcion muestra estado/fechas reales y maneja errores recuperables; cambiar de plan conserva el vigente hasta el siguiente ciclo, y Mi plan permite deshacer la programacion.
- Backend: `check.py` 7/7; pytest 189/189; Ruff, formato, mypy, compileall y Alembic PASS. La suite se ejecuto con basetemp dentro del workspace para evitar restricciones de cleanup en `%TEMP%`. `safe_dev` queda en 0008.
- Frontend: Vitest 36/36; ESLint 0 errores/78 warnings heredados; build PASS (bundle principal ~1.17 MB). Playwright de suscripciones 2/2 PASS, sin errores de pagina.
- QA manual sigue pendiente para el final. Probar trial al primer login y tras logout/login, fechas, activar/desactivar renovacion, cancelacion con acceso hasta fin de periodo, cambio de plan y deshacerlo, ademas de validar el copy en pantallas existentes.
- Feature y documentacion se registran en commits separados; la siguiente fase es UE-S3-03.

### UE-S2-03 - checkpoint 2026-09-29

- Migration `0006_session_active_company` stores active company per opaque server session; existing sessions backfill to the owner's first active company. `safe_dev` is at revision 0006.
- `GET /api/v1/companies` remains owner-scoped and now returns status, structure/activity IDs and the active marker for this session. `POST /{id}/activate` verifies ownership and ACTIVA state and updates only the calling session. Company registration activates the newly created company for that session.
- `PATCH /api/v1/companies/{id}` supports partial updates for business, contact, representative, structure, tax regime, economic activity and fiscal details; it rejects foreign IDs, inactive references, incompatible person/regime pairs and unconfirmed sensitive changes. Activity and industry cluster references update together. Audit values never contain representative ID.
- The portal restores the active company from the API, calls the activation endpoint from CompanySwitcher, displays recoverable errors, loads persisted company edits, and offers matching structure options from backend catalogs. API calls carry CSRF.
- D29 chooses the server session as active-context storage. Migration downgrade refuses to discard active session references.
- Backend `check.py`: 7/7 gates; pytest 177/177; Ruff, format, mypy, compileall and Alembic PASS. Focused tests cover per-session context, cross-owner and inactive IDs, partial edits, confirmation gates, structure/regime compatibility, representative audit redaction and migration integrity.
- Frontend: Vitest 32/32; ESLint 0 errors/78 inherited warnings; production build PASS (main bundle ~1.17 MB). Browser QA for multi-session switching and editing remains pending for final manual review.
- Commit: `38340ab` (`feat(ue-s2-03): gestionar empresa activa por sesion`).

### UE-S2-04 - checkpoint 2026-09-29

- D30 selects the existing curated fixture `frontend/src/portal/data/semilla-portal.ts` as the single source of Tour content. No demo finance data is copied into PostgreSQL.
- Added authenticated `GET /api/v1/tour/company-demo`. It permits only Empresa accounts with no company records and returns `is_demo`, `read_only`, the fixture path and an explicit fictional-data notice. Accounts with a registered company receive `COMPANY_ALREADY_REGISTERED`; other roles are forbidden. The route defines no write methods.
- The portal only enables Tour after the backend marker succeeds. It labels fixture data as fictional/reference, makes the page content inert while allowing navigation, blocks the company switcher, offers a retry after context failure and preserves the real company-registration path.
- Integration tests verify unauthenticated denial, registered-company denial, all mutation methods returning 405, and no company rows after attempted writes. Frontend client test verifies marker retrieval.
- Backend `check.py`: 7/7 gates; pytest 179/179; Ruff, format, mypy, compileall and Alembic PASS. No migration was needed.
- Frontend: Vitest 33/33; ESLint 0 errors/78 inherited warnings; production build PASS (main bundle ~1.17 MB). Playwright headless: 1/1 PASS at desktop viewport, including injected 503 recovery, referential Tour label, inert edit control, real registration CTA, zero write requests, expected HTTP error classification and no JavaScript/Console errors.
- Manual QA for Tour and accumulated phases remains pending for final review.
- Commit: `2952714` (`feat(ue-s2-04): modo tour sin empresa`).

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


### UE-S1-02 - evidencia de fase

- Baseline anterior: backend 129 tests; frontend 16 tests. `safe_dev` estaba en revision 0001, sin roles ni documentos legales publicados.
- TDD RED: POST de registro respondia 404 antes de implementar la ruta. Se cubren alta, email duplicado sin distinguir mayusculas, contrasena debil, consentimiento requerido y mass assignment.
- `python check.py`: 7/7; pytest 135/135. Frontend Vitest 21/21, lint 0 errores/77 warnings heredados y build PASS.
- Migracion 0002: upgrade/downgrade/upgrade en `safe_test`; upgrade en `safe_dev`, revision 0002 y catalogos ADMIN/EMPRESA/COLABORADOR + TERMINOS/PRIVACIDAD 1.0.
- Browser QA se cubrio en UE-S1-03 mediante Playwright; QA manual de usuario pendiente para el cierre.

### UE-S1-03 - evidencia de fase

- Baseline: backend 135/135, `check.py` 7/7; frontend 21/21, lint 0 errores/77 warnings y build PASS. `token_usuario`, enum, constraint de hash, expiracion e indice ya estaban en el baseline; no se creo migracion.
- TDD RED: alta no persistia token y `/auth/verify-email` no existia. Tests verifican hash persistido, token ausente de respuesta/logs, TTL, expiracion, replay, payload extra, auditoria y rollback si falla la entrega.
- Backend final: `python check.py` 7/7, pytest 141/141; Ruff, formato, mypy, compileall y Alembic PASS. Frontend Vitest 24/24, lint 0/77 warnings, build PASS.
- Playwright con Chrome local (fallback por falta de Chrome DevTools MCP): viewport 390x844; alta, acceptance legal, link local, verify, refresh y replay: PASS 1/1. Se detecto y arreglo doble POST bajo React StrictMode; ahora una request 200, sin request en refresh, replay 400. Sin errores JS; el navegador muestra el fallo HTTP 400 esperado para el caso negativo.
- E2E limpio: `safe_dev` sigue en revision 0002, cero cuentas `qa-*`; solo se borraron archivos del sink de tests `duplicado-*`.
- User QA sigue pendiente para el final: alta, abrir enlace del sink, verificar, recargar y reutilizar enlace para confirmar rechazo.

### UE-S1-05 — checkpoint 2026-09-29

- Fase implementada y verificada; D25 cierra la elección de TOTP en `14_DECISIONS_GATES.md`. El usuario instruyó continuar el roadmap sin detenerse a esperar QA manual; QA de aceptación humana permanece pendiente para revisión final.
- Backend: solicitudes de recuperación anti-enumeración, token de un solo uso con hash/expiración, restablecer/cambiar contraseña con revocación de sesiones; perfil con cambio de correo y nueva verificación; preferencias persistidas con auditoría; MFA TOTP con secreto cifrado pgcrypto y bloqueo de replay.
- Migración `0003_totp_account_security`; `safe_dev` y la base desechable están en head.
- Frontend: recuperación y reset, formularios de cuenta, preferencias persistidas, cambio de contraseña y enrollment/login MFA integrados. Corregido un callback recursivo de preferencias detectado al integrar.
- `backend/check.py`: 7/7 puertas; pytest 161/161; Ruff, formato, mypy, compileall, Alembic heads/current PASS.
- Frontend: Vitest 26/26; ESLint 0 errores y 78 warnings heredados; `npm run build` PASS (warning existente de bundle principal ~1.16 MB).
- Playwright Chrome 390x844: registro/verificación/replay, login/logout/refresh, reset por correo, persistencia de notificación tras reload, enrollment MFA y login con TOTP: PASS 1/1; sin errores JS. El E2E espera un periodo TOTP antes del primer login debido a la protección de replay. Cleanup QA reforzado para borrar auditorías donde la cuenta fue actor y preservar safe_dev sin filas QA.
- User QA manual sigue pendiente; realizarlo junto con las fases anteriores al cierre final.
- **Siguiente fase:** `UE-S2-01`, catálogos empresariales y validación RUC.

### UE-S2-01 - checkpoint 2026-09-29

- Public onboarding catalogs from PostgreSQL: economic activity, corporate structure, taxpayer type, regime, province, and yes/no choices. Deterministic seed contains the existing frontend subset, not a complete CIIU catalog.
- POST /api/v1/catalogs/company-onboarding/validate-ruc requires session and CSRF. It accepts only 13 ASCII digits ending in 001 and does not claim SRI assignment or validity. D26 records the scope and official sources.
- Migration 0004_company_onboarding_catalogs uses deterministic IDs, ON CONFLICT DO NOTHING, and a downgrade limited to its own seed rows.
- Registration screen loads backend catalogs, can retry failures, blocks advancement when catalogs are unavailable, and displays recoverable server RUC errors.
- backend/check.py: 7/7 gates; pytest 166/166; Ruff, formatting, mypy, compileall, and Alembic heads/current PASS. safe_dev at 0004 head.
- Frontend: Vitest 28/28; ESLint 0 errors/78 inherited warnings; production build PASS (main bundle about 1.16 MB).
- Playwright Chrome: full E2E 1/1 PASS, including account/MFA flow and onboarding catalogs with invalid and valid RUC; request assertions passed.
- Manual user QA remains pending for the accumulated phases, following the instruction to keep going.
- Commit: 341f2e6.

### UE-S2-02 - checkpoint 2026-09-29

- Added authenticated, CSRF-protected POST /api/v1/companies. The server validates required fields, verifies the company role, checks active catalog references and person/regime compatibility, performs conservative RUC format validation, and returns a stable conflict for duplicate RUC.
- Company, normalized legal representative, audit events, and system log share one transaction. An injected representative insert failure verified rollback of the company and audit records.
- Added GET /api/v1/companies scoped to the authenticated account. It returns only owned companies; other accounts get an empty list. PortalDataContext reloads those records after refresh so the saved company summary survives navigation and reload.
- Migration 0005_guided_company_registration adds the representative relation, withholding-agent field, and default industry clusters that satisfy legacy company constraints. safe_dev is at revision 0005.
- D01 was closed from the existing UI contract: legal representative is required. Representative ID is absent from create response and audit; owned-company GET is the only API response containing it. No checksum is claimed.
- D27 records employee-band company size as an operational estimate, not a statutory Ecuador classification. D28 records INICIO as a technical default because the wizard does not collect business stage.
- Backend: check.py 7/7; pytest 175/175; Ruff, formatting, mypy, compileall, and Alembic heads/current PASS. Migration downgrade-to-base and upgrade-to-head round trip PASS.
- Frontend: Vitest 30/30; ESLint 0 errors/78 inherited warnings; production build PASS (main bundle ~1.16 MB).
- Playwright Chrome headless: 1/1 PASS (25.8 sec). Full account, verification, recovery, MFA, registration flow, invalid RUC recovery, successful POST, and page reload with server-hydrated company. No JS errors; cleanup verified safe_dev has 0 QA accounts and 0 QA companies.
- User manual QA remains pending together with previous phases under the instruction to continue without waiting.
- Commit: 734c5a0 (`feat(ue-s2-02): registro empresarial persistido`).



### UE-S3-03 - checkpoint 2026-09-29

- Gateway `SAFE_MOCK` y API autenticada/CSRF de metodos de pago; PAN/CVC se reciben solo en memoria y nunca se persisten ni exponen. Respuestas presentan token opaco solo indirectamente (marca, ultimos cuatro y expiracion).
- Migracion `0009_metodo_default_unique` depura defaults activos duplicados y crea indice unico parcial por cuenta. Borrado tombstone limpia el token, desconecta suscripcion y reasigna default; se bloquea borrar el ultimo metodo.
- Portal conectado a API de metodos; panel de plan lee default desde backend. Expiracion compara con mes/anio real del sistema.
- Backend: `check.py` 7/7; pytest 192/192; Ruff, format, mypy, compileall y Alembic PASS. `safe_dev` en revision 0009.
- Frontend: Vitest 40/40; ESLint 0 errores/78 warnings heredados; build PASS (aviso de bundle grande existente). Playwright Chrome focal: metodos de pago 2/2 PASS; agrega tarjeta, cambia default, edita expiracion, elimina y confirma no exposicion de datos.
- La regresion E2E completa ejecuto 8 pruebas previamente; planes fallaba por selector ambiguo y se corrigio. El E2E de registro/MFA que habia quedado pendiente se ejecuto el 2026-09-29 y paso 1/1, incluido el llenado del campo de contrasena en Configuracion y el inicio de sesion con TOTP. La limpieza del E2E elimina pago/suscripcion/metodos antes de la cuenta y esta restringida a `safe_dev` y `qa-*@example.org`.
- Commits: `8228939` (`feat(ue-s3-03): persistir metodos de pago tokenizados`), `63c138d` (`feat(ue-s3-03): conectar metodos de pago al portal`). QA manual de esta y fases previas pendiente.
- **Siguiente fase:** `UE-S3-04`.


### UE-S3-04 - checkpoint 2026-09-29

- Checkout de renovacion en `POST /api/v1/me/subscription/checkout-intents`: exige sesion, rol Empresa, CSRF, clave `Idempotency-Key`, periodo vencido y medio default vigente. Importe USD se toma del catalogo server-side y se conserva el snapshot del plan y del metodo. Una misma clave/solicitud retorna el mismo pago; una clave reutilizada con otro plan entra en conflicto. Un indice parcial y lock por cuenta impiden mas de un pago pendiente por periodo incluso ante doble click concurrente.
- Webhook local-only en `POST /api/v1/webhooks/payments/SAFE_MOCK`: firma HMAC-SHA256 verificada en tiempo constante sobre el body crudo; event ID deduplicado con hash. Firma incorrecta se rechaza; pago fallido no activa; un evento aprobado activa solo una suscripcion vencida. Desfase de estado o importe hace rollback. No existe cobro real; provider real continua bloqueado por D06.
- `GET /api/v1/me/payments` devuelve historial propio acotado a 100 entradas. Pantalla de renovacion conserva la clave al reintentar una respuesta de red incierta y el historial muestra pendiente/aprobado/rechazado tras reload.
- Migracion `0010_payment_checkout` agrega snapshot de plan/metodo, clave+hash de idempotencia, indice para un unico intento pendiente, indice unico de clave y tabla de eventos mock. Redondeo/dedupe de intentos anteriores queda limitado a pagos pendientes de suscripcion. `safe_dev` y la base desechable estan en head.
- Backend final: `check.py` 7/7; pytest 198/198; Ruff, format, mypy, compileall y Alembic heads/current PASS. `safe_dev` en `0010_payment_checkout` (head); downgrade/upgrade completo paso en la base desechable. Ruff/mypy/compileall pasan en archivos focales.
- Frontend: Vitest 42/42, build PASS, ESLint sin errores (78 warnings heredados). Playwright E2E serial completo: 9/9 PASS; incluye alta/verificacion, Tour, catálogos/RUC, preferencias tras reload, enrollment/login MFA, métodos de pago, checkout idempotente, historial, suscripción y planes. El E2E ahora registra empresa antes de probar ajustes de seguridad, porque el modo Tour bloquea controles de cuenta; Playwright queda con un worker para evitar falsos fallos por concurrencia entre archivos.
- QA manual permanece pendiente.
- **Siguiente fase:** `UE-S3-05`.

### UE-S3-05 - checkpoint 2026-09-29

- Added authenticated `GET /api/v1/me/tutorials`, limited to active Empresa sessions and a maximum of 200 records. The query returns only `PUBLICADO` rows with audience exactly `EMPRESA`; hidden, draft, collaborator and other-audience rows never reach this response.
- The endpoint reports a missing/blank media URL as `recurso_disponible=false` and `url_video=null` while retaining the published catalog entry. No schema change or tutorial content seed was needed; the existing `video_tutorial` table is the source.
- The Empresa portal now loads the catalog from the API, derives extra category filters from returned data, and keeps the existing search and category behavior. Load failures have a retry action. The video dialog plays a provided media URL and shows a recoverable state when a URL is absent or playback fails. The static company mock is no longer used by this screen.
- Hosting decision D08 remains open for production object storage/provider selection. This phase uses only the URL already stored with each tutorial; no external hosting account or bucket was selected or provisioned.
- Backend: `check.py` 7/7; pytest 200/200; Ruff, format, mypy, compileall and Alembic heads/current PASS. No migration; `safe_dev` remains at `0010_payment_checkout`.
- Frontend: Vitest 45/45; ESLint 0 errors and 78 inherited warnings; production build PASS (existing main chunk warning, about 1.18 MB). Playwright serial regression 10/10 PASS. Tutorial browser QA verified recoverable 503 then successful retry, audience data rendering, search/category filter, missing media state, refresh, expected requests, and zero page/console errors. Chrome DevTools MCP was unavailable; Playwright headless was used as the documented fallback.
- Manual QA remains pending. Suggested checks: sign in as Empresa and open `/app/tutoriales`; search by title/description and filter an existing plus a database-defined category; open a working media URL and a published record without a URL; refresh and verify a recoverable catalog error can be retried; confirm an unauthenticated request is denied.
- **Siguiente fase:** `UE-S4-01`.

### UE-S4-01 - checkpoint 2026-09-29

- Decision D35 closes the complementary-field mapping from the existing `RegistroFinanciero` keys to financial concept codes. The seven additional fields map to `COMPRAS_PERIODO`, `CAPEX`, `DEPRECIACION`, `NUMERO_EMPLEADOS_PERIODO`, `COSTO_LABORAL`, `GASTO_ID` and `UNIDADES_VENDIDAS`; calculated `UTILIDAD_NETA` is not a capture field. `INVENTARIOS` follows the current admin fixture's cluster rules.
- Migration `0011_financial_input_concepts` seeds 31 canonical input concepts using reserved UUIDs, numeric/integer types, units, order and validation metadata. Inventory is not universal: Manufacturing and Commerce require it; Services may include it optionally. Migration conflicts fail before mutation; downgrade refuses removal if persisted financial values reference these concepts.
- Added authenticated `GET /api/v1/me/financial-input-schema`. It uses the calling session's active company, rejects non-Empresa roles or accounts without an active company, selects only active concepts, and assembles universal plus matching cluster concepts. `safe_dev` is at `0011_financial_input_concepts`.
- `NuevaCargaScreen` now loads and groups fields from that schema, using database labels and validation rules; inactive and cluster-unavailable concepts are omitted. It waits until active-company context is restored, deduplicates the StrictMode request, and shows retry/empty-configuration states. Existing draft saving is still the local mock and moves to UE-S4-02.
- Backend: `check.py` 7/7; pytest 203/203; Ruff, format, mypy, compileall and Alembic heads/current PASS. The disposable database rebuilt from base and passed downgrade/upgrade with the new seed.
- Frontend: Vitest 48/48; ESLint 0 errors and 78 existing warnings; production build PASS (existing main chunk warning, about 1.18 MB). Playwright serial regression 11/11 PASS; final focused wizard browser QA 1/1 PASS after refresh. The browser test verified one request per load, 503 recovery, DB-driven field labels, inactive field omission, and zero page/console errors. Chrome DevTools MCP was unavailable; Playwright headless was used as fallback.
- Manual QA remains pending. Suggested checks: change active company/industry and inspect the field list; verify inventory availability/required status for Manufacturing, Commerce and Services; deactivate a concept and confirm it disappears after refresh; verify schema load failure is recoverable; confirm saving still behaves as documented for the current phase (local draft only).
- **Siguiente fase:** `UE-S4-02`.

### UE-S4-02 - checkpoint 2026-09-29

- D36 fija el contrato de borradores por empresa y periodo mensual. `PUT /api/v1/companies/{company_id}/financial-drafts` valida rol y ownership, CSRF, periodo, conceptos activos del cluster, obligatoriedad, rango, precisión y tipo entero. Decimales entran como strings y se convierten con `Decimal`; el servidor calcula `UTILIDAD_NETA` y deriva el snapshot de cluster.
- Guardar varias veces es un upsert idempotente del BORRADOR existente. El advisory lock serializa guardados simultáneos y `0012_financial_draft_idx` crea un índice parcial único por empresa/periodo. Los inputs se guardan en columnas de `registro_financiero` o en `valor_financiero` según D35; los errores de validación no dejan filas parciales.
- Endpoints de lectura: `GET /api/v1/me/financial-drafts` lista los borradores de la empresa activa; `GET /api/v1/companies/{company_id}/financial-drafts/{draft_id}` hidrata una edición propia. No se aceptan estado, versión ni snapshot controlados por el cliente.
- El portal guarda con CSRF, presenta errores recuperables y vuelve a hidratar lista, detalle y URL directa tras recargar. Las filas remotas sustituyen borradores locales del mismo periodo y se preservan los registros locales de otros estados.
- Migración `0012_financial_draft_idx` hace preflight de duplicados y protege el límite de un solo borrador editable por periodo. Upgrade limpio, downgrade y upgrade completos pasan en la base desechable; `safe_dev` está en head `0012_financial_draft_idx`.
- TDD/API: cuatro tests cubren guardar/editar idempotente, decimales con cuatro posiciones, guardados concurrentes, borrador parcial permitido/requerido por cluster, precisión/negativos/periodo/concepto inválidos, ownership, rol, CSRF, payload manipulado y ausencia de commits parciales. Backend final: `check.py` 7/7; pytest 207/207; Ruff, formato, mypy, compileall y Alembic PASS.
- Frontend: Vitest 51/51; build PASS (aviso preexistente del bundle principal ~1.19 MB); ESLint 0 errores y 78 avisos heredados. Playwright serial 12/12 PASS; el E2E nuevo verifica guardado 503 recuperable, éxito, listado tras refresh, edición en URL directa y cero errores de página/consola. Chrome DevTools MCP no está disponible; se usó Playwright headless.
- QA manual queda pendiente para el cierre final, según instrucción de continuar sin esperar. Probar: (1) guardar un periodo Servicios con CAPEX `1.2345`, refrescar y reabrir la URL de edición; (2) guardar el mismo periodo otra vez y comprobar que actualiza la misma fila; (3) en Manufactura/Comercio omitir inventarios y confirmar bloqueo, y en Servicios confirmar que se permite; (4) provocar un fallo temporal de guardado y usar el reintento; (5) intentar abrir el ID de otra empresa/cuenta y confirmar que no expone datos; (6) revisar que el copy y la presentación existente del wizard se mantienen.
- Commits de fase y checkpoint: `feat(ue-s4-02): borradores financieros por periodo` y `docs(ue-s4-02): registrar persistencia y validaciones`.
- **Siguiente fase:** `UE-S4-03`.


### UE-S4-03 - checkpoint 2026-09-29

- D37 cierra el gate de tolerancia: se sigue el trigger heredado de PostgreSQL, que permite ABS(descuadre_balance) <= USD 1.00; con 1.01 la confirmacion se rechaza. No se redondean componentes de entrada antes de evaluar el balance; la escala de importes sigue en dos decimales.
- Se agregaron POST /api/v1/companies/{company_id}/financial-drafts/{draft_id}/confirm, GET /api/v1/me/financial-records y GET /api/v1/companies/{company_id}/financial-records/{record_id}. Confirmacion exige sesion Empresa propietaria, empresa activa y CSRF; serializa por empresa/periodo con el advisory lock del guardado y bloquea la fila. Repetir confirmacion es idempotente, un registro reemplazado no se reactiva y el trigger/versionamiento conserva el historial.
- Se confirmo que el indice parcial preexistente uq_rf_empresa_periodo_vigente y los triggers del baseline cubren una sola version VIGENTE y la inmutabilidad de versiones historicas; no se necesito migracion. safe_dev continua en 0012_financial_draft_idx.
- UI: la tolerancia del wizard y los diagnosticos comparten USD 1.00; finalizar guarda y confirma por API, muestra error recuperable y el detalle/listado leen todas las versiones remotas.
- Backend: tests enfocados de confirmacion 4/4; check.py 7/7; pytest 211/211; Ruff, formato, mypy, compileall y Alembic PASS. Cobertura añadida: idempotencia, limite 1.00/1.01, reemplazo/historial inmutable, confirmacion concurrente, ownership/rol/CSRF y sin commit parcial.
- Frontend: Vitest 55/55, build PASS (warning existente de chunk principal ~1.19 MB), ESLint 0 errores/78 warnings heredados, Playwright serial 13/13. QA headless verifico guardado+confirmacion, fallo 503 recuperable y reintento, VIGENTE tras navegacion/refresco, listado/detalle y cero errores de pagina o consola. Chrome DevTools MCP no esta disponible en esta sesion; se uso el fallback Playwright indicado en el plan.
- Revision independiente detecto estado local obsoleto, reintento que podia crear otra version tras perderse la respuesta y un falso rechazo del limite por IEEE-754; se corrigieron con ID de confirmacion pendiente, sincronizacion del contexto y aritmetica decimal exacta en centavos. Las pruebas reprodujeron cada hallazgo antes del fix.
- QA manual pendiente para el final: confirmar un periodo con discrepancia USD 1.00 y verificar VIGENTE; probar USD 1.01 y comprobar rechazo sin cambiar estado; confirmar otra version del periodo y verificar que la anterior queda REEMPLAZADO y conserva valores; abrir/refrescar el detalle historico; validar denegacion entre empresas y revisar que el copy preexistente del wizard no cambio fuera de la nota de tolerancia.
- Commits: feat(ue-s4-03): confirmar y versionar registros financieros; docs(ue-s4-03): registrar tolerancia y QA pendiente; fix(ue-s4-03): hacer robusta la confirmacion financiera.
- Siguiente fase: UE-S4-04.


### UE-S4-04 - checkpoint 2026-09-29

- D38 cierra el gate del parser: el vocabulario financiero observado en magnitudes derivadas e indicadores solo necesita numeros decimales, variables ASCII en mayuscula, parentesis y operaciones +, -, * y /. No se admiten funciones; las funciones de formulas de obligaciones pertenecen a otras fases. Division entre cero conserva el resultado previo de 0.
- Se agrego un parser recursivo que construye AST tipado y evalua nodos permitidos sin eval/exec. Rechaza sintaxis JS/propiedades/llamadas, variables desconocidas, resultados no finitos, formula mayor a 512 caracteres, mas de 256 tokens o mas de 32 niveles anidados.
- Los indicadores y magnitudes derivadas del calculo financiero existente ahora se expresan como formulas y se evalua con el interprete seguro. No hubo migracion ni cambio backend; safe_dev sigue en 0012_financial_draft_idx.
- Tests parser: 11 casos de AST/precedencia, expresiones golden de la semilla, division por cero, variable desconocida, payloads ejecutables y limites. Calculo: 3 tests de tolerancia exacta y resultados golden de indicadores.
- Backend: check.py 7/7; pytest 211/211; Ruff, formato, mypy, compileall y Alembic PASS. Sin cambios backend; validacion completa repetida.
- Frontend: Vitest 67/67; build PASS (warning existente de bundle principal ~1.20 MB); ESLint 0 errores/78 warnings heredados; Playwright serial 13/13 PASS. El QA headless ejercito detalles financieros, refresco y estados tras la fase previa; Chrome DevTools MCP no esta disponible, se uso el fallback Playwright.
- QA manual pendiente para el final: abrir un detalle financiero y comparar LIQ_01, LIQ_02, SOL_01, REN_04 y REN_08 con las formulas de referencia; verificar cero como resultado de denominador cero en una empresa sin saldos relevantes; refrescar y confirmar valores estables; repetir una confirmacion financiera y verificar que el parser no altero el estado/versionado de S4-03; revisar que las pantallas conservan su diseno/copy.
- Commits: feat(ue-s4-04): agregar parser financiero seguro y docs(ue-s4-04): registrar gramatica y validaciones.
- Siguiente fase: UE-S4-05.

### UE-S4-06 - checkpoint 2026-09-29

- D40 cierra la fuente de benchmarks: `safe_dev` no tiene benchmarks activos y la semilla está sin procedencia verificable. Solo se comparan referencias activas compatibles con cluster/tamaño/periodo y con fuente y muestra válidas; sin match se informa “Sin benchmark aplicable” y no se extrapola fuera de P10–P90.
- Se añadieron comparación de registros confirmados y consulta paginada de historial persistido, ambos con ownership server-side. Valores, variaciones, semáforos, percentiles y charts en Indicadores, Todos y Comparar leen los resultados guardados. No se requirió migración; bases siguen en `0013_financial_indicators`.
- La revisión independiente detectó series históricas desalineadas cuando faltan valores. Se corrigió conservando el índice temporal y cortando líneas en huecos; nuevos tests cubren alineación y segmentación. También se corrigió la carrera de contexto de empresa al cargar un detalle tras refresh.
- Backend: `check.py` 7/7 y pytest 240/240; Ruff, formato, mypy, compileall y Alembic PASS. Pruebas nuevas cubren interpolación, orden, límites percentiles, fecha/vigencia, ausencia de benchmark, ownership y validación de historial.
- Frontend: Vitest 73/73; build PASS (aviso conocido de chunk principal ~1.20 MB); ESLint 0 errores y 77 warnings preexistentes; Playwright 14/14. El E2E financiero focal también pasó 3/3. El primer E2E integral dio un timeout transitorio de correo bajo carga; pasó 1/1 al aislarlo y el segundo pase integral quedó verde.
- Browser QA: Chrome DevTools MCP no está disponible en este entorno; Playwright headless se usó como fallback documentado. Los E2E verificaron comparación con y sin benchmark, refresh financiero, reintento 503, historial persistido y ausencia de errores JS en el flujo focal.
- QA manual pendiente para el cierre final: comparar dos periodos con y sin benchmark; revisar fuente, muestra y percentil; comprobar “Sin benchmark aplicable”; cambiar de empresa y confirmar que no persiste el historial anterior; refrescar y revisar charts con periodos faltantes; revisar copy/diseño y flujos S4-05.
- Commits: `feat(ue-s4-06): comparar historial y benchmarks sectoriales` y fixes/registros asociados.
- Siguiente fase: UE-S4-07.
