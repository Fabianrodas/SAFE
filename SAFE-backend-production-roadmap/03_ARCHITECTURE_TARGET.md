# Arquitectura objetivo de producción

## Decisión principal

**FastAPI + Pydantic 2 + SQLAlchemy 2 + Alembic + PostgreSQL**, en un **monolito modular**.

No microservicios mientras no exista una necesidad medida de aislamiento de carga, escalado o ownership operacional.

```text
frontend/ React
   ↓ HTTPS/JSON
backend/ FastAPI
   ↓
API / Presentation
   ↓
Application use-cases
   ↓
Domain
   ↓
Ports
   ↓
Infrastructure adapters
   ↓
PostgreSQL / email / payment / storage / jobs
```

## Dominios

- identity
- company
- billing
- finance
- tax
- diagnostics
- marketplace
- notifications

Admin no es un noveno dominio: es una superficie de autorización/orquestación sobre dominios existentes.

## Estructura esperada cuando el backend empiece a existir

```text
backend/
├── pyproject.toml
├── alembic.ini
├── app/
│   ├── main.py
│   ├── api/
│   ├── core/
│   ├── modules/
│   │   ├── identity/
│   │   ├── company/
│   │   ├── billing/
│   │   ├── finance/
│   │   ├── tax/
│   │   ├── diagnostics/
│   │   ├── marketplace/
│   │   └── notifications/
│   ├── integrations/
│   ├── jobs/
│   └── db/
└── tests/
    ├── unit/
    ├── integration/
    ├── contract/
    ├── security/
    └── e2e/
```

Cada módulo organiza sus piezas por responsabilidad, pero no debe caer en abstracciones ceremoniales sin valor. La regla es dependencia hacia dominio; SQLAlchemy/FastAPI/proveedores no entran al dominio.

## Transacciones

Un request/use-case obtiene una sesión DB propia. Nunca compartir un `AsyncSession` entre tareas concurrentes. Los workflows que tocan pago/solicitud/cita usan transacción explícita e idempotencia.

## APIs

Base: `/api/v1`. Contratos Pydantic → OpenAPI → cliente TypeScript generado cuando la integración esté estable.

## Datos monetarios

`Decimal` en Python, `NUMERIC` en PostgreSQL; nunca `float` como valor contable autoritativo.

## Eventos

Los eventos internos desacoplan notificaciones/auditoría. Eventos que deban sobrevivir al commit deben pasar por outbox antes de depender de un worker.
