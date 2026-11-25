# Backend

SAFE usa FastAPI, Pydantic, SQLAlchemy, Alembic y PostgreSQL en un backend modular.

## Requisitos y configuración

- Python 3.13
- PostgreSQL 17 o superior
- Instala el backend desde `backend/` y configura `backend/.env` a partir de `.env.example`.
- `SAFE_DATABASE_URL` usa `postgresql://usuario:clave@host:puerto/base`; la app selecciona `asyncpg` y Alembic `psycopg`.
- `safe_dev` es para desarrollo. `safe_test` es desechable: la suite elimina y recrea su esquema.

```powershell
Set-Location backend
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
.venv\Scripts\python -m alembic upgrade head
```

## Ejecutar la API

Desde `backend/`, con PostgreSQL disponible:

```powershell
.venv\Scripts\python -m uvicorn app.main:app --host localhost --port 8000 --reload
```

La documentación OpenAPI local está en <http://localhost:8000/docs>; se deshabilita en producción. Usa el mismo hostname para frontend y API (`localhost`) para conservar las cookies de sesión y CSRF.

## Correo y pagos locales

En `local`/`test`, el correo se guarda en `backend/.email-sink/`. Contiene enlaces activos y está excluido de Git; no lo compartas ni lo agregues al repositorio. SMTP requiere variables del entorno y un proveedor configurado. El worker procesa los trabajos durables de notificaciones; consulta [Correo y notificaciones](operations/notifications.md).

Los pagos locales usan `SAFE_MOCK`; no procesan cargos reales.

## Pruebas y calidad

Desde `backend/`:

```powershell
.venv\Scripts\python check.py --fast
.venv\Scripts\python check.py
```

El modo completo requiere PostgreSQL. `SAFE_TEST_DATABASE_URL` debe apuntar exclusivamente a una base desechable. También se pueden ejecutar pruebas específicas con `python -m pytest tests/unit -q` o `python -m pytest tests/integration -q`.

## Organización

- `app/api/v1/`: rutas HTTP y esquemas de API.
- `app/modules/`: casos de uso y reglas por dominio.
- `app/core/`: configuración, seguridad y observabilidad transversal.
- `app/db/` y `alembic/`: persistencia y migraciones.
- `tests/`: pruebas unitarias, de contrato, integración, seguridad y navegador.

Cada caso de uso confirma la transacción explícitamente mediante su unidad de trabajo. Auditoría y eventos comparten la transacción del cambio; los trabajos con reintentos usan outbox.
