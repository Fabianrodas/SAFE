# SAFE

La documentación del sistema y sus módulos está en [docs/README.md](docs/README.md).

Guía principal para desarrollo y operación. Mantén este archivo actualizado cuando cambien los flujos, la API o la configuración.

## Cuentas demo locales

Desde la raíz del repo, con las dependencias instaladas en `backend/.venv`, ejecuta el seeder:

```powershell
backend\.venv\Scripts\python.exe backend\scripts\seed_demo.py --target dev
```

En macOS y Linux:

```sh
backend/.venv/bin/python backend/scripts/seed_demo.py --target dev
```

El seeder crea estas cinco cuentas en la base local `safe_dev`. Las cuentas `empresa-vacia@safe.ec` y `colaborador-vacio@safe.ec` solo crean el usuario: no tienen un perfil de empresa ni de colaborador asociado. Si ya existe una parte de las cuentas demo, el seeder agrega solo las que faltan y conserva los datos existentes; si ya existen todas, no modifica la base.

| Persona | Correo | Contraseña |
|---|---|---|
| Empresa con datos de muestra | `empresa@safe.ec` | `EmpresaSAFE2026!` |
| Empresa vacía (sin empresa registrada) | `empresa-vacia@safe.ec` | `EmpresaSAFE2026!` |
| Colaborador | `colaborador@safe.ec` | `ColaboradorSAFE2026!` |
| Colaborador vacío (sin perfil de colaborador) | `colaborador-vacio@safe.ec` | `ColaboradorSAFE2026!` |
| Administrador | `admin@safe.ec` | `AdministradorSAFE2026!` |

Al crear las cuentas, imprime la URI para configurar MFA del administrador en una app autenticadora. Si no tienes la app, `python backend/scripts/codigo_admin.py` imprime el código vigente de `admin@safe.ec` (solo sobre `safe_dev` local). Los datos son ficticios; el método de pago usa `SAFE_MOCK` y no realiza cargos. Las obligaciones y normas de muestra no son fechas ni reglas oficiales: el IVA mensual usa una regla de demostración (día por noveno dígito y feriados nacionales aproximados 2026-2027) que cubre solo las capitales provinciales.

Para reconstruir el conjunto demo desde cero, usa `--reset-runtime`:

```text
backend\.venv\Scripts\python.exe backend\scripts\seed_demo.py --target dev --reset-runtime
```

Esta opción solo admite `safe_dev`: borra sus datos de operación (usuarios, sesiones, registros, solicitudes y contenido) y conserva los catálogos de referencia de las migraciones antes de volver a poblar las cinco cuentas. En macOS/Linux, reemplaza el intérprete por `backend/.venv/bin/python` y separa las rutas con `/`.

Para probar el seeder en la base desechable usa `--target test`, que apunta exclusivamente a `safe_test`. La suite de backend puede reiniciar esa base y sus tablas.

## Proyecto y requisitos

SAFE ofrece portales para empresas, colaboradores y administración. El frontend usa React, TypeScript y Vite; el backend usa FastAPI, SQLAlchemy, Alembic y PostgreSQL. El backend organiza rutas en `backend/app/api/v1/` y reglas de negocio en `backend/app/modules/`.

Requisitos: Python 3.13, PostgreSQL 17 o superior, Node.js 24 y npm.

## Inicio rápido local (Windows, macOS y Linux)

Después de la preparación inicial, inicia el frontend y el backend juntos desde la raíz del proyecto:

```text
python dev.py
```

En Windows también puedes usar `py -3.13 dev.py`; en macOS/Linux, `python3 dev.py`. El script abre una terminal para la API en <http://localhost:8000> y otra para Vite en <http://localhost:5173>, para que puedas ver los registros de cada servicio por separado. Pulsa `Ctrl+C` en la terminal correspondiente para detener ese servicio. En Linux, si no detecta un emulador gráfico compatible, ejecuta ambos servicios en la terminal actual; en ese modo, `Ctrl+C` detiene los dos.

### Preparación inicial (una sola vez)

1. Asegúrate de que PostgreSQL 17 o superior esté iniciado y que existan `safe_dev` y `safe_test`.
2. Copia `backend/.env.example` a `backend/.env` y ajusta `SAFE_DATABASE_URL`, `SAFE_TEST_DATABASE_URL` y `SAFE_MFA_ENCRYPTION_KEY` para tu entorno local. En PowerShell:

   ```powershell
   if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
   ```

   En macOS/Linux:

   ```sh
   if [ ! -f backend/.env ]; then cp backend/.env.example backend/.env; fi
   ```

3. Sigue la sección de preparación manual detallada más abajo para instalar las dependencias y aplicar las migraciones.

El script usa ese entorno virtual y las dependencias ya instaladas. No instala paquetes ni ejecuta migraciones al iniciar.

## Preparación manual detallada (Windows, macOS y Linux)

PostgreSQL debe estar iniciado y las bases `safe_dev` y `safe_test` deben existir. La suite puede borrar y recrear todo el esquema de `safe_test`; nunca la apuntes a datos que quieras conservar. Copia [`backend/.env.example`](backend/.env.example) a `backend/.env` si todavía no existe y configura `SAFE_DATABASE_URL` para `safe_dev`, `SAFE_TEST_DATABASE_URL` para `safe_test` y un `SAFE_MFA_ENCRYPTION_KEY` local.

Las dependencias de Python se instalan con [uv](https://docs.astral.sh/uv/) desde `backend/uv.lock`, las mismas versiones que usa CI; `uv` crea `backend/.venv` con Python 3.13.

### Windows (PowerShell)

Desde la raíz del proyecto:

```powershell
Set-Location backend
uv sync --locked --extra dev --python 3.13
.venv\Scripts\python -m alembic upgrade head
Set-Location ..\frontend
npm ci
Set-Location ..
python dev.py
```

### macOS y Linux (Terminal)

Desde la raíz del proyecto:

```sh
cd backend
uv sync --locked --extra dev --python 3.13
.venv/bin/python -m alembic upgrade head
cd ../frontend
npm ci
cd ..
python3 dev.py
```

En Windows, macOS y Linux, `dev.py` abre terminales separadas para la API en <http://localhost:8000> y Vite en <http://localhost:5173>; usa `Ctrl+C` en cada terminal para detener su servicio. En Linux sin un emulador compatible, ambos aparecen en la terminal actual y `Ctrl+C` detiene los dos. Si prefieres iniciar solo el frontend, ejecuta `npm run dev` desde `frontend/`. Usa `localhost` en frontend y API para que funcionen las cookies de sesión y CSRF. La API local muestra OpenAPI en <http://localhost:8000/docs>.

### ClamAV local

Las postulaciones de profesionales escanean cada archivo con ClamAV antes de guardarlo. Sin el escáner, el envío responde 503 y no se guarda nada. Instálalo una vez:

- Windows: instala ClamAV desde <https://www.clamav.net/downloads>, copia `conf_examples\clamd.conf.sample` y `freshclam.conf.sample` a `clamd.conf` y `freshclam.conf`, borra la línea `Example` de ambos, añade `TCPSocket 3310` y `TCPAddr 127.0.0.1` a `clamd.conf`, ejecuta `freshclam.exe` y luego `clamd.exe`.
- macOS: `brew install clamav`, prepara los mismos dos archivos en `$(brew --prefix)/etc/clamav/`, `freshclam` y `clamd`.
- Linux (Debian/Ubuntu): `sudo apt install clamav-daemon`, `sudo freshclam` y `sudo systemctl start clamav-daemon`; añade `TCPSocket 3310` y `TCPAddr 127.0.0.1` a `/etc/clamav/clamd.conf` si solo escucha por socket Unix.

`backend/.env` apunta a él con `SAFE_CLAMD_HOST=127.0.0.1` y `SAFE_CLAMD_PORT=3310`.

## Desarrollo y pruebas

Desde `backend/`:

```powershell
.venv\Scripts\python check.py --fast
.venv\Scripts\python check.py
```

`--fast` omite comprobaciones que requieren PostgreSQL. El modo completo usa `safe_test`. Para ejecutar una capa: `python -m pytest tests/unit -q`, `python -m pytest tests/contract -q` o `python -m pytest tests/integration -q`.

Desde `frontend/`: `npm run test:run:ci`, `npm run lint` y `npm run api:check`. La suite automatizada está en `frontend/src/`, `frontend/e2e/` y `backend/tests/`.

Los flujos de navegador se ejecutan desde `backend/` con `python -m tests.e2e.run_collaborator_browser --all` contra `safe_test` (apunta `SAFE_DATABASE_URL` a `SAFE_TEST_DATABASE_URL`; nunca a `safe_dev`). Por defecto compila y prueba el build de producción, igual que CI. `--spec e2e/x.spec.ts` (repetible) limita los specs y `--dev` usa el servidor de desarrollo, donde `StrictMode` duplica las lecturas y algunos specs de recuperación de errores fallan sin defecto real.

## Backend, transacciones y correo

Cada caso de uso confirma su unidad de trabajo explícitamente. La auditoría comparte la transacción del cambio; los trabajos que necesitan reintentos usan outbox de PostgreSQL.

En `local`/`test`, los correos se escriben en `backend/.email-sink/`; pueden contener enlaces activos y esa carpeta está excluida de Git. Mientras no haya proveedor externo, el registro permite abrir la verificación, la recuperación muestra **Abrir enlace del buzón local** y Administración puede abrir una activación o consultar el aviso de rechazo desde ese buzón. En el entorno local se puede consultar `/api/v1/dev/correos/verificacion`, `/activacion-colaborador`, `/restablecimiento` y `/aviso-postulacion`; estas rutas solo se montan con `SAFE_ENVIRONMENT=local` y solo responden a conexiones desde el mismo equipo. La recuperación y el reenvío de activación invalidan los enlaces anteriores. En despliegues se requiere SMTP configurado; la interfaz distingue cuando una solicitud quedó en el buzón local o cuando se solicitó el envío al proveedor, sin asegurar que llegó al destinatario.

Los pagos locales usan `SAFE_MOCK` y solo simulan los estados del flujo. Staging y producción fijan `SAFE_PAYMENT_PROVIDER=NONE`, por lo que no hay cobros reales ni una integración externa de pagos configurada. Revisa la [matriz de correo y pagos por entorno](docs/README.md#capacidades-comprobadas-por-entorno) antes de interpretar una confirmación local.

Para procesar trabajos localmente, desde `backend/` ejecuta en una terminal separada:

```powershell
.venv\Scripts\python -m app.worker
```

La outbox es idempotente, recupera filas con lease vencido y reintenta errores. Los eventos que agotan sus intentos quedan como `DEAD`; revisa y corrige la causa antes de reencolarlos.

## Base de datos y migraciones

Alembic es la fuente de verdad del esquema. No cambies manualmente una base compartida o productiva. Prueba cada migración desde una base limpia y una revisión anterior representativa. Implementa `downgrade` solo cuando sea seguro; si puede perder datos, documenta la irreversibilidad y conserva una copia verificada.

Desde `backend/`:

```powershell
.venv\Scripts\python -m alembic current
.venv\Scripts\python -m alembic heads
.venv\Scripts\python -m alembic upgrade head
```

## Despliegue y recuperación

El [Compose de despliegue](deploy/compose.yaml) ejecuta Caddy, API, worker y migración. Solo Caddy publica HTTP/HTTPS. PostgreSQL puede ser externo o local con el perfil `bundled-db`:

```sh
docker compose -f deploy/compose.yaml --env-file deploy/.env --profile bundled-db up -d --build
```

Copia `deploy/.env.example` a `deploy/.env`, completa los secretos y fija `SAFE_RELEASE`. Comprueba `https://<dominio>/api/v1/health/ready`. En producción OpenAPI está deshabilitado y `/metrics` devuelve 404. El límite global de solicitudes vive en memoria; mantén una réplica API hasta usar un contador compartido. El perfil `bundled-db` no configura WAL/PITR. SMTP, almacenamiento privado y ClamAV deben configurarse según las funciones habilitadas.

Para rollback, conserva la imagen anterior y una copia previa a cada migración. No ejecutes el Compose completo con una imagen anterior sin revisar el esquema: su migración puede desconocer la revisión actual. Los downgrades destructivos requieren una copia verificada y una revisión explícita.

## Copias de seguridad e integridad

El repo no configura copias automáticas ni almacenamiento externo con retención. PITR requiere archivado WAL y una plataforma PostgreSQL compatible.

El ejercicio local de backup solo acepta `safe_test` en loopback. Usa un rol local dedicado de lectura; nunca credenciales de `safe_dev`, staging o producción. Desde `backend/`:

```powershell
.venv\Scripts\python -m scripts.postgres_backup_drill --backup-dir "$env:LOCALAPPDATA\SAFE\backups"
```

El auditor de integridad es de solo lectura y no repara filas. Desde `backend/`, apunta `SAFE_DATABASE_URL` a la base que quieres revisar y ejecuta:

```powershell
.venv\Scripts\python -m scripts.integrity_audit
```

Si encuentra un error, investiga la causa y prepara una migración o herramienta específica, revisada y auditable.

## Observabilidad

Métricas y trazas están deshabilitadas por defecto. Para métricas configura `SAFE_METRICS_ENABLED=true` y un `SAFE_METRICS_TOKEN` secreto de al menos 32 caracteres; `/metrics` devuelve 404 si está deshabilitado y exige token al habilitarlo. Las series no deben incluir IDs, direcciones, query strings ni datos personales. El registro es por proceso: no uses varios workers o réplicas sin agregación multiproceso.

Para trazas configura `SAFE_TRACING_ENABLED=true`, `SAFE_OTLP_TRACES_ENDPOINT` y, si hace falta, `SAFE_TRACING_SAMPLE_RATIO`. No hay destino externo predeterminado; staging/producción requiere HTTPS y un collector administrado. Prometheus usa [`observability/alerts.yml`](observability/alerts.yml) y [`observability/prometheus.example.yml`](observability/prometheus.example.yml). Desde la raíz puedes validarlos con `promtool check rules observability/alerts.yml` y `promtool check config observability/prometheus.example.yml`.

Referencias: [cliente Prometheus para Python](https://prometheus.github.io/client_python/instrumenting/histogram/), [OpenTelemetry Python](https://opentelemetry.io/docs/languages/python/instrumentation/) y [exportador OTLP](https://opentelemetry-python.readthedocs.io/en/latest/exporter/otlp/otlp.html).
