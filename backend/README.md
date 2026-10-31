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

`SAFE_DATABASE_URL` se escribe **sin driver** (`postgresql://usuario:clave@host:puerto/base`). <!-- pragma: allowlist secret -->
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

## Verificación local de correo

El registro crea un token de un solo uso (30 minutos por omisión), guarda solo
su hash en `token_usuario` y escribe el mensaje de desarrollo en
`backend/.email-sink/`. Abre `verification_url` desde ese JSON en el navegador.
El directorio está excluido de Git porque contiene enlaces activos. La API no
devuelve ni registra el token. El adapter de archivo se limita a `local` y
`test`; producción/staging requiere resolver el proveedor D07. El adaptador no
ofrece entrega durable ni reintentos: eso queda para PROD-09/PROD-10.

## Desarrollo con el frontend

Usar **el mismo hostname** en los dos lados: frontend en `http://localhost:5173`
y API en `http://localhost:8000`. El puerto no afecta a `SameSite`, pero el host
sí: `localhost` y `127.0.0.1` son sitios distintos para el navegador, así que
mezclarlos hace que las cookies de sesión y CSRF no se envíen ni se puedan leer.
Verificado en Chrome: con `127.0.0.1:8000` la cookie CSRF no llega al JavaScript
de `localhost:5173`; con `localhost:8000` sí.

```bash
# terminal 1
cd backend && python -m uvicorn app.main:app --host localhost --port 8000 --reload
# terminal 2
cd frontend && npm run dev
```

## CSRF

`GET /api/v1/security/csrf-token` deja la cookie `safe_csrf` (legible por
JavaScript) y devuelve el mismo token en el cuerpo. El frontend lo reenvía en
`X-CSRF-Token` en cada mutación. El backend solo exige la comprobación cuando la
petición trae cookie de sesión: sin autenticación implícita no hay nada que un
sitio ajeno pueda aprovechar.

## Transacciones, eventos y auditoría

Un caso de uso = un `UnitOfWork`. La dependencia `get_unit_of_work` da uno por
request:

```python
@router.post("/empresas")
async def crear(payload: CrearEmpresa, uow: Annotated[UnitOfWork, Depends(get_unit_of_work)]):
    empresa = await crear_empresa(uow.session, payload)
    await record_change(
        uow.session,
        table="empresa",
        record_id=empresa.id,
        action="INSERT",
        after=empresa.as_audit_values(),
        actor_id=actor.id,
    )
    uow.record_event(EmpresaRegistrada(str(empresa.id)))
    await uow.commit()  # sin este commit no se guarda nada
```

Reglas que impone y por qué:

- **Sin commit explícito no se guarda nada.** Salir del bloque por excepción o
  por olvido deshace la transacción entera.
- **Los eventos se publican después del commit.** Publicar antes anunciaría un
  hecho que un rollback puede deshacer, y ese correo ya no se puede recuperar.
- **Un handler que falla no propaga.** Los datos ya están comprometidos: se
  registra el fallo y siguen los demás handlers. Los efectos que deban
  sobrevivir a una caída del proceso necesitan outbox (PROD-09).
- **La auditoría usa la sesión del cambio**, así que comparte transacción con
  él. Una auditoría que sobrevive a un rollback es un testigo falso.
- **`record_change` redacta** antes de escribir: `auditoria_cambio` no guarda
  contraseñas ni tokens. La lista de claves está en `app/core/redaction.py`,
  compartida con los logs.
- `auditoria_cambio` y `log_sistema` son append-only por trigger en la base.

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

## Dependencias y seguridad local

`uv.lock` y `frontend/package-lock.json` fijan las versiones resueltas. Para preparar el backend con herramientas de desarrollo y seguridad:

```bash
uv sync --locked --extra dev --extra security
```

Desde la raíz del repositorio, ejecuta `./scripts/security-check.sh` para auditar dependencias, revisar archivos staged en busca de nuevos secretos y generar SBOM CycloneDX en `artifacts/sbom/`. La carpeta de SBOM está ignorada por Git. PROD-05 no instala ni configura CI; ver la decisión D62 del roadmap.

## Observabilidad opcional

Métricas Prometheus con credencial dedicada y trazas OpenTelemetry/OTLP HTTP están
inactivas por defecto. Configuración, protección de scrape, límites por proceso,
reglas portables de alertas y QA manual: [`observability/README.md`](../observability/README.md).
No se configura proveedor comercial, receptor de alertas ni CI.
