# Registro de decisiones y gates

Este archivo se actualiza durante ejecución. No borrar decisiones antiguas; marcar superseded si cambian.

| ID | Tema | Estado inicial | Decisión |
|---|---|---|---|
| D01 | Representante legal en Empresa | OPEN | Preguntar antes de schema final |
| D02 | `formulario` de obligación | OPEN | Persistente vs copy derivado |
| D03 | Preferencias por categoría de colaborador | RECOMMENDED | Añadir persistencia normalizada |
| D04 | Comunicaciones/email templates de Admin | OPEN | Confirmar alcance productivo |
| D05 | Alertas de seguridad Admin | OPEN | Derivar de logs/incidencias vs entidad propia |
| D06 | Proveedor de pago real | OPEN | Mock primero; proveedor real requiere decisión/costos |
| D07 | Proveedor email | OPEN | Adapter local de desarrollo en JSON ignorados por Git para probar verificaci?n; proveedor productivo, credenciales, DNS y reintentos se eligen antes de producci?n. No exponer tokens en API/logs. |
| D08 | Object storage | OPEN | Local dev vs S3-compatible/managed production |
| D09 | Queue/Redis | OPEN | Introducir solo con hosting/operación aprobados |
| D10 | RLS PostgreSQL | EVALUATE_LATER | App auth primero; defensa adicional si diseño estable |
| D11 | Política retención/borrado legal | OPEN | Requiere decisión de negocio/legal |
| D12 | RPO/RTO producción | OPEN | Definir antes de release |
| D13 | Admin MFA obligatorio | RECOMMENDED | Confirmar política |
| D14 | Moneda marketplace | BASELINE_USD | Cambiar solo por requisito futuro |
| D15 | Estados `PROXIMAMENTE` de escenarios | OPEN | Derivar o persistir estado publicación |
| D16 | Runtime Python del backend (gate de BOOT-02) | CLOSED | Python 3.13 (`requires-python = ">=3.13"`). No había restricción previa en el repo: `backend/` estaba vacío, así que se adoptó el intérprete instalado (3.13.5) sin conflicto |
| D17 | Estrategia de baseline de migraciones (gate de BOOT-03) | CLOSED | El esquema heredado existe en la base local `safe_db` (58 tablas, 5 vistas, 23 enums, 3 extensiones). Se capturó con `pg_dump --schema-only --no-owner --no-privileges --no-comments` en `backend/alembic/baseline/safe_baseline_schema.sql` y la revisión `0001_safe_baseline` lo aplica tal cual. A partir de ahí Alembic es la única fuente de evolución; el dump ya no se edita para migrar. Alternativas descartadas: (a) reescribir 58 tablas como operaciones `op.create_table`, que habría reinterpretado constraints y triggers a mano con riesgo de divergencia silenciosa; (b) arrancar Alembic con `stamp head` sobre una base ya cargada, que impediría reconstruir el esquema desde cero en CI y en bases desechables |
| D18 | Driver de PostgreSQL (derivada de BOOT-03) | CLOSED | `asyncpg` para la aplicación y `psycopg` (v3, sincrónico) para Alembic. `SAFE_DATABASE_URL` se guarda sin driver y el código deriva ambas formas. Motivo medido: psycopg en modo asíncrono no funciona sobre el `ProactorEventLoop`, el bucle por omisión de asyncio en Windows, y `uvicorn` crea el bucle antes de importar la app, así que fijar la política de bucle llega tarde. Se verificó el fallo (`{"loop":"ProactorEventLoop"}`) antes de decidir. `asyncpg` funciona en Windows y en Linux, incluido `uvicorn --reload` |
| D19 | Método de PostgreSQL para tests (gate de BOOT-05) | CLOSED | Base dedicada `safe_test` en el PostgreSQL 18 local, no contenedor: el demonio de Docker no está corriendo en la máquina del usuario y el servicio nativo sí. La suite la trata como desechable (`DROP SCHEMA public CASCADE` + `alembic upgrade head` por sesión), y se salta con motivo visible si `SAFE_TEST_DATABASE_URL` no está configurada. Para CI la misma variable puede apuntar a un contenedor sin cambiar código |
| D20 | Reglas nuevas de eslint-plugin-react-hooks v7 | DEFERRED | `react-hooks/static-components` (33), `set-state-in-effect` (27) y `exhaustive-deps` (12) marcan 72 puntos del frontend heredado. Quedan en `warn`, no en `error`: corregirlas es un refactor de UI con riesgo de comportamiento y BOOT-05 tenía prohibido cambiar UX. Requiere una fase propia antes de considerar el frontend listo para producción |
| D21 | Orígenes dev/prod para CORS (gate de BOOT-06) | CLOSED | Dev: `http://localhost:5173` y `http://127.0.0.1:5173`, los de `vite dev` (el repo no configura `server.port`). Prod: no se inventa dominio; `SAFE_CORS_ORIGINS` es obligatoria en staging/production, debe ser https y no admite `*`, y la app no arranca si falta. El dominio real se fija en PROD-15 |
| D22 | Hostname de desarrollo frontend/backend | CLOSED | Ambos en `localhost`. El puerto no cuenta para `SameSite`, pero el host sí: `localhost` y `127.0.0.1` son sitios distintos, así que mezclarlos impide que viajen las cookies de sesión y CSRF. Verificado en Chrome durante BOOT-06. Afecta directamente a UE-S1-04 |
| D23 | Duracion de sesion y Recuerdame (UE-S1-04) | CLOSED | Sesion normal: 12 horas y cookie de navegador sin Max-Age. Recuerdame: 14 dias en DB y Max-Age de cookie alineado. Configurables con limites tipados. |
| D24 | Correo verificado antes del login (UE-S1-04) | CLOSED | Solo iniciar sesion con correo verificado. `EMAIL_NOT_VERIFIED` se devuelve despues de validar correctamente la contrasena; el resto de credenciales invalidas conserva respuesta generica anti-enumeracion. |
| D25 | Mecanismo MFA (UE-S1-05) | CLOSED | Se implementa TOTP RFC 6238 de 6 digitos, periodo de 30 segundos, ventana de desfase +/-1 y proteccion de replay por usuario. El secreto se cifra con pgcrypto y una clave de entorno de al menos 32 caracteres, requerida en staging/produccion. |
| D26 | Fuente de catálogos y alcance de validación RUC (UE-S2-01) | CLOSED | El onboarding publica el subconjunto CIIU que ya presentaba el frontend, sembrado con IDs estables; no lo declara catálogo completo. La estructura CIIU se alinea con el clasificador del SRI. Preflight rechaza solo formato que incumple 13 dígitos ASCII o sufijo de establecimiento principal `001`; no hace checksum general ni afirma registro/vigencia en el SRI, porque el propio SRI indica que no hay algoritmo general para ciertas clases de RUC ni debe desconocerse un RUC por validación tecnológica. Fuentes: https://www.sri.gob.ec/ruc-sociedades y https://www.sri.gob.ec/web/intersri/buscador (ficha CRS, longitud/sufijo). |
