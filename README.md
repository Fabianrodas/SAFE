# SAFE

SAFE es una plataforma para la gestión financiera, tributaria y administrativa de empresas ecuatorianas.

## Estructura

```text
frontend/  Aplicación web React/TypeScript/Vite
backend/   Carpeta reservada para la implementación del backend
SAFE-backend-production-roadmap/  Plan y estado persistente de ejecución
docs/      Documentación del proyecto
```

## Frontend

El frontend está disponible en `frontend/` y usa React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Radix UI y Lucide React. Requiere Node.js 18 o superior.

```bash
cd frontend
npm install
npm run dev
npm run build
npm run preview
```

Actualmente, las pantallas del frontend usan datos mock y sesión simulada para representar las necesidades de experiencia de usuario. No disponen de integraciones reales: no hay API, base de datos, correo, pagos ni almacenamiento de archivos operativo.

## Backend

El backend no está implementado. El directorio `backend/` queda vacío y reservado para el código que se incorporará progresivamente. Su arquitectura, fases y estado se documentan en `SAFE-backend-production-roadmap/`. El stack previsto es Python, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic y PostgreSQL.

La arquitectura prevista es un **monolito modular**: una unidad de código y despliegue con fronteras explícitas entre módulos, sin adoptar microservicios prematuramente. Sus capas serán `Presentation/API → Application → Domain → Infrastructure`; las reglas, la persistencia, la seguridad y la autorización se implementarán en el backend cuando exista.

## Estado actual

La aplicación frontend puede ejecutarse, construirse y previsualizarse localmente. No existe todavía una API, base de datos, correo, pagos, almacenamiento de archivos ni otra integración externa operativa; esas capacidades corresponden al backend planificado.

La migración sustituirá los mocks progresivamente, flujo por flujo, mediante una capa de datos del frontend y un cliente API generado cuando cada contrato tenga paridad. El objetivo es conservar y conectar las vistas existentes —incluidos sus estados de UX—, no rehacerlas.
