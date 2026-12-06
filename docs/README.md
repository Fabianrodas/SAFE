# SAFE — documentación actual del sistema

Esta guía describe cómo está organizado SAFE y cómo se conectan sus perfiles y módulos. La puesta en marcha, las cuentas QA locales y los comandos de desarrollo están en el [README general](../README.md).

## Propósito

SAFE ayuda a empresas ecuatorianas a organizar información financiera y obligaciones, y permite buscar servicios de profesionales. Tiene tres perfiles de acceso: `EMPRESA`, `COLABORADOR` y `ADMIN`.

## Arquitectura

SAFE se despliega como una aplicación modular:

1. **Frontend:** React, TypeScript y Vite. Las rutas públicas están en `frontend/src/routes/public.tsx`; los portales están separados por perfil en `frontend/src/routes/empresa.tsx`, `colaborador.tsx` y `admin.tsx`.
2. **API:** FastAPI, con rutas versionadas bajo `/api/v1`. Los controladores viven en `backend/app/api/v1/` y delegan reglas de negocio a `backend/app/modules/`.
3. **Datos:** PostgreSQL y SQLAlchemy. Alembic mantiene el esquema; la unidad de trabajo agrupa los cambios, su auditoría y los eventos que correspondan.
4. **Operación:** Docker Compose coordina Caddy, API, worker y migraciones. Los detalles y ejemplos de entorno están en `deploy/` y `observability/`.

El frontend consume contratos OpenAPI generados desde la API. Los tipos están en `frontend/src/api/generated/`; `npm run api:check` comprueba que el contrato generado corresponda al backend.

## Perfiles y flujos

### Empresa (`EMPRESA`)

El registro público crea la cuenta y verifica el correo. Después, la persona registra una o más empresas. El portal incluye gestión financiera, indicadores, obligaciones, simulaciones, planes y búsqueda de profesionales. Las rutas del perfil están protegidas por rol.

### Colaborador (`COLABORADOR`)

La persona envía su postulación pública desde `/postulacion`. Administración revisa y aprueba la postulación; el sistema emite un enlace de activación de un solo uso. Después de activar la cuenta, el colaborador configura perfil, especialidades, servicios, disponibilidad y preferencias. Puede atender solicitudes y recibir reseñas.

### Administración (`ADMIN`)

El acceso de administración requiere MFA. El portal permite revisar postulaciones, administrar cuentas y empresas, planes, catálogos, tutoriales, parámetros y operaciones. Auditoría e incidencias de seguridad se consultan desde módulos administrativos dedicados.

## Módulos del backend

`backend/app/modules/` contiene los dominios `identity`, `companies`, `collaborators`, `professional_applications`, `finance`, `obligations`, `simulations`, `marketplace`, `billing`, `notifications`, `admin`, `exports`, `legal` y `tutorials`.

Las rutas se agrupan en `backend/app/api/v1/` por área, como autenticación, empresas, colaboradores, postulaciones, pagos, suscripciones, finanzas, marketplace, administración y seguridad. Las reglas de autorización también se aplican en la API; ocultar una ruta en el frontend no sustituye la autorización del servidor.

## Datos e integraciones

- **Identidad y sesión:** la API administra sesiones y protección CSRF. Las cuentas de administración deben completar MFA antes de usar el portal Admin.
- **Correo:** en `local` y `test`, los mensajes se escriben en `backend/.email-sink/`. En despliegues se usa SMTP configurado por entorno. La outbox de PostgreSQL procesa notificaciones reintentables; los tokens de verificación y activación no se guardan en ella.
- **Archivos:** los entornos locales pueden usar almacenamiento local. El Compose de despliegue configura almacenamiento S3 privado y ClamAV para inspección de archivos.
- **Pagos:** `SAFE_MOCK` simula pagos en local. El Compose de producción fija `SAFE_PAYMENT_PROVIDER=NONE`; no hay cobros reales habilitados por esta configuración.
- **Observabilidad:** métricas Prometheus y trazas OpenTelemetry son opt-in y permanecen deshabilitadas por defecto. Sus configuraciones de ejemplo están en `observability/`.
- **Base de datos:** `safe_dev` se usa para desarrollo y `safe_test` para pruebas destructibles. El perfil Compose `bundled-db` sirve para despliegues pequeños; no configura archivado WAL ni recuperación PITR.

### Capacidades comprobadas por entorno

| Entorno | Correo | Pagos | Qué significa el resultado |
|---|---|---|---|
| Local y pruebas | `sink`: SAFE guarda el mensaje en `.email-sink/`; las pruebas verifican la outbox, los reintentos y la idempotencia del buzón local. | `SAFE_MOCK`: SAFE registra resultados ficticios de aprobación, rechazo y reembolso; no contacta a un procesador ni mueve dinero. | Un mensaje guardado o un pago simulado sirve para probar el flujo de SAFE, no confirma entrega de correo ni un cobro bancario. |
| Staging y producción | SMTP con TLS y remitente configurados mediante variables de entorno. Las credenciales deben venir del gestor de secretos del despliegue. | `NONE`: los endpoints de cobro real permanecen deshabilitados. No existe un adaptador de pago externo configurado en este repositorio. | No se validó entrega contra un SMTP real ni se hizo una transacción externa. Para habilitar esas pruebas hace falta una cuenta controlada de SMTP y una integración/cuenta de pago de pruebas autorizada. |

En despliegues, una notificación se considera **solicitada** cuando entra a la outbox; solo el adaptador SMTP puede intentar enviarla. SAFE no presenta el estado de la outbox como confirmación de entrega en el buzón del destinatario. No guardes credenciales de SMTP o de pago en Git ni uses cuentas de clientes para probar proveedores.

## Mapa del repositorio

- `frontend/src/`: vistas, rutas, cliente API y lógica de presentación.
- `frontend/e2e/`: flujos de navegador por perfil.
- `backend/app/`: API, módulos de dominio, configuración y persistencia.
- `backend/alembic/`: migraciones de esquema.
- `backend/tests/`: pruebas unitarias, de contrato, integración, seguridad y navegador.
- `deploy/`: Compose, Caddy y ejemplos de configuración.
- `observability/`: reglas y configuración de Prometheus.
- `scripts/`: verificaciones de seguridad y utilidades operativas.

Cuando cambie un flujo o integración, actualiza esta guía y la documentación de desarrollo del README general en el mismo cambio.
