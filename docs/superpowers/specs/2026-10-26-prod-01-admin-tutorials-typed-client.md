# PROD-01: biblioteca Admin de tutoriales con contrato OpenAPI tipado

## Problema

La biblioteca de tutoriales ya usa endpoints reales, pero sus fachadas en `public.ts` declaran manualmente los tipos y llamadas HTTP. Además, el `GET /api/v1/admin/tutorials` no tiene `response_model`, por lo que OpenAPI expone una respuesta genérica y no puede ser la fuente de verdad para ese catálogo.

## Objetivo

Publicar el esquema real de la respuesta agregada existente y migrar las lecturas y mutaciones CRUD de tutoriales al cliente OpenAPI generado, preservando la interfaz pública usada por la pantalla.

## Contrato actual y cambios

- `GET /api/v1/admin/tutorials` devuelve `modules`, `tutorials` y `audits` desde `list_admin_tutorial_catalog`; se añadirá un `response_model` que explicite esos tres arreglos.
- `modules` contiene `codigo`, `nombre`, `descripcion` nullable y `activo`.
- `tutorials` usa `AdminTutorialResponse`.
- `audits` contiene `id`, `usuario_id`, `registro_id`, acción INSERT/UPDATE/DELETE, snapshots JSON nullable y `created_at`.
- POST, GET por ID, PUT y DELETE ya declaran respuestas explícitas. Se conservarán sus rutas, cuerpos, códigos HTTP y protecciones.
- El GET de catálogo sigue bajo `AdminAccessRequired`. Las mutaciones mantienen `AdminStepUpRequired` y CSRF.

## Alcance

1. Añadir esquemas Pydantic para el módulo y la auditoría del catálogo, y un modelo agregado.
2. Declarar el `response_model` del GET existente y regenerar OpenAPI.
3. Derivar en TypeScript los tipos públicos del catálogo, tutorial, entrada y respuesta desde `components` generados.
4. Migrar GET catálogo y CRUD a `apiClient.GET/POST/PUT/DELETE`, manteniendo cookies, CSRF, normalización de errores, rutas codificadas y firmas públicas.
5. Registrar evidencia de verificación en el roadmap sin cerrar PROD-01 ni declarar QA manual aprobada.

## Fuera de alcance

- No añadir endpoints ni cambiar datos, tablas, reglas de negocio, permisos, códigos de respuesta o flujo de step-up.
- No modificar el comportamiento ni diseño de la pantalla de tutoriales.
- No migrar otras pantallas o módulos del administrador.
- No inventar fallback local/seed si falla la API.

## Aceptación

- La especificación OpenAPI representa exactamente los módulos, tutoriales y auditorías devueltos por el servicio.
- `api:check` valida los cambios generados y el cliente usa las operaciones tipadas para las cuatro acciones CRUD.
- Las fachadas preservan sus nombres y resultados y continúan incluyendo cookies, CSRF para mutaciones y errores normalizados.
- Se mantiene la autorización de lectura y la protección reforzada de escritura.
- Pasan las comprobaciones automatizadas focales disponibles; la QA manual queda pendiente.
