# Pendientes tras el plan de correcciones SAFE-01…29

Reemplaza a `PLAN_CORRECCIONES_SAFE.md` (borrado el 2026-12-07; su historia completa sigue en Git: `git log -- PLAN_CORRECCIONES_SAFE.md`). Recoge lo que quedó abierto del plan y lo que apareció al probar todo `main` después de integrar a las Personas A, B y C.

## Estado verificado en `main` (2026-12-07)

| Comprobación | Resultado |
|---|---|
| Backend `python check.py` en `safe_test` | 7/7 puertas, 914 pruebas aprobadas; Alembic en `0053_cash_flow` |
| Frontend `tsc -b`, `api:check`, `build` | Aprobados (build solo avisa del tamaño de chunk) |
| Frontend `npm run lint` | 0 errores, 78 avisos |
| Vitest | 723/723 (138 archivos) |
| Playwright `--all --production` en `safe_test` | 88 aprobadas + 1 omitida a propósito (buzón local, solo dev); auditoría de 20 invariantes limpia |

### Corregido en esta revisión

- **`npm run api:check` fallaba en Windows** sin cambios reales: con `core.autocrlf=true` los artefactos OpenAPI quedaban en CRLF. Nuevo `.gitattributes` fija `eol=lf` en `frontend/src/api/generated/*`.
- **Desborde horizontal real en móvil** (`/app/dashboard` de Empresa, 51 px): los tooltips ocultos del mapa de semáforo (`SemaforoHeatmap`) solo eran transparentes y seguían ocupando espacio fuera de la pantalla. Ahora se ocultan con `display` hasta hover/foco. El test de desborde ahora nombra los elementos culpables.
- **16 specs E2E desactualizados por los rediseños** (sin defecto de producto): gráfico nuevo del dashboard admin, tarjeta «Configuración global» retirada, títulos de KPI que repiten «Empresas», `AyudaInfo` dentro de las etiquetas (`getByLabel` ambiguo), comparación solo de cierres vigentes, plan simulado elegido en el registro, métodos de pago que exigen suscripción real y nuevo texto de tarjetas, fecha de renovación desde `proxima_renovacion`, cupo «1 de 4», y lecturas auxiliares (`/account/preferences`, `/public/plans`) en el Tour.
- **`local-account-email` nunca había corrido con `--production`** (lo usa CI): el botón del buzón local solo existe en builds de desarrollo, como debe ser. El spec se omite en producción y pasa en dev.

## Avance de la ejecución (2026-12-07)

Decisiones del usuario: construir los avisos de Administración, el recordatorio de citas 24 h antes y el módulo de Comunicaciones con «Novedades».

| Ítem | Estado | Evidencia |
|---|---|---|
| P1 | Hecho | El runner E2E usa el build de producción por defecto (`--dev` para el servidor de desarrollo); README actualizado. |
| P3.1 Avisos de Administración | Hecho | Migración `0054_admin_notifications` (`notificacion_empresa.empresa_id` opcional + destinatario obligatorio). `notify_admins` avisa a cada admin activo al crear una postulación o una incidencia **nueva** (no en repeticiones), con bandeja/correo según sus preferencias e idempotencia por clave. Campana en la barra de Administración, `/app/notificaciones` para admin y enlaces profundos `?postulacion=ID` y `?incidencia=CÓDIGO`. Pruebas: `test_admin_notifications.py`, incidencia en `test_operational_error_incidents.py`, `AdminTopbar.test.tsx`, migraciones 19/19; verificado en navegador con la cuenta demo. |
| P3.2 Recordatorio de citas | Hecho | Migración `0055_appointment_reminders` (`cita.recordatorio_para`). `send_due_appointment_reminders` corre en el ciclo de Marketplace cada 60 s: avisa a Empresa (preferencia `notificaciones_contacto`) y Colaborador (categoría `APPOINTMENT_REMINDER`, con plantilla de correo) 24 h antes de cada cita activa; una reprogramación genera un nuevo aviso; `SKIP LOCKED` y clave por inicio evitan duplicados. Prueba `test_appointment_reminders.py`. |
| P3.3 Comunicaciones y Novedades | Hecho | Migración `0056_communications` (tabla `comunicado`). API admin `/admin/communications` (listar, crear y editar borrador, `publish`, `archive`) con MFA, step-up, CSRF y auditoría. Publicar reparte una vez (guardia de estado): Empresa en su bandeja por usuario (`COMUNICADO`) y Colaborador como «Novedades» (`PRODUCT_UPDATES`, con plantilla de correo). La pestaña Comunicaciones de «Alertas y contenido» usa datos reales; las plantillas de correo siguen como referencia de solo lectura (viven en código). Se retiraron los datos de muestra de comunicaciones. Pruebas: `test_admin_communications.py`, `AdminContentScreen.test.tsx`; `check.py` 7/7, Vitest 725/725. |
| P2 SAFE-17/18/19/22 | Verificado | 17: validación por paso con resumen, borrador que sobrevive a Privacidad (prueba dedicada), escáner que falla cerrado y reenvío idempotente por correo activo (devuelve la postulación existente y no repite el aviso). 18: aviso de rechazo por el buzón local (`decision_notice_delivery`), reenvío que invalida el enlace anterior, E2E de activación y recuperación. 19: aprobación que transfiere archivos privados y deja la disponibilidad sin confirmar (prueba de integración); acciones de archivo explican su indisponibilidad; texto de cuenta según rol. 22: contacto persistido (`0052`), borrador entre páginas, sin botón de Google sin inicio federado. Riesgo menor: dos envíos simultáneos de la misma postulación no tienen índice único que los frene (el botón se bloquea al enviar). |
| P4 SAFE-25 | Revisado | Cursor estable `(created_at,id)` igual al orden, búsqueda parametrizada con `strpos`, tablas y columnas solo de una lista fija; enlace profundo `?incidencia=` agregado. |
| P4 SAFE-26 | Revisado en código | La CSP de `deploy/Caddyfile` permite `youtube-nocookie` y `player.vimeo`, y `deployCsp.test.ts` la enlaza al reproductor usado. Falta solo comprobar la cabecera en un despliegue real (requiere la infraestructura). |
| P5 SAFE-27 | Verificado | Sin bloqueo de Ruff (el archivo ya no existe). `test_cash_flow.py` reproduce el ejemplo del plan (1.000 + 500 − 400 − 200 = 900 proyectados, saldo real intacto), cobro vencido, corrección, impuesto sin monto, pago parcial y reversión. `/app/caja` carga en navegador con la empresa demo. |
| P6 Regresión final | Hecho | `check.py` 7/7 (pytest completo en `safe_test`); Vitest 139 archivos / 725 pruebas; TypeScript, lint (0 errores), OpenAPI y build. E2E `--all` en build de producción: 88 aprobadas y 1 omitida a propósito (buzón local, solo dev); la única falla (`admin-tutorials` esperaba Comunicaciones de solo lectura) se actualizó y pasa, con auditoría de 20 invariantes limpia. |
| P7 Dependencias | Hecho | `npm audit fix` (cross-spawn, minimatch) → 0 vulnerabilidades; `filelock` 4.3.3 en `uv.lock` → `pip-audit` sin hallazgos y `uv lock --check` correcto. |

> Nota local: si `safe_dev` queda atrás en migraciones, el portal responde 500 (por ejemplo `GET /companies` sin `0053`). Tras cada `git pull`, ejecuta `alembic upgrade head` desde `backend/`.

## Pendientes (lo que queda)

### Q1. Comprobar la CSP en un despliegue real (SAFE-26)

Desplegar con `deploy/compose.yaml` y confirmar con `curl -I https://<host>/` que la cabecera `Content-Security-Policy` incluye `frame-src ... https://www.youtube-nocookie.com https://player.vimeo.com`, y reproducir un tutorial de YouTube y otro de Vimeo en el portal. Requiere la infraestructura del equipo.

### ~~Q2. Reducir el bundle inicial~~ (hecho)

`motion.*` → `m.*` en 21 archivos con `<LazyMotion strict>` en `main.tsx` y `domMax` (por `layout`/`layoutId`) cargado aparte (`src/lib/motion-features.ts`); React y React Router en su propio chunk (`manualChunks`). Resultado: chunk de la app 365 kB + framework 182 kB (antes un solo chunk de 655 kB) y sin aviso de tamaño; `motion-dom` en la entrada bajó de ~385 kB a ~80 kB sin minificar. Animaciones verificadas en navegador (dashboard, pestañas de rango con `layoutId`, ayudas con `AnimatePresence`); Vitest 725/725.

### Q3. Higiene

- **Lint:** 79 avisos de ESLint (0 errores), casi todos `react-hooks/set-state-in-effect`. Bajarlos por carpeta.
- **Dependabot:** se borraron sus ramas sin fusionar. Las vulnerabilidades ya quedaron corregidas aquí (cross-spawn, minimatch, filelock: `npm audit` 0, `pip-audit` sin hallazgos); los demás bumps menores (imágenes Docker, grupos npm/python, `cyclonedx-bom` 9 que exige subir el tope `<9` en `pyproject.toml`) volverán como PR.
- **Postulación simultánea:** añadir un índice único parcial por correo en estados activos si se quiere blindar contra dos envíos en paralelo (hoy lo evita el botón y la consulta previa).

## Comandos

- Backend: `cd backend && python check.py` con `SAFE_DATABASE_URL` apuntando a `SAFE_TEST_DATABASE_URL`. Nunca usar `safe_dev` para pruebas.
- Frontend: `npx tsc -b`, `npm run lint`, `npm run api:check`, `npm run test:run -- --maxWorkers=3`, `npm run build`.
- E2E: `python -m tests.e2e.run_collaborator_browser --all` (build de producción por defecto; `--spec e2e/x.spec.ts` repetible; `--dev` para el servidor de desarrollo), contra `safe_test`.
