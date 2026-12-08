# Análisis arquitectónico de SAFE (cliente-servidor, uso local)

Este documento reúne y contrasta tres análisis técnicos del repositorio para que quien arme el próximo plan tenga el contexto completo sin repetir la investigación. **No es un plan**: describe cómo funciona SAFE, qué está bien, qué está mal, con qué evidencia y en qué dirección conviene corregir. Las decisiones de prioridad y alcance quedan para el plan.

## 0. Cómo usar este documento

**Fuentes contrastadas** (todas sobre `main` en `eab42ebf`, 2026-12-08):

| Clave | Fuente | Método |
|---|---|---|
| **C** | Análisis de Claude | Lectura del código, ejecución de comprobaciones (auditoría de rutas de la app real, reproducción de la carrera CSRF, introspección de PostgreSQL, grafo de imports, detección de archivos sin importar, estadísticas de lint, historial de GitHub Actions, metadatos de imágenes) |
| **X** | Análisis de Codex | Lectura estática de los 1.048 archivos versionados (~213.000 líneas con generados y locks) e inspección de los 18 binarios. No ejecutó servicios ni pruebas |
| **Q** | Reporte de Codex con 200 preguntas (100 generales de ERP/SaaS aplicadas a SAFE y 100 específicas) | Respuestas basadas en la lectura del código y en las verificaciones de las rondas anteriores |

**Estado de verificación de cada hallazgo** (comprobado por Claude al consolidar este documento):

- **Reproducido**: se ejecutó y se observó el comportamiento.
- **Confirmado**: se leyó el código citado y respalda el hallazgo.
- **Reportado**: lo afirma una fuente y es plausible, pero no se reverificó. Conviene confirmarlo antes de planificar una corrección.

**Severidad**, pensada para un uso local con cuentas demo:

- **Alta**: pérdida de datos, escritura en el lugar equivocado, credenciales que siguen vigentes o exposición de datos personales.
- **Media**: comportamiento incorrecto, fallos intermitentes o deuda que ya genera errores.
- **Baja**: higiene, mantenibilidad o riesgo que solo aparece fuera de local.

Los identificadores (`DAT-01`, `EMP-01`…) existen para que el plan pueda citar cada hallazgo.

---

## 1. Resumen ejecutivo

**Veredicto conjunto.** La arquitectura de SAFE es adecuada y defendible para una aplicación local:

- Un backend monolítico modular (FastAPI) sobre una sola base transaccional (PostgreSQL).
- Un frontend React separado con tres portales por rol.
- Controles de seguridad serios por flujo: sesiones, MFA, CSRF, autorización por propiedad, auditoría, outbox e idempotencia.

Ninguno de los tres análisis recomienda reemplazar el stack.

**Los problemas no están en las piezas, sino en las fronteras entre ellas.** Hay garantías que se reparten entre la pantalla, la sesión, la API y la base, y al unirlas quedan huecos. Los tres de mayor peso:

1. **Qué base puede tocar una prueba.** El reinicio de esquema de pytest y el runner E2E no verifican de forma estricta que el destino sea desechable (`DAT-01`, `DAT-02`).
2. **Qué empresa se afecta al guardar.** La empresa activa vive en la fila de sesión, compartida por todas las pestañas, mientras React muestra otra (`EMP-01`).
3. **Qué credenciales siguen vigentes durante un cambio de cuenta.** Los enlaces de recuperación sobreviven a cambios de contraseña o correo, y hay una carrera entre el login y la revocación (`IDN-01`, `IDN-03`).

**A eso se suman cuatro grupos más:**

- **Defectos concretos confirmados:** fecha fija en las alertas, textos corruptos, carrera de CSRF reproducida, postulación imposible sin ClamAV y worker que no arranca.
- **Un hallazgo de privacidad:** una foto del equipo con GPS.
- **Deuda arquitectónica:** modo demo mezclado con datos reales en el frontend, código muerto, ciclos entre módulos y motores duplicados.
- **Infraestructura de producción** que un proyecto local no necesita.

---

## 2. Cómo funciona SAFE

```mermaid
flowchart LR
    N[Navegador: React 18 + Vite] -->|/api/v1 vía proxy de Vite| A[FastAPI: 27 routers, 198 rutas]
    A --> M[Módulos de dominio: 17]
    M -->|SQL explícito, una transacción por petición| P[(PostgreSQL 18: 76 tablas, 57 triggers)]
    A --> F[Archivos privados: .private-uploads]
    A --> C[ClamAV: solo postulaciones]
    A -->|correos directos| S[Buzón local: .email-sink]
    A -. bucle cada 60 s .-> L[Marketplace: vencimientos y recordatorios de cita]
    P --> W[Worker de outbox: proceso aparte]
    W --> S
```

### 2.1 Procesos en local

| Proceso | Cómo arranca | Qué hace |
|---|---|---|
| API (Uvicorn `--reload`, puerto 8000) | `python dev.py` | Atiende HTTP. Además corre dentro un bucle cada 60 s que vence solicitudes de Marketplace y envía recordatorios de cita (`marketplace/lifecycle.py`, `marketplace/reminders.py`) |
| Vite (puerto 5173) | `python dev.py` | Sirve el frontend y reenvía `/api/v1` a la API |
| Worker de notificaciones | **A mano**: `python -m app.modules.notifications.worker` (README) | Procesa la outbox: correos encolados, barrido diario de recordatorios tributarios y resúmenes periódicos |
| PostgreSQL | Servicio del sistema | Bases `safe_dev` (desarrollo/demo) y `safe_test` (desechable para pruebas) |
| ClamAV | No configurado en local | Escanea adjuntos de postulaciones. Sin él, la postulación falla cerrada (503) |

### 2.2 Recorrido de una petición

1. **Middlewares ASGI** (`app/main.py`, `app/api/middleware.py`, `app/api/rate_limit.py`), del más externo al más interno: CORS → IP real tras proxy de confianza → `X-Request-ID`, log de acceso y registro de incidencias en 5xx → cabeceras de seguridad → límite global por IP (apagado en local) → límite de tamaño solo para postulaciones.
2. **Dependencias de la ruta:**
   - Una *unit of work* por petición (`app/db/unit_of_work.py`): una transacción con rollback si no hubo commit.
   - Validación de sesión: cookie `HttpOnly` y token guardado como SHA-256.
   - CSRF de doble cookie en las rutas que modifican datos.
   - Permisos de administrador con step-up MFA en escrituras sensibles.
3. **Servicio de dominio** (`app/modules/<dominio>`) con SQL explícito (`text()`): **642 sentencias y 0 consultas ORM**.
4. **Commit explícito** del caso de uso. Si corresponde, la auditoría (`core/audit.py`, de solo adición) y el evento de outbox se guardan en la misma transacción.
5. **Errores:** las respuestas son genéricas, llevan `request_id` y no incluyen trazas. Los 5xx se agrupan como incidencias y avisan a los administradores.

### 2.3 Datos

- **Esquema:**
  - `alembic/baseline/safe_baseline_schema.sql` (4.443 líneas, 58 tablas iniciales) más 56 migraciones escritas a mano.
  - Cabeza actual: `0057_collab_notification_types`.
  - En la base: 76 tablas, 216 índices, 57 triggers.
  - Los triggers son 40 `updated_at`, 13 de inmutabilidad (auditoría e historial) y 4 de reglas financieras y de citas.
  - Extensiones: `pgcrypto`, `pg_trgm` y `btree_gist`.
- **Dinero:** `Decimal` en Python y `NUMERIC` en PostgreSQL.
- **Versionado:** los cierres financieros, indicadores y simulaciones guardan instantáneas de fórmula y parámetros.
- **Empresa activa:** se guarda en `sesion_usuario.empresa_activa_id`. 28 rutas `/me/*` la resuelven desde la sesión; otras reciben el ID explícito.

### 2.4 Frontend

- **Stack:** React 18, TypeScript, Vite 6, Tailwind 4, React Router 7.
- **Carga:** 62 rutas con carga diferida, error boundary global y `LazyMotion` con funciones de animación cargadas bajo demanda.
- **Bundle inicial:** 365 kB de app + 182 kB de framework. El build falla si un chunk supera 500 kB (`frontend/vite.chunks.mjs`).
- **Estado:** `AuthContext` (sesión), `PortalDataContext` (empresa, datos del portal, Tour y semillas; 806 líneas) y `AdminDataContext` (semillas del admin).
- **Cliente API** (`src/api/client.ts` y `src/api/public.ts`, 3.198 líneas):
  - Tipos generados desde OpenAPI (`src/api/generated/`), con `npm run api:check` para detectar desfases.
  - Cada mutación pide antes un token CSRF.

### 2.5 Cifras de referencia

| Métrica | Valor |
|---|---|
| Archivos versionados | 1.048 |
| Líneas de código | Backend ~35.000 (+~35.000 de pruebas), frontend ~85.000 |
| Rutas de API | 198 en local (83 GET, 73 POST, 21 PUT, 16 PATCH, 5 DELETE); el OpenAPI generado en entorno `test` describe 194 operaciones porque excluye las 4 rutas del buzón local |
| Rutas públicas (sin sesión) | 18 |
| Mutaciones sin CSRF | 3 (registro, verificación de correo y webhook firmado) |
| Pruebas | 918 backend (229 unitarias, 12 de contrato, 425 de integración; resto parametrizadas), 727 Vitest, 88 Playwright + 1 omitida a propósito |
| Lint frontend | 0 errores, 79 avisos |
| Peso del historial Git | 48 MB (incluye un `node_modules` versionado en el pasado) |

---

## 3. Lo que está bien (conservar)

Los tres análisis coinciden en conservar estas decisiones:

| Área | Qué está bien | Evidencia |
|---|---|---|
| **Stack y estructura** | PostgreSQL + Alembic + backend modular + outbox sostienen transacciones, integridad, auditoría y trabajos recuperables sin servicios extra | `app/main.py`, `app/db/unit_of_work.py`, `modules/notifications/outbox.py` |
| **Autenticación** | argon2id ejecutado en un hilo, hash ficticio para igualar tiempos, sesiones guardadas como hash, TOTP con anti-repetición, secreto MFA cifrado con pgcrypto, freno a la fuerza bruta por cuenta e IP | `modules/identity/sessions.py`, `totp.py`, `login_throttle.py` |
| **Autorización** | Propiedad comprobada en el servidor para Caja, Financiero y exportaciones; administración con MFA obligatorio y step-up en acciones sensibles; descargas privadas autorizadas por la API | `core/authorization.py`, `identity/admin_authorization.py` |
| **CSRF y CORS** | Doble cookie con comparación en tiempo constante en 195 de 198 mutaciones; CORS sin comodín con credenciales | `core/csrf.py`, `core/config.py` |
| **Inyección** | Sin inyección SQL: el SQL dinámico solo interpola identificadores de listas fijas y las claves vienen de modelos Pydantic con `extra="forbid"`. Sin `eval`, `exec` ni `pickle` | `admin/master_catalog.py`, `financial_catalog.py`, `simulation_catalog.py` |
| **Fórmulas** | Se validan sobre el AST con operadores permitidos y límite de nodos; nunca se ejecutan | `admin/normative.py`, `simulations/formulas.py`, `finance/indicators.py` |
| **Archivos** | Límites por tipo, validación de contenido, re-codificación de imágenes, protección contra bombas de descompresión, claves de almacenamiento validadas y escáner que falla cerrado | `professional_applications/files.py` |
| **Errores y logs** | Respuestas genéricas con `request_id`, redacción de secretos y sin datos personales en logs | `core/errors.py`, `core/redaction.py` |
| **Consistencia** | Outbox con `SKIP LOCKED`, lease, reintentos exponenciales y estado `DEAD`; claves de idempotencia en Marketplace y pagos; bloqueos consultivos; índices únicos parciales («vigente»); auditoría protegida por trigger | `notifications/outbox.py`, `marketplace/*`, migraciones |
| **Historia** | Cierres e indicadores versionados con instantáneas de fórmula, magnitudes y umbrales; simulaciones con su fórmula y parámetros | `finance/*`, `simulations/*` |
| **Calidad** | `mypy --strict`, ruff con reglas de seguridad, `check.py` con 7 controles, `api:check`, límite de chunk, E2E sobre el build de producción y auditoría de integridad con 20 invariantes | `backend/check.py`, `frontend/package.json` |
| **Frontend** | Cookies `HttpOnly` (sin tokens en `localStorage`); sin `dangerouslySetInnerHTML` ni `eval`; carga diferida por ruta; error boundary | `src/auth`, `src/routes/screens.ts` |

---

## 4. Lo que está mal

La columna **Fuente** indica quién lo encontró (C, X, Q). **Estado** indica la verificación al consolidar el documento. **Dirección** es una pista de corrección, no un plan.

### 4.1 Datos y aislamiento de entornos (DAT)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **DAT-01** | Alta | El fixture de pytest ejecuta `DROP SCHEMA public CASCADE` sobre `SAFE_TEST_DATABASE_URL` sin comprobar `current_database()`. Si alguien cruza las variables y el rol tiene permiso, borra `safe_dev`. `backend/tests/conftest.py:48` | X · Confirmado | Validar el nombre real de la base antes del DDL; usar un rol de pruebas sin acceso a desarrollo; impedir corridas paralelas sobre el mismo destino |
| **DAT-02** | Alta | El runner E2E acepta `safe_dev/local` como destino (crea y limpia fixtures allí), aunque el README indica usar `safe_test`. `backend/tests/e2e/run_collaborator_browser.py:64` | X · Confirmado | Compartir con pytest una sola política de destinos desechables |
| **DAT-03** | Media | Criterio de downgrade inconsistente: 22 migraciones destruyen datos al revertir sin guarda (p. ej. `0033` borra la outbox, `0042` borra el historial de reprogramaciones y colapsa estados, `0052` borra solicitudes de contacto) frente a 23 que sí rechazan el downgrade si hay datos | X (conteo C) · Confirmado | Unificar: bloquear el downgrade destructivo con datos o declararlo irreversible y exigir restauración |
| **DAT-04** | Media | El ensayo de respaldo cuenta filas y hace el dump en momentos distintos, no incluye los archivos privados referenciados ni comprueba secuencias, y su carpeta por defecto `.local-backups` **no está excluida de Git**. `backend/scripts/postgres_backup_drill.py:323` | X · Confirmado (`.gitignore`); resto Reportado | Respaldar base, archivos y configuración como conjunto, fuera del checkout |
| **DAT-05** | Media | Sin política de retención para eventos `PROCESSED` de la outbox, sesiones expiradas, tokens usados, `log_sistema`, avisos, incidencias, `.email-sink/` ni `.private-uploads/`: todo crece sin límite | C · Confirmado | Purga periódica idempotente con plazos explícitos |
| **DAT-06** | Baja | Alembic usa `target_metadata = Base.metadata`, pero no hay modelos ORM: `--autogenerate` no detecta nada. La verdad del esquema está solo en el SQL base y en las migraciones manuales. `backend/alembic/env.py:25` | C, Q · Confirmado | Decidir: quitar la fachada ORM o documentar que el esquema es solo SQL y comprobarlo con otra herramienta |
| **DAT-07** | Baja | `0057` reclasifica tipos desconocidos de avisos de colaborador por el título y su downgrade no restaura el tipo anterior | Q · Confirmado | Aceptable para datos demo; documentarlo |

### 4.2 Empresa activa y contexto (EMP)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **EMP-01** | Alta | La empresa activa se guarda en `sesion_usuario.empresa_activa_id`, compartida por todas las pestañas, y 28 rutas `/me/*` la resuelven desde ahí. React muestra su propia empresa activa. Si divergen, una pestaña puede **leer datos de una empresa bajo el nombre de otra** (Financiero etiqueta `/me/financial-records` con la empresa de la pestaña, `FinancieroScreen.tsx:65`) **y escribir en la empresa equivocada** (las reservas de Marketplace resuelven la empresa desde la sesión, `marketplace/reservations.py`). Afecta solo a empresas del mismo usuario; no se demostró acceso a empresas ajenas | X · Confirmado | Identidad de empresa explícita y autorizada de punta a punta (ID en la ruta o cuerpo, re-autorizado en el servidor y devuelto en la respuesta); asociar formularios y operaciones pendientes a esa identidad |
| **EMP-02** | Media | Editar empresa inicializa los campos una sola vez con `useState(empresaActiva…)`. Si llega la empresa real después, el formulario queda con el estado inicial. `EmpresaEditarScreen.tsx:151` | X · Confirmado | Montar el formulario solo con la empresa confirmada, o reinicializarlo por ID |
| **EMP-03** | Media | Caja conserva saldo, movimientos, borradores y modales de la empresa anterior mientras carga la nueva. `CajaScreen.tsx:93` | X · Reportado | Estado de transición explícito que bloquee guardar con datos anteriores |
| **EMP-04** | Media | El formulario de empresa envía `confirmar_datos_sensibles` automáticamente al detectar cambios fiscales, sin una acción explícita del usuario | Q · Reportado | Capturar la confirmación como acción propia y auditarla |
| **EMP-05** | Baja | Al abrir un aviso de otra empresa, primero se marca como leído y después se cambia de empresa. Si el cambio falla, el aviso queda leído sin abrirse. `NotificationsPanel.tsx:49-51` | Q · Confirmado | Marcar leído tras abrir con éxito |
| **EMP-06** | Baja | El Tour depende de guardas por vista: la semilla existe dentro del proveedor y no hay una regla de solo lectura en el servidor (el onboarding tiene escrituras legítimas) | Q · Reportado | Separar los datos del Tour del contexto real (ver `ARQ-01`) |

### 4.3 Identidad, sesiones y CSRF (IDN)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **IDN-01** | Alta | **Los enlaces de recuperación sobreviven a cambios de identidad.** Cambiar la contraseña no invalida los tokens `RECUPERACION_PASSWORD` pendientes, y cambiar el correo solo invalida `VERIFICACION_CORREO`. Un enlace enviado al correo anterior sigue sirviendo. `identity/recovery.py:137`, `identity/account.py:218` | X · Confirmado | Invalidar todos los enlaces pendientes en la misma transacción del cambio; vincular tokens a una versión de credenciales |
| **IDN-02** | Media | Dos solicitudes de recuperación simultáneas pueden dejar dos enlaces vigentes: invalidan e insertan sin bloqueo por cuenta. `identity/recovery.py:84` | X · Confirmado | Serializar la emisión por cuenta (bloqueo o índice único parcial) |
| **IDN-03** | Media | **Carrera entre el login y la revocación.** El login lee el usuario, verifica la contraseña y MFA, y crea la sesión después (`sessions.py:204-257`) sin revalidar una versión de credenciales. Si un cambio de contraseña o MFA revoca sesiones en ese intervalo, la nueva sesión nace con el estado anterior | X · Confirmado (orden) | Versión de credenciales comprobada al emitir y al validar sesiones |
| **IDN-04** | Media | **Carrera de CSRF.** `GET /security/csrf-token` rota la cookie en cada llamada y el cliente lo pide antes de cada mutación. Dos mutaciones solapadas: la primera falla con `403 CSRF_TOKEN_INVALID`. Además duplica el número de peticiones. `core/csrf.py:29`, `api/client.ts:29` | C, X · **Reproducido** | Token estable por sesión (reutilizar la cookie existente) y leerlo de la cookie en el cliente |
| **IDN-05** | Media | `AuthContext` convierte cualquier error de `/auth/me` (503, red caída) en «sin sesión», y `logout` borra el estado aunque el servidor no haya revocado. `src/auth/AuthContext.tsx:70`, `:110-116` | X · Confirmado | Distinguir sesión inválida de servicio caído; informar un cierre no confirmado |
| **IDN-06** | Baja | Posible interbloqueo: el step-up administrativo bloquea sesión→usuario y el cambio de contraseña usuario→sesiones | Q · Reportado | Orden único de bloqueo |
| **IDN-07** | Baja | Cada petición autenticada valida la sesión dos veces con la misma consulta (`get_authenticated_session` y luego `require_current_session`). `api/v1/auth.py:66` | C · Confirmado | Una sola validación que devuelva rol y estado MFA |
| **IDN-08** | Baja | El freno al login y el límite global viven en memoria: se reinician con cada reinicio, y con `--reload` en cada guardado de código | C · Confirmado | Aceptable en local; documentarlo |
| **IDN-09** | Baja | Registro y verificación de correo no exigen CSRF (son públicos y no usan sesión) | C · Reproducido (auditoría de rutas) | Decidir si se uniforma |

### 4.4 Privacidad y exposición de datos (PRV)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **PRV-01** | Alta | `frontend/public/team/fabian.jpg` tiene **GPS** (15 campos: latitud, longitud y altitud) y datos de cámara y fecha. Se sirve en «Acerca de» y está en el historial de Git | X · **Reproducido** (sin leer los valores) | Reemplazarla por una versión sin metadatos; revisar las otras imágenes de `public/`; considerar que el historial y las copias ya compartidas la conservan |
| **PRV-02** | Media | La postulación pública, al encontrar una postulación con el mismo correo, **devuelve su ID, fecha y estado** a cualquiera que conozca ese correo. `professional_applications/service.py:104-123` | X · Confirmado | Recibo genérico idéntico para nuevas y repetidas |
| **PRV-03** | Media | Las rutas `/dev/correos/*` devuelven enlaces activos de verificación, recuperación y activación sin autenticar al solicitante; la frontera es la IP *loopback* vista por la API (un proxy o túnel la cambia). Los archivos del buzón no se purgan. `api/v1/dev_email.py:32` | C, X · Confirmado | Activación explícita por bandera, purga del buzón, nunca con cuentas reales |
| **PRV-04** | Baja | El valor de ejemplo de `SAFE_MFA_ENCRYPTION_KEY` en `backend/.env.example` tiene longitud válida: si se copia sin cambiar, los secretos MFA se cifran con una clave pública. (El `.env` actual del dueño usa una clave propia de 64 caracteres) | C · Confirmado | Placeholder inválido a propósito y validación que rechace el valor de ejemplo |
| **PRV-05** | Baja | La clave MFA viaja como parámetro SQL en cada login (`pgp_sym_decrypt(..., :key)`); con el log de sentencias de PostgreSQL activo quedaría escrita en los logs. `identity/sessions.py:228` | C · Confirmado | Descifrar en la aplicación o documentar la restricción de logs |
| **PRV-06** | Baja | El CSV de Caja escribe texto libre sin neutralizar fórmulas (`=`, `+`, `-`, `@`): inyección de fórmulas al abrirlo en una hoja de cálculo (afecta los datos del propio usuario). `api/v1/cash_flow.py:228` | X · Confirmado | Prefijar o escapar los campos libres |
| **PRV-07** | Baja | El borrador de registro de empresa (RUC, representante) se guarda en `sessionStorage` | C · Confirmado | Aceptable (se borra al cerrar la pestaña); documentarlo |

### 4.5 Consistencia y concurrencia (CON)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **CON-01** | Media | La outbox completa o reintenta un evento comprobando ID y estado, pero no quién lo reclamó: un worker retrasado puede cerrar un evento que ya retomó otro. `notifications/outbox.py:31-38` | X · Confirmado | Token o generación por reclamación |
| **CON-02** | Media | **Dos mecanismos de correo.** 6 envíos directos dentro de la petición, a veces antes del commit (registro, recuperación, cambio de correo, activación, aviso de rechazo), frente a 7 por la outbox. Un fallo tras enviar puede dejar un enlace a un token que no se guardó. `api/v1/auth.py:122,175`, `api/v1/admin.py:1313,1335,1401`, `identity/account.py:235` | C, X · Confirmado | Unificar en la outbox |
| **CON-03** | Media | Publicar un comunicado lee el borrador, cambia el estado y reparte la **lectura previa**: si otro administrador edita entre medio, se distribuye el contenido anterior. `admin/communications.py:155-175` | X, Q · Confirmado | Repartir los datos devueltos por el mismo `UPDATE … RETURNING` |
| **CON-04** | Media | Los resúmenes se programan por fecha de Ecuador pero sus límites de consulta usan **medianoche UTC** (las 19:00 locales del día anterior), y no se recupera una ventana perdida si el equipo estuvo apagado ese día. `notifications/digests.py:51-52` | X · Confirmado (UTC); recuperación Reportada | Ventanas en zona local; último periodo procesado persistido |
| **CON-05** | Media | Caja: una reversión puede tener fecha efectiva anterior a la ejecución original, el historial usa la dirección actual del movimiento, y dos altas simultáneas del saldo inicial chocan contra una restricción sin tratarse como conflicto esperado. `cash_flow/service.py:448` | X, Q · Reportado | Fijar cronología y dirección en los eventos |
| **CON-06** | Baja | Dos planificadores: el bucle dentro de la API (Marketplace) y el worker separado (outbox) | C, X · Confirmado | Decidir un solo lugar para el trabajo periódico |
| **CON-07** | Baja | El recordatorio de cita deduplica a la Empresa con una clave por cita e inicio, pero al Colaborador no (`notificacion_colaborador` no tiene `dedupe_key`): volver a un horario ya avisado repite el aviso al Colaborador | Q · Confirmado | Clave de deduplicación también para colaborador |

### 4.6 Defectos funcionales confirmados (FUN)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **FUN-01** | Alta (demo) | `HOY_OBLIGACIONES = '2026-08-13'` es una fecha fija y se usa **con datos reales** para clasificar las alertas de la barra: una obligación vencida en diciembre se muestra como «atención». Además, la campana depende de una caché que se llena al visitar otras vistas. `src/portal/obligaciones/calculo.ts:3`, `src/portal/components/useTopbarItems.ts:46` | C, X · Confirmado | Un solo reloj con fecha de Ecuador para Dashboard, campana y Obligaciones |
| **FUN-02** | Media | Texto corrupto (doble codificación UTF-8) en 3 mensajes que ve el usuario: «postulaciÃ³n», «todavÃ­a», «fÃ³rmula» (`api/middleware.py:177`, `api/v1/marketplace.py:322`, `admin/financial_catalog.py:575`). Hay pruebas que exigen el texto corrupto. Algunos mensajes además omiten tildes («contrasena», `identity/recovery.py`) | C · Confirmado | Corregir textos y pruebas; prueba que busque secuencias corruptas |
| **FUN-03** | Alta (local) | La postulación pública **siempre responde 503 en local**: no hay ClamAV configurado y ni `.env.example` ni el README lo mencionan. `professional_applications/files.py:263` | C, X · Confirmado | Decidir: documentar ClamAV local o un modo de escáner local explícito y señalado |
| **FUN-04** | Media | `dev.py` no arranca el worker: correos encolados, barrido diario de recordatorios tributarios y resúmenes no se procesan en la demo | C, X · Confirmado | Arrancarlo desde `dev.py` o avisar al iniciar |
| **FUN-05** | Media | «Hoy» se calcula con `toISOString().slice(0, 10)` (UTC): desde las 19:00 de Ecuador «hoy» pasa a ser mañana (fecha propuesta al liquidar en Caja, nombres de exportación, etc.). `src/portal/caja/MovimientoCajaDialog.tsx:28` y otros | C · Confirmado | Utilidad única de fecha local |
| **FUN-06** | Media | El detalle de un cierre descarta los indicadores del backend que no existen en la lista fija del frontend (`if (!local) return []`): un indicador nuevo del catálogo no aparece en esa pantalla. `src/portal/financiero/DetalleRegistroScreen.tsx:345-350` | C · Confirmado | Renderizar desde la respuesta del backend |
| **FUN-07** | Media | 33 componentes definidos dentro del render de otro (aviso de lint `react-hooks/static-components`): se vuelven a montar en cada render y pierden estado y foco | C · Reproducido | Extraerlos a nivel de módulo |
| **FUN-08** | Media | El uso del plan convierte fallos de consulta en listas vacías y muestra 0 (más certeza de la que hay) | Q · Reportado | Estado de error explícito; uso calculado por el backend |
| **FUN-09** | Baja | El modal de pago sigue consultando en algunos estados terminales (caducada, cancelada, reembolsada). `src/portal/marketplace/ReservaModal.tsx:202` | X · Reportado | Detener el sondeo en todos los estados terminales |
| **FUN-10** | Baja | Operaciones de la API sin uso en la UI: descarga de archivos de una postulación por el admin, `/me/entitlements` y `/obligations/applicability` | C · Confirmado | Decidir si se exponen en la UI o se retiran |

### 4.7 Arquitectura y mantenibilidad (ARQ)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **ARQ-01** | Media | **Frontend en «modo dual» (demo y real).** El build lleva datos ficticios (`admin/data/semilla.json` 74 KB, `data/semilla-portal.ts` 614 líneas, `marketplace/catalogo.ts` 1.014, `colaborador/semilla.ts` 456). `PortalDataContext` (806 líneas, 25 `useState`, 36 consumidores) usa esas semillas cuando la API no responde, y partes del admin siguen usando catálogos ficticios. No siempre se puede saber si una pantalla muestra datos reales | C, X · Confirmado | Aislar el Tour en su propio módulo cargado solo en modo Tour; quitar las semillas del flujo real |
| **ARQ-02** | Media | 13 archivos del frontend sin importar (~960 líneas), entre ellos `AdminRegistrationDialog` (443 líneas, valida duplicados contra usuarios ficticios y solo guarda en memoria), `AdminUserFullDetail`, `AdminUserDetailDrawer`, `AdminEmailTemplateDialog`, `UsoYPagos`, `BloqueEstado`, `AlertBox`, `KpiCard`, `StubViz`, `GoogleIcon` | C · Reproducido | Eliminarlos |
| **ARQ-03** | Baja | Código muerto en el backend: `Base` declarativo sin modelos, `get_session` (0 usos), `EventDispatcher` sin suscriptores y `record_event` sin llamadas | C, X · Confirmado | Eliminarlos (la outbox es la vía durable) |
| **ARQ-04** | Media | 5 dependencias cíclicas entre módulos: billing↔marketplace, collaborators↔marketplace, collaborators↔notifications, companies↔obligations, identity↔notifications. El middleware HTTP importa notificaciones y escribe en la base (inversión de capas) | C, X · Reproducido (grafo) | Contratos estrechos por dominio; un dueño por transición |
| **ARQ-05** | Media | Mecanismos duplicados: 3 motores CRUD genéricos de catálogo (maestro, financiero, simulación), 4 motores de fórmulas (normativo, simulaciones, tokenizador de indicadores y `formula.ts` del frontend) y cálculos financieros repetidos en el frontend (`financiero/calculo.ts`) | C · Confirmado | Un motor compartido; el frontend solo presenta lo que calcula el backend |
| **ARQ-06** | Media | Cliente API disperso: `public.ts` de 3.198 líneas con 3 formas de llamar (cliente tipado: 101 usos, `request()` con ruta escrita a mano: 53, adaptador); **166 tipos escritos a mano frente a 39 derivados** de OpenAPI; conversiones `as T`; CSRF añadido a mano en las mutaciones de catálogos; cuerpos `Record<string, unknown>` | C, X · Confirmado | Un solo cliente tipado dividido por dominio; tipos derivados del contrato |
| **ARQ-07** | Media | Sin capa de datos: 150 `useEffect`, 63 cancelaciones escritas a mano y 6 cachés de módulo ad hoc. La invalidación al guardar o cambiar de empresa varía por pantalla | C, X · Confirmado | Capa de datos común con caché e invalidación por empresa |
| **ARQ-08** | Baja | Archivos demasiado grandes: `api/v1/admin.py` (1.482), `admin/normative.py` (1.474), `finance/drafts.py` (1.086), `scripts/seed_demo.py` (1.436), runner E2E (1.359), `public.ts` (3.198), `PortalDataContext` (806) | C, X · Confirmado | Dividir por responsabilidad |
| **ARQ-09** | Baja | Nombres en idiomas mezclados: rutas `/companies` junto a `/dev/correos`, campos `razon_social` junto a `unread_count`, logs en inglés y español | C · Confirmado | Convención única |
| **ARQ-10** | Baja | `notificacion_empresa` ya guarda avisos de administración y comunicados (el nombre no corresponde); las dos tablas de avisos tienen idempotencia distinta | C · Confirmado | Renombrar o unificar la bandeja por usuario |

### 4.8 Rendimiento y crecimiento (REN)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **REN-01** | Media | La postulación decodifica y re-codifica imágenes (hasta 20 MP) con Pillow **dentro del event loop** (`professional_applications/service.py:66`) y mantiene la transacción y el bloqueo por correo abiertos durante el escaneo y el guardado | C, X · Confirmado | Procesar en un hilo; acortar la transacción |
| **REN-02** | Media | Caja carga movimientos, ejecuciones, auditoría y proyección antes de filtrar, y el CSV reutiliza toda esa carga. `cash_flow/service.py:574` | X · Reportado | Filtrar y agregar en SQL; paginar |
| **REN-03** | Baja | La exportación financiera consulta detalles por registro; el auditor de integridad reúne todos los IDs infractores antes de limitar la muestra. `exports/service.py:121`, `admin/integrity.py:227` | X · Reportado | Agregar en SQL |
| **REN-04** | Baja | Perfil y vista previa del colaborador cargan páginas de servicios y reseñas en serie | X · Reportado | Paginación visible |
| **REN-05** | Baja | Las búsquedas usan `OFFSET` (solo auditoría tiene cursor estable) | Q · Reportado | Cursor donde crezca el volumen |
| **REN-06** | Baja | No hay mediciones (planes de consulta, latencias por pantalla) que respalden afirmaciones de rendimiento o índices | Q | Medir antes de optimizar |

### 4.9 Operación local (OPE)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **OPE-01** | Media | `dev.py` termina con código 0 tras abrir ventanas sin comprobar que la API y Vite respondan, ni la revisión de esquema, el worker o el escáner. `dev.py:322` | X · Confirmado | Comprobación de preparación al arrancar |
| **OPE-02** | Media | `/health/ready` solo ejecuta `SELECT 1`: con la base atrasada responde bien y luego falla en otras rutas (ya ocurrió: `safe_dev` en `0052` dio 500 en `GET /companies`). `api/v1/health.py:45` | C, X · Confirmado | Comparar `alembic_version` con la cabeza esperada |
| **OPE-03** | Media | `check.py` puede dar verde con las pruebas de base omitidas (sin DSN, pytest las salta) y solo comprueba que `alembic current` termine, no que esté en la cabeza. `backend/check.py:27-29` | X · Confirmado | Fallar si hay omisiones obligatorias o revisión distinta de la cabeza |
| **OPE-04** | Baja | El README instala con `pip install -e ".[dev]"` y CI con `uv sync --locked`: el lock no se usa en local | C, X · Confirmado | Un solo método con lock |
| **OPE-05** | Baja | Las pruebas pueden heredar variables SMTP del entorno del proceso (el adaptador local no se fuerza siempre). `tests/e2e/run_collaborator_browser.py:1010` | X · Reportado | Forzar el adaptador local en pruebas |
| **OPE-06** | Baja | La demo depende de internet: Google Fonts, Google Maps (2 usos), Pravatar (8 avatares), Unsplash y tutoriales externos | X · Confirmado | Recursos locales para la exposición |
| **OPE-07** | Baja | El entorno por defecto es `local`: cookies sin `Secure`, rutas del buzón activas y pagos simulados con un solo olvido de configuración | C · Confirmado | Aceptable mientras sea local; documentarlo |

### 4.10 Infraestructura que sobra para uso local (INF)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **INF-01** | Media | El workflow «Imágenes» falla **8 de 8** veces (6 CVE HIGH en paquetes Debian de la imagen base: pam, zstd y zlib) y en cada push a `main` intenta construir, escanear y publicar en GHCR | C, X · Reproducido (`gh run list`) | Hacerlo manual o eliminarlo |
| **INF-02** | Baja | Infraestructura de despliegue sin uso local: Compose con 7 servicios, Caddy, contenedor ClamAV, S3/`boto3`, OpenTelemetry, Prometheus, `observability/`, `deploy/smoke`, `scripts/smoke-stack.sh`, `scripts/security-check.sh`, `trivyignore` y SBOM | C, X · Confirmado | Decisión de alcance (ver §6.2) |
| **INF-03** | Baja | El E2E corre unos 14 minutos en cada push a `main` | C · Reproducido | Decidir su disparador |
| **INF-04** | Baja | Plan viejo versionado: `docs/superpowers/plans/2026-12-06-safe27-caja.md` | C · Confirmado | Eliminarlo |
| **INF-05** | Baja | Hubo un `node_modules` versionado en el historial (el `.git` pesa 48 MB) | C · Reproducido | Opcional: limpiar el historial (implica reescritura) |
| **INF-06** | Baja | El escaneo de secretos compara el contenido final del rango, no cada commit intermedio. `scripts/staged_secret_scan.py:65` | X · Reportado | Documentar el alcance |

### 4.11 Pruebas y calidad (QA)

| ID | Sev. | Hallazgo y evidencia | Fuente · Estado | Dirección |
|---|---|---|---|---|
| **QA-01** | Media | No se mide la cobertura en ningún lado (ni backend, ni frontend, ni CI) | C · Confirmado | Medirla para orientar, no como meta |
| **QA-02** | Media | Faltan pruebas de concurrencia en las fronteras críticas: dos pestañas cambiando de empresa, rotación CSRF simultánea, login durante un cambio de credenciales, reclamación vencida de la outbox, edición mientras se publica | Q · Confirmado (no se encontraron) | Una prueba por frontera, empezando por las de §1 |
| **QA-03** | Baja | Algunas pruebas fijan defectos (exigen el texto corrupto de `FUN-02`) | C · Confirmado | Corregirlas junto con el defecto |
| **QA-04** | Baja | Algunos E2E simulan la API (`company-registration-flow`, `local-account-email`, la campana del admin): falta una cadena completa evento → archivo → enlace → token → base, y evento → campana → contador con la misma sesión | Q · Confirmado | Completar las cadenas críticas con la API real |
| **QA-05** | Baja | Lint con 79 avisos: 33 `static-components` (ver `FUN-07`), 33 `set-state-in-effect`, 9 `only-export-components` y 4 `exhaustive-deps` | C · Reproducido | Reducirlos con la capa de datos (`ARQ-07`) |
| **QA-06** | Baja | El seeder demo no tuvo prueba hasta la última ronda: así escaparon el 500 de la bandeja del colaborador y su fallo en una base nueva | C, X · Confirmado | Mantener la prueba del seeder real |

---

## 5. Contraste entre los análisis

### 5.1 Coincidencias (C y X, a veces también Q)

- La arquitectura es adecuada y no hay que reemplazar el stack.
- Carrera de CSRF (`IDN-04`): X la dedujo leyendo; C la reprodujo.
- Fecha fija del Tour en las alertas (`FUN-01`).
- Worker que no arranca y postulación imposible sin ClamAV (`FUN-03`, `FUN-04`).
- Pillow en el event loop (`REN-01`).
- Correos enviados antes del commit (`CON-02`).
- Ciclos entre módulos y despachador de eventos sin uso (`ARQ-03`, `ARQ-04`).
- `public.ts` sobredimensionado y semillas del Tour mezcladas en el flujo real (`ARQ-01`, `ARQ-06`).
- Buzón de desarrollo (`PRV-03`), `pip` frente a `uv` (`OPE-04`) y workflow de imágenes (`INF-01`).

### 5.2 Solo en el análisis de Claude

- Textos corruptos y pruebas que los fijan (`FUN-02`, `QA-03`).
- Fecha en UTC por `toISOString` (`FUN-05`).
- Indicadores descartados por la lista fija del frontend (`FUN-06`).
- 33 componentes definidos en el render (`FUN-07`).
- Archivos sin importar (`ARQ-02`) y modelos ORM vacíos (`DAT-06`).
- Motores duplicados (`ARQ-05`) y 166 tipos escritos a mano (`ARQ-06`).
- Doble validación de sesión (`IDN-07`) y límites en memoria (`IDN-08`).
- Clave MFA de ejemplo válida y clave enviada a PostgreSQL (`PRV-04`, `PRV-05`).
- Ausencia de retención (`DAT-05`) y de cobertura (`QA-01`).
- Fallos 8/8 del workflow con sus CVE (`INF-01`) y `node_modules` en el historial (`INF-05`).

### 5.3 Solo en el análisis de Codex y su cuestionario

- Reinicio de esquema sin guarda y runner E2E que admite `safe_dev` (`DAT-01`, `DAT-02`), **los dos hallazgos más graves**.
- Empresa activa compartida entre pestañas (`EMP-01`…`EMP-06`).
- Enlaces de recuperación que sobreviven y carrera login/revocación (`IDN-01`…`IDN-03`, `IDN-05`, `IDN-06`).
- Foto con GPS (`PRV-01`) y postulación duplicada que revela su estado (`PRV-02`).
- Downgrades destructivos (`DAT-03`) y limitaciones del respaldo (`DAT-04`).
- Reclamación de la outbox (`CON-01`), publicación con lectura previa (`CON-03`), resúmenes en UTC (`CON-04`) e historial de Caja (`CON-05`).
- Readiness y `check.py` con falsos verdes (`OPE-01`…`OPE-03`) y herencia de SMTP en pruebas (`OPE-05`).
- Dependencias de internet en la demo (`OPE-06`) y CSV con fórmulas (`PRV-06`).
- Consultas que crecen con el historial (`REN-02`…`REN-05`).

### 5.4 Discrepancias y cómo resolverlas

| Tema | C | X / Q | Resolución sugerida |
|---|---|---|---|
| Postulación repetida | La trató como idempotencia correcta | Exposición de privacidad: devuelve ID, fecha y estado | **Adoptar X** (`PRV-02`): recibo genérico con la misma idempotencia |
| Infraestructura | «Sobra casi todo» para uso local | Conservar CI de calidad, E2E y seguridad; dejar imágenes en manual; Compose y telemetría como opcionales | Decisión del dueño (§6.2). Opción intermedia: mantener `ci.yml` y `security.yml`, el E2E manual o semanal, e imágenes manuales o eliminadas |
| Número de rutas | 198 | 177 rutas / 194 operaciones | Ambas son correctas: el OpenAPI se genera en `test` y excluye las 4 rutas del buzón local (194 + 4 = 198) |
| Método | Ejecutó comprobaciones | Lectura estática más amplia | Complementarios: X cubrió más fronteras de identidad y empresa; C midió y reprodujo |

---

## 6. Insumos para armar el plan

### 6.1 Lo que el cuestionario de 200 preguntas deja en evidencia

El reporte Q concluye que SAFE es defendible, pero **no puede presentarse como completamente aislado, recuperable y consistente bajo concurrencia**. Las respuestas más débiles se concentran en las tres fronteras de §1.

**Para la exposición conviene poder sostener, con código y pruebas:**

- **Límites que hoy hay que reconocer:**
  - Seguridad: `IDN-01`.
  - Integridad: `EMP-01`.
  - Operación: `OPE-01`, `OPE-02`.
- **Qué no presentar como terminado:**
  - La recuperación integral de una instalación (`DAT-04`).
  - La autorización ante cambios concurrentes de credenciales (`IDN-03`).
  - Pagos y correo externos: hoy son simulación (`SAFE_MOCK`) y buzón local.
- **Las tres pruebas de mayor valor** según Q:
  1. Rechazo del reinicio sobre una base no desechable (`DAT-01`).
  2. Dos pestañas con empresas distintas y una escritura pendiente (`EMP-01`).
  3. Revocación durante un login concurrente (`IDN-03`).
- **Afirmación del README con menos evidencia:** «el modo completo usa `safe_test`». Depende de variables (`DAT-01`, `DAT-02`).
- **Condiciones antes de usar datos reales:**
  - Aislamiento de pruebas.
  - Respaldo restaurable con archivos.
  - Hallazgos de identidad cerrados.
  - Regla consistente de empresa activa.
  - Buzón de demo deshabilitado.

Las 200 preguntas completas están en la conversación que originó este documento. Son material de ensayo para la exposición; aquí se resumen sus conclusiones técnicas.

### 6.2 Decisiones que el dueño debe tomar antes del plan

1. **Modo Tour y semillas** (`ARQ-01`, `EMP-06`): ¿se conserva el Tour como demostración? Si sí, ¿se aísla como módulo propio?
2. **Infraestructura** (`INF-01`, `INF-02`, `INF-03`): ¿qué workflows y artefactos de despliegue se conservan?
3. **ClamAV en local** (`FUN-03`): ¿se instala y documenta, o se crea un modo de escáner local explícito? Esto último es un compromiso de seguridad que debe quedar señalado.
4. **Buzón de desarrollo** (`PRV-03`): ¿se mantiene? ¿Con bandera explícita y purga?
5. **Empresa activa** (`EMP-01`): ¿ID explícito en todas las rutas privadas, o una empresa activa por pestaña?
6. **Capa de datos del frontend** (`ARQ-07`): ¿se adopta una librería (p. ej. TanStack Query) o una capa propia mínima?
7. **Historial de Git** (`PRV-01`, `INF-05`): ¿se reescribe para quitar la foto con GPS y `node_modules`? Implica forzar el push y coordinar con el equipo.

### 6.3 Dependencias y orden sugerido (criterio, no plan)

1. **Primero, seguridad de los entornos** (`DAT-01`, `DAT-02`, `OPE-03`). Es requisito para correr cualquier prueba del resto sin riesgo.
2. **Correcciones acotadas de alto valor**, aptas para un solo commit cada una:
   - Privacidad y textos: `PRV-01`, `PRV-02`, `PRV-06`, `FUN-02` con `QA-03`.
   - Fechas: `FUN-01`, `FUN-05`.
   - Identidad: `IDN-01`, `IDN-02`, `IDN-04` (token estable).
   - Consistencia: `CON-03`, `CON-04`.
   - Operación: `OPE-02`.
   - Detalle de cierres: `FUN-06`.
3. **Cambios estructurales**, que requieren E2E y van en su propia fase:
   - `EMP-01` (antes que `EMP-02`, `EMP-03` y los arreglos de Caja).
   - `IDN-03` y `IDN-05`.
   - `CON-01`, `CON-02`.
   - `ARQ-01`, `ARQ-06`, `ARQ-07` (este último también resuelve `QA-05` y facilita `FUN-07`).
4. **Limpieza:** `ARQ-02`, `ARQ-03`, `DAT-06`, `INF-04` e infraestructura según §6.2.
5. **Experiencia local:**
   - `FUN-03`, `FUN-04`, `OPE-01`: arranque que diga qué está listo (API, esquema, worker y escáner) y qué base se usa, sin mostrar credenciales.
   - `OPE-06`: recursos sin internet.
   - `DAT-05`: retención.
6. **Pruebas de frontera** (`QA-02`) acompañando cada cambio estructural, no al final.

### 6.4 Evidencia para declarar cerrado cada grupo

| Grupo | Evidencia mínima |
|---|---|
| Entornos (`DAT-01`, `DAT-02`) | Una corrida con variables cruzadas se rechaza **antes** de conectar o ejecutar DDL |
| Empresa activa (`EMP-*`) | E2E con dos pestañas y dos empresas: cada escritura queda en la empresa que mostraba su pestaña (verificado en la base) |
| Identidad (`IDN-01`…`IDN-03`) | Pruebas que invalidan enlaces pendientes tras cambiar la contraseña y el correo, y una prueba concurrente donde la sesión emitida durante el cambio queda revocada |
| CSRF (`IDN-04`) | Dos mutaciones paralelas desde el mismo navegador sin 403 |
| Outbox y correo (`CON-01`, `CON-02`) | Reclamación vencida: el worker anterior no puede completar; ningún correo sale si falla el commit |
| Operación (`OPE-*`, `FUN-03`, `FUN-04`) | `dev.py` informa qué falta; readiness falla con el esquema atrasado; `check.py` falla con pruebas omitidas |
| Privacidad (`PRV-01`, `PRV-02`) | Ninguna imagen de `public/` tiene EXIF; la respuesta de una postulación repetida es idéntica a la de una nueva |
| Frontend (`ARQ-01`, `ARQ-07`) | Build de producción sin semillas fuera del Tour; lint sin `static-components` |

---

## 7. Mapa de archivos clave

| Tema | Archivos |
|---|---|
| Composición de la API | `backend/app/main.py`, `backend/app/api/middleware.py`, `backend/app/api/rate_limit.py` |
| Configuración y seguridad | `backend/app/core/config.py`, `core/csrf.py`, `core/authorization.py`, `core/errors.py`, `core/audit.py` |
| Transacciones | `backend/app/db/unit_of_work.py`, `backend/app/db/session.py` |
| Identidad | `backend/app/modules/identity/` (`sessions.py`, `recovery.py`, `account.py`, `admin_authorization.py`), `backend/app/api/v1/auth.py`, `api/v1/security.py`, `api/v1/dev_email.py` |
| Avisos y outbox | `backend/app/modules/notifications/` (`events.py`, `outbox.py`, `worker.py`, `digests.py`), `modules/collaborators/notifications.py` |
| Marketplace | `backend/app/modules/marketplace/` (`reservations.py`, `payments.py`, `lifecycle.py`, `reminders.py`, `rescheduling.py`) |
| Caja | `backend/app/modules/cash_flow/service.py`, `backend/app/api/v1/cash_flow.py`, `frontend/src/portal/caja/` |
| Catálogos admin | `backend/app/modules/admin/` (`master_catalog.py`, `financial_catalog.py`, `simulation_catalog.py`, `normative.py`, `communications.py`) |
| Postulaciones | `backend/app/modules/professional_applications/` (`service.py`, `files.py`, `lifecycle.py`) |
| Esquema | `backend/alembic/baseline/safe_baseline_schema.sql`, `backend/alembic/versions/`, `backend/alembic/env.py` |
| Pruebas y herramientas | `backend/tests/conftest.py`, `backend/tests/e2e/run_collaborator_browser.py`, `backend/check.py`, `backend/scripts/seed_demo.py`, `backend/scripts/postgres_backup_drill.py`, `dev.py` |
| Frontend: estado | `frontend/src/auth/AuthContext.tsx`, `frontend/src/portal/PortalDataContext.tsx`, `frontend/src/portal/admin/data/AdminDataContext.tsx` |
| Frontend: API | `frontend/src/api/client.ts`, `frontend/src/api/public.ts`, `frontend/src/api/generated/` |
| Frontend: Tour y semillas | `frontend/src/portal/data/`, `frontend/src/portal/admin/data/semilla.json`, `frontend/src/portal/marketplace/catalogo.ts`, `frontend/src/portal/colaborador/semilla.ts`, `frontend/src/portal/onboarding/` |
| Build | `frontend/vite.config.ts`, `frontend/vite.chunks.mjs`, `frontend/scripts/build-vite-api.mjs` |
| Infraestructura | `deploy/`, `observability/`, `scripts/`, `.github/workflows/`, `backend/Dockerfile`, `frontend/Dockerfile` |
