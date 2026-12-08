# Verificación de los planes de correcciones de SAFE

Este documento reemplaza a los dos planes que ya concluyeron:

1. **`PLAN_CORRECCIONES_SAFE.md`** (SAFE-01 a SAFE-29). Lo ejecutaron las Personas A, B y C y se integró en `main` con `60f0fca1`.
2. **`PLAN_PENDIENTES_SAFE.md`** (P1 a P7 y Q2). Salió de probar `main` después de esa integración y se cerró entre `fdb7b1fd` y `e01d4dce`.

El objetivo es que otra persona, con su propio agente, pueda **probar todo y confirmar que quedó como se planeó**. Para cada ítem se indica qué se hizo, dónde está, qué prueba automática lo cubre y cómo comprobarlo a mano. El texto completo de los planes originales sigue en Git:

```
git show 60f0fca1:PLAN_CORRECCIONES_SAFE.md
git show e01d4dce:PLAN_PENDIENTES_SAFE.md
```

---

## 1. Preparación

### Reglas de datos

- **Las pruebas automáticas corren contra `safe_test`, nunca contra `safe_dev`.** Antes de `check.py` o del E2E, apunta `SAFE_DATABASE_URL` al valor de `SAFE_TEST_DATABASE_URL` de `backend/.env`. Git Bash:
  ```
  cd backend
  export SAFE_DATABASE_URL="$(grep '^SAFE_TEST_DATABASE_URL=' .env | cut -d= -f2-)"
  ```
- La revisión manual usa `safe_dev` con las cuentas demo del `README.md` («Cuentas demo locales»). El código MFA del administrador se obtiene con `python backend/scripts/codigo_admin.py`. Si el código está por vencer, espera al siguiente: cada código solo se acepta una vez.
- **Después de cada `git pull`, ejecuta `alembic upgrade head` desde `backend/`** sobre `safe_dev`. Una base atrasada da errores 500; por ejemplo, `GET /companies` falla sin `0053`. La cabeza actual es **`0056_communications`**.
- En Windows, `.gitattributes` fija LF en `frontend/src/api/generated/*`. Sin eso, `npm run api:check` fallaba aunque no hubiera cambios reales.

### Servidores locales

- Backend: `backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --port 8000`.
- Frontend: `npm --prefix frontend run dev -- --port 5173`.
- El proceso que vence solicitudes y envía recordatorios de cita corre dentro del backend, cada 60 segundos.

---

## 2. Verificación automática (hacer primero)

Ejecútalo en este orden y compara con el resultado de referencia del 2026-12-07.

| Paso | Comando | Resultado esperado |
|---|---|---|
| Backend completo | `cd backend && python check.py` (con `safe_test`) | **7/7 puertas en verde**: ruff check, ruff format, mypy, compileall, pytest, alembic heads y alembic current |
| Tipos | `cd frontend && npx tsc -b` | Sin errores |
| Lint | `npm run lint` | **0 errores** y 79 avisos (los avisos son deuda conocida; ver §6) |
| Contrato OpenAPI | `npm run api:check` | «OpenAPI artifacts are up to date.» |
| Unitarias | `npm run test:run -- --maxWorkers=3` | **139 archivos y 725 pruebas aprobadas** |
| Build | `npm run build` | Sin el aviso «Some chunks are larger than 500 kB». Chunk `index-*.js` de unos 365 kB y `react-*.js` de unos 182 kB |
| E2E de navegador | `cd backend && python -m tests.e2e.run_collaborator_browser --all` (con `safe_test`) | **88 aprobadas y 1 omitida** (`local-account-email`, solo aplica en dev), «Integrity audit: 20 invariants, 0 errors, 0 warnings» y «fixtures cleaned». Dura unos 12 minutos |
| Vulnerabilidades npm | `cd frontend && npm audit` | `found 0 vulnerabilities` |
| Vulnerabilidades Python | `uv lock --check` y luego `pip-audit -r <(uv export --frozen --extra security --extra dev --no-hashes --no-emit-project)` | Lock consistente y «No known vulnerabilities found» |

Notas sobre el E2E:

- Desde `e8f37463` el runner **compila y prueba el build de producción por defecto**, igual que CI.
- `--dev` usa el servidor de desarrollo. Ahí `StrictMode` duplica cada lectura, y unos 7 specs de recuperación de errores fallan sin que haya un defecto real. Esa diferencia está documentada.
- `--spec e2e/x.spec.ts` se puede repetir para correr solo algunos specs.

---

## 3. Primer plan: SAFE-01 a SAFE-29

Los «commits» son los que llevan `SAFE-Plan: SAFE-NN` o el número en el mensaje: `git log --grep "SAFE-NN"`. Las pruebas listadas son las que esos commits agregaron o cambiaron.

### Fase 1. Integridad y confiabilidad de las pruebas

| Ítem | Qué se hizo | Commits | Pruebas automáticas | Verificación manual |
|---|---|---|---|---|
| **SAFE-01** Aislar la suite y reparar la limpieza demo | La suite corre aislada en `safe_test`; el reinicio del seeder (`--reset-runtime`) limpia solo las tablas en tiempo de ejecución y se niega a hacerlo si aparece una tabla no reconocida | `4a280190`, `26f6bcc8` | `test_demo_reset.py`, `test_collaborator_own_reviews.py`, `test_route_inventory.py`, `test_migrations.py` | `python backend/scripts/seed_demo.py --target dev --reset-runtime` debe terminar sin errores y volver a crear las 5 cuentas |
| **SAFE-02** No perder rubros; tipos del catálogo financiero | Ida y vuelta de cada tipo de rubro y guardado atómico de borradores | `39204128`, `8da1b89d` | `test_financial_drafts.py`, `test_admin_financial_catalog.py`, `wizard-steps.test.ts`, E2E `financial-drafts.spec.ts` | Empresa → `/app/financiero/nuevo`: guarda un borrador, recarga y confirma que todos los valores siguen |
| **SAFE-03** Reservar y pagar un turno una sola vez | Se protege la capacidad del turno desde la reserva hasta la aceptación o la liberación | `4eac12c7` | `test_marketplace_reservations.py`, `test_marketplace_payments.py`, `test_collaborator_responses.py`, `test_integrity_audit.py`, E2E `marketplace-search.spec.ts` | Empresa → `/app/marketplace` → reserva un turno. Un segundo intento del mismo turno debe rechazarse |
| **SAFE-04** Servicios reservables y ciclo completo de la cita | Modalidades, importes, horarios, cancelación y reprogramación | `afcf39c6`, `97d81734`, `ba5a152f` | `test_marketplace_request_lifecycle.py`, `test_collaborator_availability.py`, E2E `collaborator-requests`, `collaborator-responses` y `marketplace-request-lifecycle` | Colaborador → `/app/solicitudes`: acepta, propone otro horario y finaliza. Empresa → `/app/marketplace/solicitudes/:id` ve cada estado |
| **SAFE-05** Solicitudes, búsquedas y reseñas con estados vacíos | Filtros repetidos o sin resultados y paginación coherente | `d190f6b9` | `test_marketplace_profiles.py`, `MisSolicitudesMarketplaceScreen.test.tsx`, E2E `marketplace-search.spec.ts` | Empresa → `/app/marketplace`: un filtro sin resultados muestra un estado vacío y, al limpiarlo, la lista vuelve |

### Fase 2. Cierres, indicadores y registro de Empresa

| Ítem | Qué se hizo | Commits | Pruebas automáticas | Verificación manual |
|---|---|---|---|---|
| **SAFE-06** Validar cierres mensuales | Se distingue borrador, cierre sin actividad y cierre completo; el periodo de referencia queda protegido | `d01949e1` | `test_financial_confirmation.py`, `test_company_dashboard.py`, `test_diagnostics.py`, E2E `financial-drafts.spec.ts` | `/app/financiero`: un cierre incompleto muestra «Datos incompletos» y no entra en indicadores |
| **SAFE-07** Versiones reales y comparación de cierres elegibles | Historial correcto tras cada corrección; el comparador solo ofrece cierres **vigentes** | `e0bbcc9b` | `test_financial_comparisons.py`, `CompararPeriodosScreen.test.tsx`, E2E `financial-history.spec.ts` | `/app/indicadores/comparar`: no aparecen cierres reemplazados ni periodos abiertos |
| **SAFE-08** Unificar cálculos y explicaciones | Los mismos montos y ratios en todas las vistas de un mismo cierre | `3ee0d75a`, `02882b5a` | `test_financial_indicators.py`, `test_indicators.py`, `modelo.test.ts` | Compara las cifras de un cierre en Dashboard, Financiero e Indicadores: deben coincidir |
| **SAFE-09** Catálogo real de indicadores versionado | Indicadores publicados y comparados con la regla que les correspondía | `b7b92f56` | `test_admin_financial_catalog.py`, `test_main_indicators.py`, E2E `financial-indicator-catalog.spec.ts` | `/app/indicadores/todos` lista los publicados; un cambio del admin crea una versión nueva y no altera los cálculos anteriores |
| **SAFE-10** Tour, selección de plan y registro | Entrada, recarga y reingreso en cada estado del onboarding | `3957bcb1` | `OnboardingGate.test.tsx`, `OnboardingPlanScreen.test.tsx`, `OnboardingWalkthrough.test.tsx`, E2E `email-verification.spec.ts` y `company-tour.spec.ts` | `/signup` → elige plan → recarga en cada paso: no se pierde el avance |
| **SAFE-11** Perfil de Empresa en el paso correcto, con fecha de Ecuador | Registro y edición coherentes de datos generales, fiscales y de contacto | `63992f63`, `374e89f4` | `test_company_registration.py`, `test_registration_rules.py`, `EmpresaEditarScreen.test.tsx`, E2E `company-registration-flow.spec.ts` | `/app/empresa/registrar` y `/app/empresa/editar` validan cada campo en su paso |

### Fase 3. Vencimientos, montos y simulaciones

| Ítem | Qué se hizo | Commits | Pruebas automáticas | Verificación manual |
|---|---|---|---|---|
| **SAFE-12** Reglas tributarias con revisión, vigencia e historial | Una regla nueva no deja huecos ni modifica a su predecesora | `a4d53ed5`, `f85d4a44` | `test_admin_normative.py`, `test_normative_rule_publication.py`, `AdminParametersScreen.test.tsx`, E2E `admin-normative-workflow.spec.ts` | Admin → `/app/admin/parametros`: crea, revisa y publica una regla; la anterior conserva su vigencia |
| **SAFE-13** Vencimientos por periodicidad y calendario hábil | Fechas fiables según el perfil tributario | `6b8bd4d8`, `29e8ced1` | `test_obligation_generation.py`, `test_obligation_calendar.py`, `test_obligation_profile_periodicity.py`, E2E `obligations.spec.ts` | `/app/obligaciones`: las fechas caen en días hábiles y según la periodicidad del perfil |
| **SAFE-14** Conciliar cambios del perfil | Dashboard, calendario y detalle muestran el mismo conjunto de obligaciones | `c19b32c6` | `test_obligation_reconciliation.py`, E2E `company-dashboard.spec.ts` y `obligations.spec.ts` | Cambia el régimen en `/app/empresa/editar`: las obligaciones se reconcilian en todas las vistas |
| **SAFE-15** Montos trazables y recordatorios que sí salen | Calendario separado de la estimación; envío de avisos recuperable por outbox | `a8551a22` | `test_obligation_amounts.py`, `test_notifications.py`, `test_outbox.py` | `/app/obligaciones/:id` muestra el origen del monto o indica que es una estimación |
| **SAFE-16** Simulador correcto | Supuestos, unidades, parámetros vigentes (SBU 2026) e historial paginado | `4cec7c9e`, `b4208a5f` | `test_simulations.py`, `test_admin_simulation_catalog.py`, `test_simulation_initial_scenarios.py`, E2E `admin-simulation-catalog.spec.ts` | `/app/simulador`: el resultado muestra unidades y parámetros; el historial pagina |

### Fase 4. Colaborador, cuentas y comunicación

| Ítem | Qué se hizo | Commits | Pruebas automáticas | Verificación manual |
|---|---|---|---|---|
| **SAFE-17** Borrador de postulación profesional | Validación por paso con resumen de errores; el borrador sobrevive a la visita a Privacidad; el escáner falla en modo cerrado; un reenvío con un correo que ya tiene una postulación activa devuelve la existente, no crea otra y no repite el aviso | `0ff9f2fa` | `PostulacionPage.test.tsx` (incluye «retains personal data and selected files after visiting privacy»), `test_professional_applications.py`, E2E `professional-application.spec.ts` | `/postulacion`: llena el paso 1, abre Privacidad, vuelve y los datos siguen. Envía vacío y se marcan los campos obligatorios |
| **SAFE-18** Activación, recuperación y decisiones con correo local | Herramienta de buzón local **solo en dev**; el reenvío invalida el enlace anterior; aviso de rechazo por el buzón local | `184ab7df`, `9c2ac5e1` | `test_admin_applications.py` (rechazo con `decision_notice_delivery = LOCAL_SINK`), `test_activation.py`, `test_dev_email.py`, `PasswordRecoveryPages.test.tsx`, E2E `local-account-email` (dev) y `admin-application-review` | `/recuperar` en dev muestra «Abrir enlace del buzón local» y completa el cambio de contraseña. En el build de producción ese botón **no** existe |
| **SAFE-19** Documentos y edición del perfil profesional | La aprobación transfiere archivos privados y deja la disponibilidad sin confirmar; las acciones no disponibles lo explican; el texto de la cuenta depende del rol | `672ea2fe`, `f03efc54` | `test_profile_transfer.py`, `test_approval_transfers_private_files_and_keeps_availability_unconfirmed`, `documentos-secciones.test.tsx`, `EditarCuentaScreen.test.tsx`, E2E `collaborator-profile.spec.ts` | Colaborador → `/app/perfil/editar`: la foto y el CV explican por qué no se pueden reemplazar todavía. `/app/configuracion/cuenta` no habla de «empresas» |
| **SAFE-20** Avisos y preferencias en los tres perfiles | Contrato de eventos con destino, cursor, contador sin leer, canales independientes y destinos multiempresa. Las dos decisiones que quedaron abiertas se cerraron en el segundo plan (§4) | `10695ad4`, `5c331c07`, `14a34868`, `412c2987`, `0d0013a7`, `2a15ed03` y siguientes | `test_safe20_notifications.py`, `NotificationsPanel.test.tsx`, `useTopbarItems.test.tsx`, E2E `marketplace-request-lifecycle` y `company-obligation-notification` | Colaborador acepta una solicitud → la campana de la Empresa la muestra, «Abrir» lleva al detalle y el contador baja |
| **SAFE-21** Plan, suscripción, pago y permisos en Empresa | Un solo estado (sin plan, simulado, real, prueba, vencido o cancelado) en todas las vistas | `355f01ca` | `useMySubscription.test.tsx`, `PlanScreen.test.tsx`, `MetodosPagoScreen.test.tsx`, E2E `subscription.spec.ts` y `payment-methods.spec.ts` | Con plan simulado, `/app/configuracion` dice «Plan … · inicio simulado» y `/app/plan/metodos-pago` explica que no hay cobros |
| **SAFE-22** Acciones públicas honestas | El contacto se guarda (`0052`) con su borrador; no hay botón de Google sin inicio federado; el CTA de planes lleva a registro o ingreso | `373886a6`, `9f1ed6e6` | `test_public_contact.py`, `ContactoPage.test.tsx`, `LoginPage.test.tsx`, `PlanesPage.test.tsx`, E2E `public-contact.spec.ts` | `/contacto`: envía y aparece la confirmación. Si el servidor falla, los datos se conservan. `/login` no muestra Google |

### Fase 5. Operación y supervisión administrativa

| Ítem | Qué se hizo | Commits | Pruebas automáticas | Verificación manual |
|---|---|---|---|---|
| **SAFE-23** Catálogos administrativos persistentes | Cambios con MFA, CSRF y auditoría; código inmutable; conflicto ante revisiones obsoletas | `54e71696` | `test_admin_master_catalog.py`, `AdminParametersScreen.test.tsx`, E2E `admin-normative-catalog.spec.ts` | Admin edita un catálogo, recarga y el cambio se ve también desde Empresa |
| **SAFE-24** Dashboard y planes medibles | Métricas por mes con cohortes; gráfico «Crecimiento de la plataforma» y lecturas «Qué dice el periodo» | `6abebbc6` | `test_admin_dashboard_metrics.py`, `test_admin_plans.py`, `AdminDashboardScreen.test.tsx`, E2E `admin-dashboard-metrics.spec.ts` | Admin → `/app/dashboard`: los rangos de 3, 6 y 12 meses cambian el gráfico y las lecturas |
| **SAFE-25** Incidencias y auditoría sin perder ni duplicar | Cursor estable `(created_at, id)`, filtros y conteos en el servidor, redacción de datos sensibles en detalle y exportación. **Segunda revisión hecha**: el cursor coincide con el orden, la búsqueda va parametrizada y las tablas y columnas salen de una lista fija | `4ff7ce65`, `af28f674`, `6e0968a5`, `7d8d0507`, `b6b3c228`, `fba89868` | `test_admin_operations_audit.py`, `test_redaction.py`, `AdminAuditScreen.test.tsx`, E2E `admin-operations-audit.spec.ts` | `/app/admin/incidencias-auditoria`: «Cargar más» no repite filas. `?incidencia=CÓDIGO` abre esa incidencia (ver §4.3) |
| **SAFE-26** Tutoriales consumibles | YouTube y Vimeo con su reproductor; archivos con el reproductor nativo; enlace de salida si falla; controles accesibles con teclado; el admin ve cómo se reproducirá cada enlace. **Comunicaciones dejó de ser de solo lectura** (§4.5) | `84ced868`, `fa75bbb5`, `095f18da` | `AdminTutorialsScreen.test.tsx`, `VideoModal.test.tsx`, `deployCsp.test.ts`, E2E `admin-tutorials.spec.ts` | Admin → `/app/tutoriales` publica un video y Empresa lo reproduce. Pendiente de infraestructura: §6 |
| **SAFE-27** Caja: ingresos, egresos y proyección | Saldo inicial, movimientos programados y ejecutados, proyección a 31 días, reversiones y CSV. El bloqueo de Ruff desapareció porque el archivo que lo causaba ya no existe | `9bc33449`, `29eafcbc`, `2d023ba8`, `99cad3ce` | `test_cash_flow.py` reproduce el ejemplo del plan: USD 1.000 iniciales, +500 por cobrar, −400 a proveedores y −200 de impuestos dan **900 proyectados**, con el saldo real intacto hasta liquidar; cubre además cobro vencido, corrección, impuesto sin monto, pago parcial y reversión. También `test_cash_flow_migration.py` y `CajaScreen.test.tsx` | Empresa → `/app/caja`: registra ese ejemplo y comprueba «Saldo real» y «Saldo proyectado a 30 días» |
| **SAFE-28** Correo y pagos por entorno | Se documentó qué funciona en cada entorno: buzón local y cobros `SAFE_MOCK`; no hay proveedor externo habilitado | `66358d0c`, `e02f0254` | — | `README.md` y `docs/README.md` describen el estado por entorno |
| **SAFE-29** Regresión final | Se ejecutó en el segundo plan (P6): ver §2 | — | Toda la §2 | — |

---

## 4. Segundo plan: P1 a P7 y Q2 (2026-12-07)

### 4.1 Arreglos al probar `main` tras integrar a A, B y C

- **`fdb7b1fd` · desborde horizontal real en móvil.** En el dashboard de Empresa, la página medía 51 px más que la pantalla de 390 px. Los tooltips ocultos de `SemaforoHeatmap` solo eran transparentes y seguían ocupando espacio fuera de la pantalla; ahora se ocultan con `display` hasta el hover o el foco. El spec `multi-profile-routes` ahora nombra los elementos que desbordan.
  - Verificar: con un viewport de 390×844, en `/app/dashboard` se cumple `document.documentElement.scrollWidth - innerWidth ≤ 1`.
- **`2ccdbb32` · 16 specs E2E desactualizados por los rediseños**, sin defecto de producto. También se agregó `.gitattributes` para los artefactos OpenAPI.
- **`e8f37463` · P1:** el runner E2E prueba el build de producción por defecto y admite `--dev`; el README lo explica.

### 4.2 Avisos de Administración (P3.1) · `7fd0f9ef`

- **Qué hace.** Cada administrador activo recibe un aviso cuando llega una **postulación profesional** o se registra una **incidencia nueva**. Una incidencia que se repite actualiza la abierta y no vuelve a avisar.
  - Cada administrador decide el canal en su configuración: bandeja (`notificaciones_internas`) o correo (`notificaciones_correo`).
  - La clave de deduplicación `admin:{evento}:{id}:{admin}` evita avisos duplicados en reintentos.
  - Una postulación reenviada con el mismo correo no genera un aviso nuevo.
- **Dónde está.**
  - Migración `0054_admin_notifications`: `notificacion_empresa.empresa_id` pasa a ser opcional y se exige un destinatario.
  - `notify_admins` en `backend/app/modules/notifications/events.py`, invocado desde `professional_applications/service.py` y desde el middleware de incidencias (`app/api/middleware.py`).
  - Campana en `AdminTopbar.tsx`; `/app/notificaciones` habilitado para el admin.
  - Enlaces profundos: `?tab=applications&postulacion=ID` en `AdminApplicationsPanel.tsx` y `?incidencia=CÓDIGO` en `AdminAuditScreen.tsx`.
  - El texto de Configuración del admin ya no dice «todavía no se generan».
- **Pruebas.** `test_admin_notifications.py` (admin activo, admin silenciado e inactivo, idempotencia, correo en outbox, sin empresa), `test_operational_error_incidents.py` (dos errores 503 iguales generan una incidencia y un aviso) y `AdminTopbar.test.tsx`.
- **Verificación manual.**
  1. Envía una postulación en `/postulacion`. Si el escáner local no está disponible, inserta el aviso con `notify_admins` desde un script contra `safe_dev`.
  2. Admin → la campana muestra «Nueva postulación profesional» con el contador.
  3. «Abrir» lleva a Usuarios → Postulaciones con el expediente abierto, la URL se limpia y el aviso queda leído.
  4. Con `/app/admin/incidencias-auditoria?incidencia=<código>` se abre esa incidencia.

### 4.3 Recordatorio de cita 24 horas antes (P3.2) · `8d4afb9f`

- **Qué hace.** Avisa a la Empresa (preferencia `notificaciones_contacto`) y al Colaborador (categoría `APPOINTMENT_REMINDER`, con plantilla de correo «Recordatorio de tu cita en SAFE») cuando una cita `PROGRAMADA` o `CONFIRMADA` empieza en las próximas 24 horas.
  - Una reprogramación genera un recordatorio nuevo.
  - `FOR UPDATE SKIP LOCKED` y la clave por fecha de inicio evitan duplicados.
- **Dónde está.**
  - Migración `0055_appointment_reminders` agrega `cita.recordatorio_para`, la hora de inicio para la que ya se avisó.
  - `backend/app/modules/marketplace/reminders.py`, invocado desde el ciclo de `marketplace/lifecycle.py` cada 60 segundos.
  - En `/app/configuracion` del colaborador, la fila «Recordatorios de citas» ya no aparece como pendiente.
- **Pruebas.** `test_appointment_reminders.py` cubre fuera de ventana, dentro de ventana una sola vez y reprogramación con un aviso nuevo.
- **Verificación manual.** Con el backend corriendo, mueve una cita de `safe_dev` a «ahora + 2 h». Al minuto aparecen los avisos en la campana de la Empresa y del Colaborador, con destino a la solicitud.

### 4.4 Comunicaciones de Administración y «Novedades» (P3.3) · `22136f48` y `553125dc`

- **Qué hace.**
  - El admin redacta un comunicado (tipo Aviso, Cambio normativo o Noticia; audiencia Empresas, Profesionales o ambas), lo edita mientras es borrador, lo **publica** y lo **archiva**.
  - Publicar reparte el comunicado **una sola vez**, porque la transición está protegida por estado. Empresa lo recibe en su bandeja (tipo `COMUNICADO`) y Colaborador como «Novedades» (`PRODUCT_UPDATES`, con plantilla de correo «Novedades de SAFE»).
  - Guarda cuántos destinatarios hubo. Cada acción pide el código MFA (step-up), exige CSRF y queda auditada.
  - Las plantillas de correo siguen como referencia de solo lectura, porque viven en el código.
  - Se retiraron los datos de muestra de comunicaciones.
- **Dónde está.**
  - Migración `0056_communications` (tabla `comunicado`).
  - `backend/app/modules/admin/communications.py` y `communication_schemas.py`.
  - Endpoints `GET/POST /api/v1/admin/communications`, `PUT /api/v1/admin/communications/{id}` y `POST /api/v1/admin/communications/{id}/{publish|archive}`.
  - `frontend/src/portal/admin/contenido/AdminCommunicationsPanel.tsx`.
  - `comunicado` se agregó a `RUNTIME_TABLES` de `seed_demo.py`.
- **Pruebas.** `test_admin_communications.py` (crear, editar, publicar, rechazo de doble publicación y de edición tardía con 409, llegada a Empresa y a Colaborador, archivo), `test_admin_authorization.py` (la lectura exige admin), `AdminContentScreen.test.tsx` y el E2E `admin-tutorials.spec.ts`.
- **Verificación manual.**
  1. Admin → `/app/admin/alertas-contenido` → «Nueva comunicación» → guardar borrador con el código MFA.
  2. «Publicar» y luego «Publicar y enviar».
  3. La empresa y el colaborador demo reciben el aviso en la campana.
  4. Publicar otra vez no es posible.
  5. La pestaña Plantillas dice «solo lectura».

### 4.5 Verificaciones sin cambios de código (P2, P4 y P5)

Están resumidas en la §3 (SAFE-17, 18, 19, 22, 25, 26 y 27). Riesgo menor anotado: dos envíos **exactamente simultáneos** de la misma postulación no tienen un índice único que los frene. Hoy lo evitan el botón, que se bloquea al enviar, y la consulta previa por correo.

### 4.6 Dependencias (P7) · `eb18b233`

- `npm audit fix` actualizó `cross-spawn` y `minimatch` (alertas crítica y alta), y `filelock` pasó a 4.3.3 en `uv.lock`.
- Resultado: `npm audit` sin vulnerabilidades y `pip-audit` sin hallazgos.
- Las ramas de Dependabot se borraron a pedido del usuario; sus otras actualizaciones menores volverán como PR.

### 4.7 Bundle inicial (Q2) · `994d8375`

- **Qué cambió.**
  - `motion.*` pasó a `m.*` en 21 archivos, con `<LazyMotion features={…} strict>` en `frontend/src/main.tsx`.
  - Las funciones de animación `domMax` (necesarias por `layout` y `layoutId`) se cargan bajo demanda desde `src/lib/motion-features.ts`.
  - React y React Router quedaron en su propio chunk (`manualChunks` en `vite.config.ts`).
- **Resultado.** Antes había un solo chunk de 655 kB; ahora la app pesa 365 kB y el framework 182 kB, sin aviso de tamaño.
- **Verificación manual.** Recorre las pantallas con animaciones y revisa que la consola no tenga errores de `LazyMotion` (`strict` hace fallar cualquier `motion.*` que quede):
  - Dashboard de Empresa: anillo de salud y sparklines.
  - `/app/financiero`: pestañas «6 meses», «12 meses» y «Todo», donde la píldora se desliza (`layoutId`).
  - Ayudas (i): aparecen y desaparecen (`AnimatePresence`).
  - `/app/indicadores/principales`: reordenamiento con `layout`.
  - Botón de modo oscuro.

---

## 5. Lista de confirmación rápida

Marca cada punto al comprobarlo:

- [ ] §2 completa con los mismos resultados (7/7, 725/725, 88 E2E y 1 omitida, 0 vulnerabilidades, sin aviso de bundle).
- [ ] `alembic heads` = `0056_communications`, y `alembic upgrade head` sobre `safe_dev` no falla.
- [ ] La campana del admin recibe postulaciones e incidencias, y los enlaces profundos abren el detalle.
- [ ] El recordatorio de cita llega a ambas partes una vez y otra vez tras reprogramar.
- [ ] Una comunicación publicada llega a Empresa y Colaborador una sola vez.
- [ ] En móvil (390 px) no hay desborde en `/`, `/planes`, `/login`, `/app/dashboard`, `/app/financiero`, `/app/marketplace` ni `/app/configuracion`.
- [ ] Las animaciones funcionan y la consola no tiene errores de `LazyMotion`.

---

## 6. Lo que no se puede confirmar en local y deuda conocida

- **CSP en un despliegue real (SAFE-26).** `deploy/Caddyfile` ya permite `https://www.youtube-nocookie.com` y `https://player.vimeo.com` en `frame-src`, y `deployCsp.test.ts` lo comprueba. Falta revisar con `curl -I https://<host>/` en el servidor real y reproducir un video de cada proveedor.
- **Proveedores externos (SAFE-28).** No hay proveedor de correo ni de pagos habilitado: el correo va al buzón local y los cobros son `SAFE_MOCK`. Está documentado por entorno en `README.md` y `docs/README.md`.
- **Lint.** 79 avisos y 0 errores, casi todos de `react-hooks/set-state-in-effect`.
- **Postulación simultánea.** Opcionalmente, un índice único parcial por correo en estados activos (§4.5).
- **Dependabot.** Volverá a proponer las actualizaciones menores (imágenes Docker, grupos npm y Python, `cyclonedx-bom` 9, que exige subir el tope `<9` en `backend/pyproject.toml`).
