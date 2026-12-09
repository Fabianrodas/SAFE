# Plan de cambios arquitectónicos de SAFE

Plan derivado de [ANALISIS_ARQUITECTONICO.md](ANALISIS_ARQUITECTONICO.md) (base `7659c79a`, 2026-12-08). Los IDs (`DAT-01`, `EMP-01`…) remiten a ese documento; los nuevos de esta pasada usan el prefijo `N-`. Alcance: SAFE como aplicación **local**.

## 0. Antes de empezar

### 0.1 Verificación de los hallazgos «Reportado»

En esta pasada se revisó el código de los hallazgos que el análisis marcaba como «Reportado»:

| ID | Resultado | Evidencia |
|---|---|---|
| `EMP-03` | **Confirmado**. Al cambiar de empresa, Caja conserva `flow` y no vuelve a `loading` hasta que llega la respuesta nueva | `frontend/src/portal/caja/CajaScreen.tsx:93-114` |
| `EMP-04` | **Confirmado** y más grave de lo descrito. La pantalla dice «Se confirma antes de guardar», pero no hay paso de confirmación: `confirmar_datos_sensibles` se envía con el valor calculado | `EmpresaEditarScreen.tsx:144`, `:544` |
| `IDN-06` | **Confirmado**. El step-up bloquea `sesion_usuario` y luego actualiza `usuario`; el cambio de contraseña actualiza `usuario` y luego `sesion_usuario` | `identity/admin_authorization.py:59`, `identity/recovery.py:153-154` |
| `CON-04` (recuperación) | **Confirmado**. No hay cursor del último periodo procesado | `notifications/digests.py` |
| `CON-05` | **Confirmado**. La reversión no compara su fecha con la de la ejecución original. Dos altas simultáneas del saldo inicial chocan en un `INSERT` sin `ON CONFLICT`: el `IntegrityError` sale como 500 y, además, abre una incidencia para los administradores | `cash_flow/service.py:448-510`, `:101-112` |
| `FUN-09` | **Confirmado**. El sondeo solo se detiene en `ENVIADA` o `RECHAZADO`; en caducada, cancelada o reembolsada consulta cada 2,5 s mientras el modal está abierto | `marketplace/ReservaModal.tsx:202-222` |
| `REN-02` | **Confirmado**. El backend devuelve todos los movimientos y Caja filtra en el navegador | `CajaScreen.tsx:116-127` |
| `REN-03` | **Confirmado**. La exportación hace una consulta por registro | `exports/service.py:140` |
| `OPE-05` | **Confirmado**. El runner E2E fuerza el directorio del buzón, pero no `SAFE_EMAIL_BACKEND`: si el entorno trae `smtp`, el E2E enviaría correos reales | `tests/e2e/run_collaborator_browser.py:1058-1068` |
| `INF-06` | **Confirmado**. El escaneo lee el contenido en la cabeza del rango | `scripts/staged_secret_scan.py:65-71` |
| `FUN-08`, `REN-04`, `REN-05`, `DAT-04` (resto) | Siguen como «Reportado». No bloquean ninguna fase; se verifican al abordar su paso | — |

### 0.2 Hallazgos nuevos

| ID | Sev. | Hallazgo | Evidencia |
|---|---|---|---|
| `N-01` | Baja | La sesión dura 12 h fijas y no expira por inactividad (solo se actualiza `ultimo_acceso`) | `core/config.py:191`, `identity/sessions.py:62` |
| `N-02` | Baja | `change_password` lee el hash sin bloquear la fila: dos cambios simultáneos con la contraseña actual correcta se aceptan los dos y gana el último | `identity/recovery.py:140-154` |
| `N-03` | Media | La carrera del saldo inicial de Caja (`CON-05`) produce un 500 que entra en la bandeja de incidencias del administrador como si fuera un fallo del sistema | `cash_flow/service.py:101`, `api/middleware.py` |

Comprobaciones sin hallazgos: `npm audit --omit=dev` da 0 vulnerabilidades, no hay `TODO`/`FIXME` en el código, y el único uso de `localStorage` es la preferencia de tema. `pip-audit` no está instalado en local; lo cubre `security.yml` en CI.

### 0.3 Decisiones del dueño (bloquean los pasos indicados)

| # | Decisión | Recomendación | Bloquea |
|---|---|---|---|
| D1 | ¿Se conserva el Tour? | Sí, aislado en su propio módulo, cargado solo en modo Tour | 2.4 |
| D2 | ¿Qué workflows de CI se conservan? | Conservar `ci.yml` y `security.yml`; E2E manual o semanal; borrar `images.yml` | 3.4 |
| D3 | ¿Cómo se manejan las postulaciones sin ClamAV en local? | Instalar ClamAV en local y documentarlo. No crear un modo sin escaneo | 4.1 |
| D4 | ¿Se mantiene el buzón de desarrollo? | Sí, con bandera explícita y purga | 4.5 |
| D5 | ¿Cómo se identifica la empresa activa? | ID explícito en la ruta en todas las operaciones privadas | 2.1 |
| D6 | ¿Qué capa de datos usa el frontend? | Capa propia mínima sobre el cliente tipado. Adoptar TanStack Query solo si la propia no alcanza | 2.5 |
| D7 | ¿Se reescribe el historial de Git? | No. Basta con reemplazar la foto y aceptar que el historial la conserva. Reescribir obliga a forzar el push | 1.1 |

---

## Fase 0 — Pruebas que no pueden tocar datos reales

Es requisito para todo lo demás. Va en un solo commit.

| Paso | IDs | Cambio | Se verifica con |
|---|---|---|---|
| 0.1 | `DAT-01` | Antes del `DROP SCHEMA`, `reset_public_schema()` consulta `current_database()` y aborta si el nombre no termina en `_test` | Prueba: con `SAFE_TEST_DATABASE_URL` apuntando a una base sin `_test`, el fixture falla **antes** de ejecutar DDL |
| 0.2 | `DAT-02` | El runner E2E usa la misma comprobación: solo admite `safe_test`, nunca `safe_dev` | Ejecutar el runner con `safe_dev` y comprobar que se rechaza |
| 0.3 | `OPE-05` | Pytest y el E2E fuerzan `SAFE_EMAIL_BACKEND` al buzón local | Prueba de configuración |
| 0.4 | `OPE-03` | `check.py` falla si `alembic current` no coincide con la cabeza, o si no hay DSN de pruebas y por eso se omitirían las pruebas de base | Ejecutar `check.py` sin DSN: debe dar rojo |

## Fase 1 — Correcciones acotadas

Cada paso es un commit independiente con su prueba. El orden dentro de la fase es libre.

| Paso | IDs | Cambio | Se verifica con |
|---|---|---|---|
| 1.1 | `PRV-01` | Reemplazar `public/team/fabian.jpg` por una versión sin metadatos y revisar las demás imágenes de `public/` | Prueba que falla si alguna imagen de `public/` tiene EXIF |
| 1.2 | `PRV-02` | La postulación repetida responde con el mismo recibo genérico que una nueva | Prueba: respuesta idéntica en ambos casos |
| 1.3 | `PRV-06` | Neutralizar `= + - @` y tabulador al inicio de los campos libres del CSV de Caja | Prueba unitaria |
| 1.4 | `FUN-02`, `QA-03` | Corregir los 3 textos corruptos y las tildes que faltan («contraseña»); arreglar las pruebas que fijaban el error | Prueba que busca `Ã` en `backend/app` y `frontend/src` |
| 1.5 | `FUN-01`, `FUN-05` | Una sola utilidad de «hoy en Ecuador» para Dashboard, campana, Obligaciones y Caja; quitar `HOY_OBLIGACIONES` del flujo real | Vitest con el reloj fijado a las 20:00 de Ecuador |
| 1.6 | `IDN-01`, `IDN-02`, `N-02` | Cambiar contraseña o correo invalida todos los tokens pendientes en la misma transacción; la emisión de enlaces de recuperación y el cambio de contraseña bloquean la fila del usuario | Pruebas de integración de cada caso |
| 1.7 | `IDN-04` | Token CSRF estable por sesión: el GET reutiliza la cookie existente y el cliente lo cachea | Prueba con dos mutaciones paralelas: ningún 403 |
| 1.8 | `IDN-06` | Orden único de bloqueo (primero `usuario`, luego `sesion_usuario`) en el step-up | Revisión de código y prueba existente del step-up |
| 1.9 | `CON-03` | Publicar un comunicado reparte la fila devuelta por `UPDATE … RETURNING` | Prueba de integración |
| 1.10 | `CON-04` | Ventanas de los resúmenes calculadas en la zona horaria de Ecuador | Prueba unitaria de `_bounds` |
| 1.11 | `CON-05`, `N-03` | La reversión exige una fecha mayor o igual que la de la ejecución original; el alta del saldo inicial usa `ON CONFLICT` y responde 409 | Pruebas de integración |
| 1.12 | `CON-07` | Clave de deduplicación también para el recordatorio de cita del colaborador | Prueba: reprogramar a un horario ya avisado no repite el aviso |
| 1.13 | `OPE-02` | `/health/ready` compara `alembic_version` con la cabeza | Prueba: con la revisión atrasada responde 503 |
| 1.14 | `FUN-06` | El detalle del cierre muestra los indicadores que devuelve el backend, incluidos los que el frontend no conoce | Vitest con un indicador desconocido |
| 1.15 | `FUN-09` | Detener el sondeo en todos los estados terminales | Vitest |
| 1.16 | `EMP-04` | Paso de confirmación explícito al cambiar datos sensibles, como ya promete la pantalla | Vitest: sin confirmar, no se envía |
| 1.17 | `EMP-05` | Marcar el aviso como leído solo después de abrirlo con éxito | Vitest: si falla el cambio de empresa, el aviso queda sin leer |
| 1.18 | `PRV-04` | El placeholder de la clave MFA en `.env.example` es inválido a propósito y la configuración rechaza el valor de ejemplo | Prueba de configuración |
| 1.19 | `IDN-07` | Una sola validación de sesión por petición | Las pruebas de autenticación siguen en verde |

## Fase 2 — Cambios estructurales

Uno a la vez; cada uno con sus pruebas de frontera (`QA-02`) y un E2E completo sobre `safe_test`.

| Paso | IDs | Cambio | Depende de | Se verifica con |
|---|---|---|---|---|
| 2.1 | `EMP-01`, `EMP-02`, `EMP-03` | ID de empresa explícito en las rutas privadas que hoy usan `/me/*`, reautorizado en el servidor; el frontend lo envía siempre; formularios y Caja se reinician cuando cambia el ID | D5, Fase 0 | E2E con dos pestañas y dos empresas: cada escritura queda en la empresa que mostraba su pestaña, comprobado en la base |
| 2.2 | `IDN-03`, `IDN-05` | Columna de versión de credenciales en `usuario`; la sesión guarda la versión con la que se emitió y se rechaza si no coincide. `AuthContext` distingue «sin sesión» de «servicio caído» | 1.6 | Prueba concurrente: un login durante un cambio de contraseña da una sesión inválida. Vitest: un 503 no cierra la sesión |
| 2.3 | `CON-01`, `CON-02` | Token de reclamación en la outbox; los 6 envíos directos pasan a la outbox | — | Prueba: un worker con la reclamación vencida no puede completar el evento. Prueba: si el commit falla, no se envía ningún correo |
| 2.4 | `ARQ-01`, `EMP-06` | Datos del Tour en su propio módulo cargado bajo demanda; ninguna semilla en el flujo real (`PortalDataContext`, `AdminDataContext`, catálogo de Marketplace) | D1 | El build de producción no incluye semillas en los chunks iniciales; E2E del Tour en verde |
| 2.5 | `ARQ-06`, `ARQ-07`, `FUN-07`, `QA-05` | Un cliente tipado por dominio con tipos derivados de OpenAPI; capa de datos con invalidación por empresa; extraer los 33 componentes definidos en el render | D6, 2.1 | `npm run lint` sin avisos `static-components` ni `set-state-in-effect`; `api:check` en verde |
| 2.6 | `CON-06` | El bucle de Marketplace sale de la API y pasa al worker: un solo lugar para el trabajo periódico | 2.3, 4.2 | Recordatorios y vencimientos siguen funcionando con la API reiniciándose (`--reload`) |
| 2.7 | `QA-04` | Cadenas E2E completas con la API real: evento → buzón → enlace → token → base, y evento → campana → contador | 2.3 | E2E en verde sin simular la API |
| 2.8 | `REN-01` | Procesar las imágenes de las postulaciones en un hilo; escanear y guardar fuera de la transacción con bloqueo | — | Prueba existente de postulación más una prueba de que la transacción no espera al escáner |

## Fase 3 — Limpieza

| Paso | IDs | Cambio | Se verifica con |
|---|---|---|---|
| 3.1 | `ARQ-02` | Borrar los 13 archivos del frontend que nadie importa | Build y Vitest en verde |
| 3.2 | `ARQ-03`, `DAT-06` | Borrar `Base`, `get_session`, `EventDispatcher` y `record_event`; `alembic/env.py` sin `target_metadata` y con una nota de que el esquema es solo SQL | `check.py` en verde |
| 3.3 | `INF-04` | Borrar el plan viejo de `docs/superpowers/plans/` | — |
| 3.4 | `INF-01`, `INF-02`, `INF-03`, `INF-06` | Aplicar D2 y documentar el alcance del escaneo de secretos | `gh run list` sin fallos nuevos |
| 3.5 | `DAT-03` | Las migraciones destructivas rechazan el downgrade si hay datos, igual que las 23 que ya lo hacen | Revisión de las 22 migraciones |
| 3.6 | `FUN-10` | Retirar `/me/entitlements` y `/obligations/applicability` si siguen sin uso; exponer en el admin la descarga de archivos de una postulación | `api:check` y pruebas de contrato en verde |
| 3.7 | `ARQ-04` | Romper los 5 ciclos entre módulos con contratos estrechos; el middleware deja de escribir notificaciones directamente | Grafo de imports sin ciclos |

## Fase 4 — Experiencia local y demo

| Paso | IDs | Cambio | Depende de | Se verifica con |
|---|---|---|---|---|
| 4.1 | `FUN-03` | ClamAV local documentado en el README y en `.env.example` | D3 | Una postulación de prueba responde 201 en local |
| 4.2 | `FUN-04`, `OPE-01` | `dev.py` arranca también el worker y, al iniciar, informa qué está listo (API, revisión del esquema, worker, escáner) sin mostrar credenciales | 1.13 | Arranque con el esquema atrasado: `dev.py` lo dice |
| 4.3 | `OPE-04` | El README instala con `uv sync --locked`, igual que CI | — | Instalación limpia siguiendo el README |
| 4.4 | `OPE-06` | Fuentes, avatares e imágenes locales; mapa como enlace en vez de iframe | — | Demo completa sin red |
| 4.5 | `PRV-03`, `DAT-05` | Buzón activado solo con bandera explícita; purga periódica del buzón, de eventos procesados de la outbox, sesiones expiradas, tokens usados y logs antiguos | D4 | Prueba de la purga |
| 4.6 | `DAT-04` | El respaldo incluye la base, los archivos privados y las secuencias, y se guarda fuera del checkout; `.local-backups` entra en `.gitignore` | — | Ensayo de restauración en una base nueva |

## Fase 5 — Rendimiento, solo con medición previa

`REN-02`, `REN-03`, `REN-04`, `REN-05`, `ARQ-05`. Antes de tocar nada, medir con `EXPLAIN ANALYZE` y datos sembrados en volumen (`REN-06`). Solo se corrige lo que la medición muestre lento. Candidatos: filtrar Caja en SQL y agregar la exportación en una sola consulta.

## Aceptado sin cambios (documentar en el README)

| IDs | Por qué se acepta |
|---|---|
| `IDN-08` | Límites en memoria: bastan en local |
| `IDN-09` | Registro y verificación de correo sin CSRF: son públicos y no usan sesión |
| `PRV-05` | Clave MFA enviada a PostgreSQL: no se activa el log de sentencias |
| `PRV-07` | Borrador de registro en `sessionStorage`: se borra al cerrar la pestaña |
| `OPE-07` | Entorno `local` por defecto |
| `N-01` | Sesión de 12 h sin expiración por inactividad |
| `DAT-07` | Downgrade de `0057`: solo afecta datos demo |
| `ARQ-08`, `ARQ-09`, `ARQ-10` | Tamaño de archivos, idioma de los nombres y nombre de `notificacion_empresa`: se revisan solo al tocar esos archivos |
| `INF-05` | `node_modules` en el historial: depende de D7 |
| `QA-01` | Cobertura: medirla una vez para orientar, sin fijar meta |
| `QA-06` | La prueba del seeder ya existe: solo hay que conservarla |

## Reglas de ejecución

- Antes de cualquier prueba, comprobar que `SAFE_DATABASE_URL` apunta a `safe_test`. Nunca usar `safe_dev`.
- No imprimir secretos, URLs de bases de datos ni las coordenadas GPS de la foto.
- Commits en español (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `perf:`); hacer pull antes de cada push.
- Al cerrar cada fase: `python backend/check.py`, `npm run lint`, `npm run test`, `npm run build`, `npm run api:check` y, en las fases 2 y 4, el E2E completo sobre `safe_test`.

## Progreso

Decisiones D1–D7: mientras el dueño no diga otra cosa, se aplica la recomendación de la tabla 0.3.

| Fase / paso | Estado | Commit | Notas |
|---|---|---|---|
| Fase 0 (0.1–0.4) | Hecho | ver `git log` | `tests/disposable.py` es la única política (solo bases `*_test`); el E2E de CI pasa a `safe_test`; `check.py` falla sin `SAFE_TEST_DATABASE_URL` o con Alembic fuera de la cabeza. Backend: 922 pruebas en verde |
| 1.1 `PRV-01` | Hecho | | También `paula.jpg` y los logos tenían EXIF; `fabian.jpg` reducida a 900×1200. Prueba `test_public_image_metadata.py` |
| 1.2 `PRV-02` | Hecho | | Respuesta `{estado: RECIBIDA}` para nueva y repetida; la pantalla muestra un solo mensaje |
| 1.3 `PRV-06` | Hecho | | `spreadsheet_safe()` en el concepto del CSV |
| 1.4 `FUN-02`, `QA-03` | Hecho | | Prueba `test_text_encoding.py` sobre backend y frontend |
| 1.5 `FUN-01`, `FUN-05` | Hecho | | `src/lib/fecha-ecuador.ts` (antes `fecha-hoy.ts`, que no usaba nadie) |
| 1.6 `IDN-01`, `IDN-02`, `N-02` | Hecho | | Cambio de contraseña, restablecimiento y cambio de correo invalidan los enlaces pendientes; emisión y cambio bloquean la fila del usuario |
| 1.7 `IDN-04` | Hecho | | El GET reutiliza la cookie vigente; el login sigue rotándola. El cliente sigue pidiendo el token antes de cada mutación (sin caché: ya no hay carrera) |
| 1.8 `IDN-06` | Hecho | | `_LOCK_USER` antes de bloquear la sesión |
| 1.19 `IDN-07` | Hecho | | `AuthenticatedSession` lleva rol y MFA. Backend: 954 pruebas en verde |
| 1.9 `CON-03` | Hecho | | Reparte la fila leída tras el UPDATE. Sin prueba de concurrencia dedicada (la de publicación sigue en verde) |
| 1.10 `CON-04` | Hecho | | Límites en hora de Ecuador y recuperación de 7 días (`CATCH_UP_DAYS`); la purga de `DAT-05` debe conservar eventos al menos 7 días |
| 1.11 `CON-05`, `N-03` | Hecho | | Reversión con fecha anterior → 422 `CASH_REVERSAL_BEFORE_SETTLEMENT`; alta concurrente del saldo → 409. El historial queda protegido: una ejecución, incluso revertida, bloquea cambiar la dirección del movimiento (409; regresión en backend/tests/integration/api/test_cash_flow.py). |
| 1.12 `CON-07` | Hecho | | Migración `0058_collab_notification_dedupe`; `safe_dev` ya migrada |
| 1.13 `OPE-02` | Hecho | | Readiness devuelve `schema: ok` o 503 `DATABASE_SCHEMA_OUTDATED` |
| 1.14 `FUN-06` | Hecho | | El detalle construye cada indicador desde la fila del backend |
| 1.15 `FUN-09` | Hecho | | Solo sondea con la solicitud en `PENDIENTE_PAGO` o `PAGADA` |
| 1.16 `EMP-04` | Hecho | | Casilla «Confirmo el cambio de datos sensibles»; sin ella no se guarda |
| 1.17 `EMP-05` | Hecho | | Panel y lista completa marcan leído después de abrir |
| 1.18 `PRV-04` | Hecho | | `.env.example` con la clave vacía; la configuración rechaza el valor viejo; CI genera una clave aleatoria |
| **Fase 1** | **Hecha** | | |
| 3.1 `ARQ-05` | Hecho | | 14 archivos del frontend sin importadores y 3 funciones de `public.ts` eliminados |
| 3.2 `ARQ-02` | Hecho | | Fuera `core/events.py`, `db/base.py` y `get_session`; `alembic/env.py` conserva solo la convención de nombres |
| 3.3 `ARQ-03` | Hecho | | Plan viejo de caja borrado de `docs/superpowers` |
| 3.4 `OPE-03` | Hecho | | Sin `images.yml`; E2E semanal (lunes) o manual |
| 3.5 `DAT-03` | Hecho | | `app/db/migration_guards.py`; las 20 migraciones que borran datos de usuario se niegan si hay datos distintos del valor por omisión. 0027 (permiso de catálogo) y 0037 (metodología sembrada) no llevan guarda: sus filas las recrea el upgrade |
| 3.6 `FUN-10` | Hecho (sin cambios) | | La descarga de archivos ya está en el diálogo de revisión del admin (`descarga`). `/me/entitlements` y `/obligations/applicability` se quedan: no los usa la UI, pero son el punto de observación de 5 suites de integración (planes, suscripciones, onboarding, aplicabilidad) |
| 3.7 `ARQ-04` | Hecho | | Grafo de `app/modules` sin ciclos: el webhook mock se enruta en la API; el adaptador de correo pasa a `app/core/email.py`; la validación de RUC a `app/core/ruc.py`; los avisos de solicitud a `marketplace/request_events.py`; los avisos de colaborador a `notifications/collaborator*.py`, que reciben el id del colaborador desde la API. El middleware sigue avisando a los admins de una incidencia nueva: es la capa API y comparte la transacción de la incidencia |
| **Fase 3** | **Hecha** | | |
| 4.1 `FUN-03` | Hecho | | README «ClamAV local» (Windows, macOS, Linux) y `SAFE_CLAMD_HOST/PORT` en `.env.example` |
| 4.2 `FUN-04`, `OPE-01` | Hecho | | `dev.py` abre API, worker y frontend y luego informa API (base y esquema vía `/health/ready`), worker y escáner, sin mostrar credenciales |
| 4.3 `OPE-04` | Hecho | | README instala con `uv sync --locked --extra dev --python 3.13` |
| 4.4 `OPE-06` | Hecho | ver fila de fuentes locales | Las fuentes usan Fontsource local; la verificación con conexiones externas bloqueadas quedó registrada abajo. Avatares, fondos e imágenes públicas también son locales; el mapa se ofrece como enlace. |
| 4.6 `DAT-04` | Hecho | | `.local-backups/` en `.gitignore`; el ensayo guarda por omisión en `~/safe-backups`, fuera del checkout, y empaqueta los archivos privados junto al dump. `pg_dump` ya incluye los valores de las secuencias |
| 4.5 `PRV-03`, `DAT-05` | Hecho | | `/dev/correos/*` solo con `SAFE_DEV_MAILBOX_ENABLED=true` en `local` (la configuración lo rechaza en otro entorno). El worker purga a diario: outbox `PROCESSED` > 30 días (los `DEAD` se conservan), sesiones y tokens vencidos > 30 días, `log_sistema` > 90 días y correos del buzón > 7 días. Los avisos, las incidencias y `.private-uploads/` no se purgan: son datos visibles o referenciados |
| **Fase 4** | **Hecha** | | Las fuentes locales quedaron verificadas después de cerrar la nota inicial de 4.4. |
| 2.2 `IDN-03`, `IDN-05` | Hecho | | Sin columna nueva: el login relee el hash con `FOR SHARE` antes de crear la sesión; cambio y restablecimiento ya bloquean la fila y revocan sesiones, así que un login en carrera recibe 401 o su sesión queda revocada (prueba concurrente). `AuthContext` separa «sin sesión» (401) de «servicio caído» (5xx o red): `RequireAuth` muestra «Reintentar» en lugar de mandar al login |
| 2.3 `CON-01` | Verificado | commits previos | `locked_at` de la reclamación actúa como token; un worker con el lease vencido ya no completa ni reprograma el evento y deshace su transacción. |
| 2.3 `CON-02` | Diferido por decisión de seguridad | — | No pasar los seis correos con enlace a la outbox hasta definir cifrado y rotación de claves: la implementación actual persistiría tokens vivos en claro. Si el commit falla tras un envío directo, puede quedar un enlace que no funciona y el usuario puede pedir otro. |
| 2.6 `CON-06` | Hecho | | La API ya no lanza tareas en el lifespan. `python -m app.worker` une la outbox y el mantenimiento de Marketplace (vencimientos y recordatorios) en cada ciclo; `dev.py`, README y `deploy/compose.yaml` usan ese comando |
| 2.8 `REN-01` | Hecho | | Pillow corre en `asyncio.to_thread`; una lectura sin bloqueo detecta el reintento, la transacción se cierra y el escaneo ocurre antes de tomar el bloqueo por correo (prueba de orden) |
| 2.1 `EMP-01`, `EMP-02`, `EMP-03` | Hecho | | Sin reescribir las 19 rutas `/me/*`: cada petición lleva `X-Empresa-Id` con la empresa que muestra la pestaña y la sesión la compara con `empresa_activa_id` en el mismo punto que la autentica (409 `ACTIVE_COMPANY_CHANGED` si otra pestaña la cambió); al activar otra empresa no se envía la anterior. Editar empresa y Caja se vuelven a montar al cambiar el ID de empresa |
| Validación de la base `10ceeba3` | Parcial | `10ceeba3` | Backend: 962 pruebas, 2 avisos, 7/7 controles; frontend: 765 pruebas, TypeScript, OpenAPI y build en verde; lint: 0 errores, 44 avisos (31 efectos, 9 Fast Refresh, 4 dependencias). Grafo AST: 17 módulos, 20 dependencias, 0 ciclos. E2E completo: 81 aprobadas, 7 fallidas, 1 omitida. Repetición dirigida: 24 aprobadas y 2 fallidas; ambas aserciones esperaban el texto de contraseña sin tilde. Fixtures retirados en las dos corridas. |
| Validación `EMP-01` | Corregido | Este commit | La lectura financiera compartía una promesa entre empresas y las llamadas directas a `/me/*` no enviaban la cabecera. La prueba primero recibió los registros de A al pedir B y luego confirmó la separación. Plan también separa sus solicitudes de medios de pago y conserva la empresa de origen durante CSRF. Cambiar de empresa omite la cabecera solo en la petición de activación. Un 409 conserva la indicación de recargar; no se reintenta la operación con otra empresa. |
| Validación `CON-01` | Corregido | Este commit | PostgreSQL comprueba la vigencia y la identidad de la reclamación al completar o reprogramar. Dos casos fallaban antes del arreglo. Outbox y resúmenes: 9 pruebas aprobadas; Ruff y mypy aprobados. |
| Validación E2E de configuración | Corregido | Este commit | Admin y Colaborador esperaban el texto anterior a la fase 1.4. Se actualizó la aserción al mensaje con tilde. Ambos recorridos y el Tour pasan en el navegador (3/3 en `safe_test`); los fixtures se retiraron. Falta repetir la suite completa con el conjunto final de cambios. |
| Validación 2.6 y 4.5 | Corregido | Este commit | El worker de desarrollo funcionaba sin configurar logs, así que no informaba sus tareas. El arranque manual pasó de 0 eventos visibles a 1 purga registrada y 0 errores de ciclo. README y Compose usan `app.worker`; en `docs/` no quedan referencias al comando anterior. |
| Validación visual 4.2 y 4.4 | Verificado | | Chrome: Contacto ofrece 2 enlaces al mapa, 0 mapas incrustados; Trabaja con SAFE cargó 17 imágenes locales, sin errores de página. El informe de `dev.py` confirmó API y esquema listos y avisó que ClamAV no estaba disponible. |
| 2.4 `ARQ-01`, `EMP-06` | Implementado | `a54b3ecb` | Las semillas de empresa, campana, dashboard, indicadores, caja, simulador y marketplace se aíslan al Tour; el flujo real inicia sin semillas. El build mantiene las muestras en módulos diferidos; la fila siguiente documenta el E2E verificado. |
| 2.4 `ARQ-01`, `EMP-06` (navegador) | Verificado | `a54b3ecb` | `company-tour.spec.ts` pasó dentro de la corrida completa y confirmó recuperación del error, rotulado y bloqueo de mutaciones. Se conserva el catálogo de referencia de plantillas de Admin con su etiqueta de solo lectura. |
| 2.5 `ARQ-06`, `ARQ-07`, `QA-05` | Verificado en los alcances del plan | da77c53a y commits previos | Clientes por dominio tipados con OpenAPI; lecturas críticas deduplicadas por recurso y empresa, con invalidación acotada al ámbito mutado; formularios y vistas conservan el contexto vigente. El render ya no declara componentes dentro de otros componentes; lint sin `static-components` ni `set-state-in-effect`. `public.ts` conserva exports y tipos de compatibilidad, sin cuerpos de operaciones. Resultados actuales en la fila de verificación final. |
| Validación del registro de empresa | Corregido | Este commit | E2E completo con Tour aislado: 86 aprobadas, 2 fallidas, 1 omitida. Ambos fallos eran selectores parciales que confundían una etiqueta con el botón Ayuda. Se corrigieron los selectores conservando los nombres accesibles. Repetición: 6/6 en `safe_test` (registro en móvil y escritorio, cambio de empresa al abrir aviso, Tour y simulación real). |
| 2.5 Marketplace y Notificaciones | Verificado | da77c53a y commits previos | Rutas Marketplace generadas; lecturas en curso compartidas por empresa y escrituras invalidan solicitudes/disponibilidad de esa empresa. Notificaciones usa DTO y categorías derivados del esquema y fecha de Ecuador. Vitest completo y E2E real en verde. |
| 2.7 `QA-04` | Hecho | Este commit | Playwright solicita una recuperación real, lee el buzón local temporal, abre el enlace, cambia la contraseña y vuelve a iniciar sesión. Otro recorrido abre un aviso real y comprueba que bajan tanto el contador visual como el persistido. Sin rutas de API simuladas en esas cadenas. 19 E2E dirigidos en verde; el runner retiró los fixtures. |
| 4.4 `OPE-06` fuentes locales | Hecho | Este commit | Inter y Plus Jakarta Sans se empaquetan con Fontsource para conservar tipografías y pesos sin Google Fonts. Chrome cargó ambas con conexiones externas bloqueadas (0 solicitudes de fuentes externas). Build en verde. |
| 4.6 `DAT-04` instantánea | Verificado | Este commit | El conteo y el volcado comparten una instantánea exportada, con una transacción de lectura repetible. En Windows se comprobó el arranque, restauración y cierre del servidor temporal con PostgreSQL 18 y UTF-8. Restauración real en `safe_test`: 76 tablas, 205 filas, conteos idénticos y archivo privado sintético empaquetado. 14 pruebas dirigidas, Ruff y mypy en verde. |
| `CON-05` dirección histórica de Caja | Corregido | Este commit | La API conservaba el historial de ejecuciones, pero dejaba cambiar un cobro a pago tras revertir el total (200 en la prueba de regresión). Ahora responde 409 si existe cualquier ejecución. El formulario explica por qué Dirección queda bloqueada y permite corregir los demás datos. Integración de Caja, TypeScript y 24 pruebas de Caja/Plan en verde. |
| Fase 5 `REN-06` herramienta de carga | Verificado | Este commit | Antes, 100/100 confirmaciones fallaban: el escenario elegía un mes futuro y omitía rubros. Se usa el último mes cerrado en Ecuador, los 24 periodos previos como historial y los rubros requeridos por el contrato. Después, 100/100 dashboards (p95 337,62 ms) y 100/100 cierres (p95 1.799,59 ms), con 1.000 empresas, 24.000 registros históricos y 10 conexiones de pico. Auditoría de 20 invariantes: 0 errores, 1 aviso esperado de registros sembrados sin indicadores; 2.300 resultados de indicadores nuevos. Ruff, mypy y 5 pruebas dirigidas en verde. Este ejercicio no mide Caja ni exportaciones ni muestra margen para optimizar los dos recorridos que cubre. |
| 2.5 estados de Admin y Obligaciones | Verificado | commits previos | La URL es fuente del filtro de Contenido; los formularios de incidentes y recordatorios se reinician al cambiar de registro o reabrirse. Suite completa frontend y E2E en verde. |
| 2.5 estado de consultas por empresa | Verificado | commits previos | Marketplace, Financiero, comparador y detalle del Simulador descartan resultados de otra empresa o filtro; la vista Tour usa datos referenciales. Suite completa frontend y E2E en verde. |
| Validación 2.2 `IDN-03`, `IDN-05` | Corregido | Este commit | Tras verificar Argon2, el login relee estado, correo, hash y MFA bajo bloqueo del usuario antes de emitir la sesión. El cierre oculta el portal y avisa si el servidor no lo confirmó. Permite reintentar tratando un 401 como una sesión ya cerrada. El cierre prescinde del contexto de empresa. Prueba de 503 falló antes y pasó después. 29 pruebas de Auth, cliente y menú, más las puertas del backend, en verde. |
| Fase 5 `REN-02` | Mejora implementada; optimización adicional diferida | Este commit | Caja lee ejecuciones detalladas y auditoría solo para movimientos que pasan los filtros de presentación. El CSV elimina hasta tres consultas de historial porque solo necesita importes y estados; conserva saldo y proyección por empresa. El agregado de movimientos y obligaciones sigue global para no alterar los saldos. El benchmark sintético está en la fila REN-02/REN-04/ARQ-05; no justifica ampliar la consulta sin carga representativa. |
| 2.5 Indicadores | Verificado | commits previos | Indicadores principales y vista completa comparten estado de petición separado por empresa, registro y reintento; el Tour no carga datos persistidos. Suite completa frontend y E2E en verde. |
| 2.1 `EMP-01`, Fase 5 `FUN-08` y `REN-03` | Corregido | Este commit | Las rutas implícitas de Financiero y Marketplace usan la empresa validada al autenticar la petición y vuelven a comprobar la titularidad y la vigencia de la sesión. Plan consulta un agregado sin límite de filas y distingue un fallo de un conteo cero. Simulador aporta su total con una página de tamaño 1, antes 50. En 24 registros sintéticos con salida idéntica, el detalle agrupado pasó de 48 a 2 consultas y de 15,73 a 1,15 ms de mediana. Reutilizado en listados y exportación. Tipos OpenAPI regenerados; integración de exportación, TypeScript y 21 pruebas de Plan en verde. |
| Fase 5 `REN-03` muestra de auditoría | Medido | Este commit | Con 24.000 coincidencias sintéticas y el mismo conteo y orden, la consulta actual tardó 9,54 ms de mediana extremo a extremo en 9 lecturas locales. La ventana SQL bajó de 24.000 a 20 filas transferidas y subió a 14,32 ms. Las variantes con CTE tomaron 12,01 y 12,24 ms. Se retiró el experimento. Auditoría normal en `safe_test`: 20 invariantes, 0 errores, 0 avisos. |
| 2.5 registro, edición y ajustes | Verificado | Este commit | El registro hidrata el borrador al montar el formulario de cada usuario. Editar Empresa normaliza la contabilidad al iniciar y al cambiar el tipo de persona. La solicitud de baja reinicia su estado al cambiar entre Tour y cuenta real. TypeScript, lint dirigido y suite de 775 pruebas en verde. |
| 2.5 Finanzas e Indicadores | Verificado | Este commit | El detalle usa la misma consulta con clave de empresa y registro que Indicadores. Los borradores descartan los datos remotos de otra empresa antes de preparar el formulario. 38 pruebas dirigidas de Financiero en verde, además de TypeScript y ESLint dirigido. |
| 2.5 Reserva | Verificado | Este commit | El diálogo comienza con el servicio vigente al abrir y deriva fecha y hora de su consulta de disponibilidad. Cambiar la empresa cierra el diálogo con el contexto anterior. Se conservan las claves de repetición de reserva y pago. 32 pruebas dirigidas de Marketplace en verde. |
| 2.5 Administración | Verificado en frontend | Este commit | Las URL de avisos determinan la incidencia o postulación mostrada. Cerrar el diálogo limpia la selección y el parámetro. Auditoría conserva filas al actualizar y separa la carga automática del reintento manual. Las alertas de seguridad publican solo el resultado de la última consulta. TypeScript y suite de 775 pruebas en verde. |
| 2.5 verificación de lint | Cumplido | `65d27132`, `da77c53a` y commits previos | TypeScript y OpenAPI en verde; Vitest final 789/789. ESLint: 0 errores y 9 avisos exclusivamente `react-refresh/only-export-components`; no quedan avisos `static-components` ni `set-state-in-effect`. |
| 2.5 migración de contratos | Verificado | `da77c53a`, `8717575e` y commits previos | Se migraron las 72 operaciones que quedaban en `public.ts` a módulos de dominio; ya no hay implementaciones de operaciones allí. Los módulos cubren Caja, tutoriales, onboarding, exportaciones, acceso público, identidad y administración; `public.ts` mantiene reexports y tipos heredados para no romper imports de pantalla. `api:check`, TypeScript, lint y Vitest completo en verde. |
| 2.5 clientes por dominio: Empresa, Obligaciones y Colaborador | Verificado | Este commit | Se movieron 27 operaciones a `companies.ts`, `obligations.ts` y `collaborators.ts`; `public.ts` conserva los exports por compatibilidad. 96 pruebas de API, TypeScript y ESLint dirigido en verde. |
| 2.5 contratos de Caja | Verificado | Este commit | Las seis mutaciones de Caja publican modelos concretos; el cliente deriva respuestas y rutas desde OpenAPI, con CSRF aplicado por el cliente común. Prueba de contrato observada en rojo antes del cambio y en verde después; flujo de Caja 2/2, UI/cliente 93/93, TypeScript, lint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente de Facturación | Verificado | Este commit | Quince respuestas de catálogo, permisos, suscripción, checkout, pagos, tarjetas y webhook tienen esquemas concretos de FastAPI; frontend/src/api/billing.ts deriva tipos y rutas de OpenAPI y public.ts los reexporta por compatibilidad. Contrato y flujos de planes, suscripciones, tarjetas y checkout en safe_test (16 tests), Vitest de cliente 90/90, TypeScript, ESLint dirigido, api:check, Ruff y mypy en verde. |
| 2.5 contratos y cliente de Finanzas | Verificado | Este commit | Nueve respuestas financieras ahora tienen contratos concretos para borradores, registros confirmados, indicadores e historial/comparación; `frontend/src/api/finance.ts` deriva DTO y rutas del esquema generado y `public.ts` los reexporta. 24 pruebas de contrato e integración en `safe_test`, Vitest del cliente 90/90, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contrato y cliente de métricas Admin | Verificado | Este commit | El endpoint de métricas ya publica respuestas cerradas para totales y 12 meses; `frontend/src/api/admin.ts` deriva el tipo y la ruta de OpenAPI y `public.ts` lo reexporta. Prueba de contrato más 5 pruebas de integración (6/6 en `safe_test`), cliente 90/90, TypeScript, ESLint, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente de operaciones Admin | Verificado | Este commit | Auditoría, alertas de seguridad y resolución de incidencias publican contratos cerrados de FastAPI; `frontend/src/api/admin.ts` deriva rutas y tipos de OpenAPI, y el middleware común conserva credenciales y CSRF. 8 pruebas backend de contrato e integración en `safe_test`, 109 pruebas de cliente y pantallas, TypeScript, ESLint, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente de planes/permisos Admin | Verificado | Este commit | Catálogo, creación y actualización de planes y lectura de permisos por rol publican respuestas cerradas de FastAPI. `frontend/src/api/admin.ts` deriva tipos y rutas de OpenAPI; crear, actualizar y eliminar conservan cookies y CSRF del cliente común. 10 pruebas de contrato e integración en `safe_test`, 99 pruebas de cliente/pantalla, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente del catálogo financiero Admin | Verificado | Este commit | El catálogo agregado y las doce respuestas de alta/edición para sus seis colecciones publican modelos cerrados. `frontend/src/api/admin.ts` deriva DTO, cuerpos y rutas de OpenAPI; el cliente común conserva cookies y CSRF, y los formularios mantienen su comportamiento. 5 pruebas backend de contrato/integración en `safe_test`, 110 pruebas de cliente/pantalla, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente del catálogo normativo Admin | Verificado | Este commit | Consulta, altas/ediciones de normas, obligaciones, reglas y parámetros, más el flujo de revisión y publicación, usan respuestas cerradas. `frontend/src/api/admin.ts` deriva tipos y rutas de OpenAPI con CSRF; `public.ts` conserva el adaptador del panel dinámico para no cambiar sus tablas. 6 pruebas backend de contrato/integración en `safe_test`, 111 pruebas de cliente/pantalla, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente de catálogos maestros Admin | Verificado | Este commit | Lectura agregada y altas/ediciones de las cinco colecciones publican DTO cerrados (la mutación usa unión de cinco registros cerrados). `frontend/src/api/admin.ts` deriva respuestas y rutas del OpenAPI; el adaptador de `public.ts` conserva las tablas actuales y el cliente común gestiona CSRF. 2 pruebas backend de contrato/integración en `safe_test`, 113 pruebas de cliente/pantalla, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos y cliente del catálogo de simulación Admin | Verificado | Este commit | La lectura agregada y las seis mutaciones de escenarios, variables y resultados publican DTO cerrados. `frontend/src/api/admin.ts` deriva requests, respuestas y rutas del OpenAPI; `public.ts` conserva el adaptador genérico del panel. 3 pruebas backend de contrato/integración en `safe_test`, 113 pruebas de cliente/pantalla, TypeScript, ESLint dirigido, `api:check`, Ruff y mypy en verde. |
| 2.5 contratos de activación y exportaciones | Verificado | Este commit | Activación publica su respuesta cerrada; las exportaciones de cuenta y empresa tienen modelos cerrados, con variantes discriminadas para diagnóstico, finanzas y simulaciones. Las descargas conservan el JSON, el nombre de archivo y los encabezados de no-cache. 12 pruebas backend de contrato/integración en `safe_test` incluyen validación de payloads de Empresa, Colaborador y las tres exportaciones de compañía. TypeScript, ESLint dirigido, 113 pruebas de cliente/pantalla, `api:check`, Ruff y mypy en verde. |
| Fase 5 `REN-05` | Medición sintética; paginación sin cambios | Este commit | En una tabla temporal indexada con 24.000 filas de un propietario y páginas de 50, la primera página tardó 0,25 ms de mediana. `OFFSET 23900` tardó 2,49 ms y el cursor equivalente 0,24 ms. Se conserva la paginación hasta medir listados reales con volumen representativo del uso local. |
| Fase 5 `REN-02`, `REN-04` | Cambios implementados y probados; rendimiento representativo pendiente | Este commit | REN-02: con 24.000 movimientos/ejecuciones sintéticos, la consulta de Caja dio 87,34 ms en servidor y 210,06 ms de mediana al leer los resultados; no se usaron datos persistentes. REN-04: Perfil carga páginas adicionales de servicios y reseñas en grupos de hasta 3, preserva el orden y se detiene entre grupos si cambia la vista; 8/8 pruebas, TypeScript y ESLint dirigidos en verde. No hay volumen representativo local para confirmar el impacto de rendimiento de perfil ni para justificar más cambios en Caja. |
| `ARQ-05` | Revisado; no unificar | — | Los motores de indicadores, simulador y obligaciones usan gramáticas y respuestas distintas. Se mantienen separados hasta que exista una especificación común que permita comparar semántica y compatibilidad. |
| E2E Admin, Colaborador y Plan | Verificado | Este commit | Operaciones espera el 503 del fallo inducido y valida el enlace profundo y su cierre. Solicitudes busca el turno también en la segunda página. Renovación comprueba su propio aviso y conserva la clave de repetición. El flujo real de Plan contrasta los conteos con la API y confirma la revocación de la sesión después de un reintento. |
| Verificación final de la continuación | Verificado con diferidos explícitos | `da77c53a` y commits previos | Backend en `safe_test`: 976/976; `check.py` 7/7 (Ruff, formato, mypy, compileall, pytest, base desechable, Alembic head). Frontend: 789/789, TypeScript y `api:check` en verde; ESLint 0 errores y 9 avisos Fast Refresh. Build de producción en verde, chunk JS mayor 253,46 kB (sin aviso >500 kB). E2E de producción: 90 aprobadas, 1 omitida, 0 fallidas; la omitida es el spec de buzón local que requiere Vite DEV y el recorrido real de correo local sí pasó. Runner limpió fixtures; auditoría final: 20 invariantes, 0 errores y 0 avisos. No se usó `safe_dev`. |
| Diferidos que requieren decisión o datos representativos | Documentados, no cerrados | — | `CON-02`: requiere diseñar y aprobar una outbox que cifre tokens vivos y defina manejo/rotación de claves. Fase 5 (`REN-02`, `REN-04`, `REN-05`): las pruebas y mediciones sintéticas verifican comportamiento, pero no representan carga real suficiente para decidir más optimización o cambiar paginación. `ARQ-05`: los motores de indicadores, simulador y obligaciones mantienen contratos distintos; no se unifican sin especificación común. |
