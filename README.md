# SAFE

Plataforma web para gestión financiera y administrativa de empresas, con portales para empresas, colaboradores y administración. El frontend React/Vite consume una API FastAPI con PostgreSQL.

## Usuarios de desarrollo por persona

| Persona | Cuenta disponible |
|---|---|
| 1 — Empresa | No hay cuenta demo fija en el repo. Crear una en `/signup` usando la base local `safe_dev`. |
| 2 — Colaborador | `qa.persona2.safe@example.com` es la cuenta QA usada manualmente. Solo aparece en la base `safe_dev` donde se registró; su contraseña no se guarda aquí. Si no existe, iniciar una postulación en `/postulacion`. |
| 3 — Administración | No hay cuenta admin fija en el repo. Usar una cuenta administradora provisionada en `safe_dev`; las pruebas de navegador generan usuarios temporales y los limpian al terminar. |

El repo no incluye una base de datos ni contraseñas de demo. Para el correo local, los enlaces de verificación y activación quedan en `backend/.email-sink/`.

## Requisitos

- Python 3.13
- PostgreSQL 17 o superior
- Node.js y npm

## Levantar en local (Windows / PowerShell)

1. Configura `backend/.env` copiando `backend/.env.example`. Crea las bases `safe_dev` y `safe_test` y configura sus URLs; la suite puede borrar el esquema de `safe_test`.
2. En una terminal, prepara y levanta la API:

   ```powershell
   cd backend
   python -m venv .venv
   .venv\Scripts\python -m pip install -e ".[dev]"
   .venv\Scripts\python -m alembic upgrade head
   .venv\Scripts\python -m uvicorn app.main:app --host localhost --port 8000 --reload
   ```

3. En otra terminal, levanta la web:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

Abre <http://localhost:5173>. La API y el frontend deben usar `localhost`; su documentación está en <http://localhost:8000/docs>. En local los pagos usan `SAFE_MOCK` y no realizan cargos reales.

## Verificaciones

- Backend: `cd backend; .venv\Scripts\python check.py --fast`
- Frontend: `cd frontend; npm run test:run:ci` y `npm run lint`

Más detalle: [guía del backend](backend/README.md) y [reporte de QA](docs/qa-final-safe/QA_FINAL_SAFE_VERIFIED.md).
