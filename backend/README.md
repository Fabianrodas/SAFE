# Backend de SAFE

## Estado actual

El backend no está implementado. Este directorio contiene únicamente documentación de diseño; no hay código de servidor, API, base de datos, worker, scheduler, correo, pagos, almacenamiento de archivos ni integraciones externas operativas.

## Objetivo

Implementar progresivamente un backend que centralice las reglas de negocio, la persistencia, la seguridad, la autorización y los contratos de la plataforma SAFE. Las pantallas del frontend son la referencia de experiencia de usuario; las reglas del backend serán la fuente autoritativa cuando se implemente.

## Stack previsto

- Python
- FastAPI
- Pydantic 2
- SQLAlchemy 2
- Alembic
- PostgreSQL

## Arquitectura

La forma de despliegue inicial prevista es un **monolito modular**: una sola unidad de código y despliegue, con fronteras de módulo explícitas y sin convertirlas en microservicios prematuramente.

La convención de capas será `Presentation/API → Application → Domain → Infrastructure`:

- **Presentation/API**: rutas FastAPI, autenticación de transporte, DTOs Pydantic, serialización, códigos HTTP y validación estructural.
- **Application**: casos de uso, permisos, límites transaccionales, idempotencia, puertos y coordinación entre módulos.
- **Domain**: entidades, objetos de valor, invariantes, políticas, cálculos y eventos de dominio.
- **Infrastructure**: repositorios SQLAlchemy/PostgreSQL, Outbox y adaptadores de pago, correo, archivos, reloj y observabilidad.

Las dependencias apuntarán hacia el dominio: la infraestructura implementará puertos definidos hacia dentro, y el dominio no importará FastAPI, SQLAlchemy, proveedores ni detalles HTTP. Cada módulo de dominio repetirá estas cuatro capas. `admin/` será una superficie de aplicación autorizada que invoca casos de uso de los módulos propietarios, no un noveno dominio ni un CRUD genérico de tablas.

## Módulos

Los ocho módulos de dominio previstos son:

- **identity**: usuarios, credenciales, sesiones, recuperación, MFA, roles y permisos.
- **company**: empresas, membresías, empresa activa y perfiles corporativos.
- **billing**: planes, entitlements, suscripciones, cobros, facturas y webhooks.
- **finance**: registros/períodos/versiones, conceptos y valores, indicadores, fórmulas financieras, magnitudes derivadas, asociaciones por cluster, benchmarks y cálculos financieros, además de balance, publicación y reemplazo.
- **tax**: obligaciones, reglas de aplicabilidad, vencimientos, cumplimiento y normativa.
- **diagnostics**: diagnóstico/salud, configuración versionada de pesos/umbrales de salud, riesgos, fortalezas, recomendaciones y simulaciones/escenarios/resultados; consume outputs financieros versionados de `finance` sin apropiarse de indicadores, fórmulas financieras ni benchmarks.
- **marketplace**: perfiles profesionales, servicios, disponibilidad, solicitudes, citas y reseñas.
- **notifications**: notificaciones, preferencias, plantillas, comunicaciones, recordatorios y entregas.

La superficie `admin/` consultará y orquestará esos módulos mediante sus interfaces públicas; no poseerá sus entidades ni sus tablas.

## Principios

- Reglas de negocio centralizadas en el backend.
- Contratos de API explícitos y validados.
- Persistencia versionada mediante migraciones.
- Cada módulo accede a sus tablas mediante sus propios repositorios; una escritura entre módulos usa una interfaz pública de Application.
- Los efectos asíncronos se publican mediante eventos de dominio y Outbox.
- Datos y operaciones sensibles protegidos por autenticación y autorización.

## Documentación

- [Arquitectura](ARCHITECTURE.md)
- [Contrato de API](API_CONTRACT.md)
- [Plan de implementación](IMPLEMENTATION_PLAN.md)

## Qué no existe todavía

No existe todavía código Python ejecutable, una API FastAPI, modelos Pydantic, modelos SQLAlchemy, migraciones Alembic, una base de datos PostgreSQL, worker, scheduler, correo, pagos, almacenamiento de archivos ni integraciones con servicios externos.
