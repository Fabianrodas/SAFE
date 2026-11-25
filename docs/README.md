# SAFE — guía del proyecto

## Usuarios de desarrollo por persona

| Persona | Cuenta disponible |
|---|---|
| 1 — Empresa | No hay usuario demo fijo en el repo. Crear una cuenta desde `/signup` en la base local `safe_dev`. |
| 2 — Colaborador | `qa.persona2.safe@example.com` fue la cuenta QA usada manualmente. Solo existe en la base `safe_dev` donde se registró; no se versiona su contraseña. Si no está en tu base, inicia una postulación en `/postulacion`. |
| 3 — Administración | No hay usuario admin demo fijo en el repo. Usa una cuenta administradora ya provisionada en `safe_dev`. Las pruebas de navegador crean usuarios temporales. |

El repo no incluye bases de datos ni contraseñas compartidas. Los enlaces locales de verificación/activación se escriben en `backend/.email-sink/`.

## Qué es SAFE

Aplicación web para gestión financiera, tributaria y administrativa de empresas ecuatorianas. Usa React, TypeScript y Vite en el frontend; FastAPI y PostgreSQL en el backend. Los pagos locales usan `SAFE_MOCK` y no mueven dinero.

## Requisitos

- Python 3.13
- PostgreSQL 17 o superior
- Node.js 24 y npm

## Levantar localmente (Windows / PowerShell)

1. Si aún no existe, copia `backend/.env.example` a `backend/.env` con `Copy-Item backend/.env.example backend/.env`. Configura las conexiones locales `safe_dev` y `safe_test`; crea ambas bases en PostgreSQL. La suite puede borrar todo el esquema de `safe_test`.
2. Inicia la API desde una terminal:

   ```powershell
   Set-Location backend
   python -m venv .venv
   .venv\Scripts\python -m pip install -e ".[dev]"
   .venv\Scripts\python -m alembic upgrade head
   .venv\Scripts\python -m uvicorn app.main:app --host localhost --port 8000 --reload
   ```

3. Inicia el frontend desde otra terminal en la raíz:

   ```powershell
   Set-Location frontend
   npm ci
   npm run dev
   ```

Abre <http://localhost:5173>. Mantén `localhost` en frontend y API para que las cookies funcionen. La API local muestra OpenAPI en <http://localhost:8000/docs>.

## Comandos de desarrollo

- Backend rápido: `cd backend; .venv\Scripts\python check.py --fast`
- Backend completo: `cd backend; .venv\Scripts\python check.py` (requiere PostgreSQL de pruebas).
- Frontend: `cd frontend; npm run test:run:ci`, `npm run lint` y `npm run api:check`.

## Documentación

- [Backend y pruebas](backend.md)
- [Arquitectura de base de datos y migraciones](database-migrations.md)
- [Observabilidad](observability.md)
- [Despliegue](operations/deployment.md)
- [Recuperación](operations/recovery.md)
- [Copias y restauración](operations/backups.md)
- [Correo y notificaciones](operations/notifications.md)
- [Integridad de datos](operations/integrity.md)
Actualiza aquí o en la guía correspondiente cuando cambien flujos, configuración, endpoints u operación.
