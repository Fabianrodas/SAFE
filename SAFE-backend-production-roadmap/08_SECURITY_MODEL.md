# Security model de producción

SAFE maneja información personal, financiera, tributaria y profesional. La seguridad se diseña como defensa en profundidad.

## Trust boundaries

- navegador/front: no confiable;
- API: frontera de validación/autorización;
- DB: integridad y última defensa estructural;
- pago/email/storage: externos y falibles;
- admin: alto privilegio, requiere controles adicionales.

## Amenazas prioritarias

- Broken Object Level Authorization / IDOR entre empresas.
- Broken Function Level Authorization entre EMPRESA/COLABORADOR/ADMIN.
- secuestro/fijación/reutilización de sesiones.
- CSRF con cookies.
- credential stuffing y password reset abuse.
- mass assignment.
- resource consumption: búsquedas, exportaciones, fórmulas, uploads, simulaciones.
- fraude/replay de webhooks de pago.
- double booking y race conditions de citas.
- duplicación/reintento de pagos.
- fórmula maliciosa / code execution.
- SSRF a través de URLs externas/importaciones futuras.
- upload malicioso o polyglot.
- exposición en logs/backups.
- cambios administrativos sin auditoría.

## Gates

- autorización por objeto en cada lookup con ID;
- scopes/permisos por función;
- schemas separados create/update/read; no `model_dump()` ciego a ORM;
- allowlist de campos mutables;
- límites de tamaño/longitud/paginación;
- cookies/sesiones opacas;
- rate limits específicos por business flow;
- request IDs + audit trail;
- dependency/secret scanning;
- backups cifrados y restore probado.

## RLS

PostgreSQL Row Level Security es una posible capa adicional, no sustituto de autorización de aplicación. Se evalúa cuando el modelo de ownership esté estable. No activarlo a medias: una mala política puede dar falsa seguridad, especialmente si la app conecta como owner de tablas.
