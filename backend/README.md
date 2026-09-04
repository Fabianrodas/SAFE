# SAFE — backend

FastAPI + Pydantic 2 + SQLAlchemy 2 + Alembic + PostgreSQL, en monolito modular.
La arquitectura objetivo está en `SAFE-backend-production-roadmap/03_ARCHITECTURE_TARGET.md`.

## Requisitos

- Python 3.13
- PostgreSQL 17+ (probado en 18.4)

## Puesta en marcha

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"   # Linux/macOS: .venv/bin/python
cp .env.example .env                              # y completar credenciales
```

`SAFE_DATABASE_URL` se escribe **sin driver** (`postgresql://usuario:clave@host:puerto/base`).
La aplicación deriva `postgresql+asyncpg://` y Alembic deriva `postgresql+psycopg://`.
Motivo en la decisión D18 de `14_DECISIONS_GATES.md`.

## Bases de datos

| Base | Para qué | Quién la modifica |
|---|---|---|
| `safe_dev` | desarrollo local | Alembic |
| `safe_test` | suite de tests; se borra y recrea entera | la suite |
| `safe_db` | esquema heredado, solo lectura | nadie |

`SAFE_TEST_DATABASE_URL` nunca debe apuntar a datos que importen: la suite ejecuta
`DROP SCHEMA public CASCADE` sobre esa base.

## Comandos

```bash
alembic upgrade head          # aplicar migraciones
alembic current               # revisión aplicada
alembic heads                 # cabezas del árbol de migraciones
python -m uvicorn app.main:app --reload
```

Servidor local: <http://127.0.0.1:8000/docs> (deshabilitado si `SAFE_ENVIRONMENT=production`).

## Puertas de calidad

Todas juntas:

```bash
python check.py               # ruff, format, mypy, compileall, pytest, alembic
python check.py --fast        # omite las que necesitan PostgreSQL
```

Por separado:

```bash
python -m pytest
python -m pytest tests/unit -q                    # una capa
python -m ruff check .
python -m ruff format --check .
python -m mypy app alembic check.py
python -m compileall -q app tests alembic
```

## Capas de tests

| Carpeta | Qué prueba | Necesita PostgreSQL |
|---|---|---|
| `tests/unit` | reglas puras, configuración, redacción de logs | no |
| `tests/contract` | forma de request/response y códigos de error | no |
| `tests/integration` | DB, transacciones, migraciones, endpoints reales | sí |
| `tests/security` | negativos de autorización y abuso | según el caso |

Las pruebas que necesitan PostgreSQL se saltan con un motivo visible si
`SAFE_TEST_DATABASE_URL` no está configurada. Nunca pasan en falso.
