# PROD-10 — Email reliability y templates

## Contexto

PROD-09 incorporó una outbox transaccional en PostgreSQL, un worker local, backoff exponencial limitado, leases recuperables y entrega idempotente para correos de recordatorios. D07 sigue abierto: no existe proveedor productivo de correo. Los correos de verificación, recuperación de contraseña y activación contienen tokens de un solo uso y actualmente se escriben al sink local. Las notificaciones de colaborador `NEW_REVIEW` y `NEW_REQUEST` se persisten en PostgreSQL, pero sus correos todavía dependen de envío best-effort después del commit. Las plantillas editables del Admin continúan como referencia de solo lectura por D04.

## Alcance aprobado

- Encolar en la transacción que crea la notificación los correos de colaborador `NEW_REVIEW` y `NEW_REQUEST`, usando la outbox PostgreSQL existente. Mantener el procesamiento de recordatorios de empresa ya integrado en PROD-09.
- Mantener payloads de outbox mínimos y sin direcciones de correo ni contenido sensible; los handlers resuelven destinatario y datos al entregar.
- Conservar deduplicación y reintentos acotados con códigos de error estables, sin filtrar excepciones ni datos personales a logs.
- Centralizar en código las plantillas para esos correos, con renderizado determinista y pruebas. No se agrega CRUD ni edición de plantillas en Admin.
- Respetar las preferencias de correo ya persistidas para usuarios y colaboradores. No enviar una notificación por correo cuando la preferencia aplicable lo desactiva.
- Mantener los correos de verificación, reset y activación en el sink local inmediato; no guardar sus tokens en la outbox.
- Mantener el adaptador local limitado a `local`/`test`. No elegir ni activar proveedor externo, credenciales, DNS o entrega productiva; D07 queda abierto.

## Diseño

La creación de `NEW_REVIEW` o `NEW_REQUEST` insertará la notificación interna y el evento de correo en la misma transacción, con una clave idempotente estable derivada del ID de notificación. El worker reclamará el evento con los mecanismos existentes, volverá a consultar la notificación, el email y las preferencias actuales del colaborador, renderizará la plantilla tipada correspondiente y usará el sink local idempotente. Si el usuario desactivó correo o cambió a una frecuencia no inmediata antes del despacho, el worker completará el evento sin enviar correo. Un fallo de entrega conservará el evento para reintento; agotar los intentos moverá el evento a `DEAD` conforme a la política actual.

La selección del handler y el modelo de plantilla quedarán detrás de interfaces internas para que una decisión D07 futura pueda agregar un adaptador de proveedor sin activar un servicio externo en esta fase. Los fallos de entrega se probarán mediante adaptadores de prueba, sin crear credenciales ni infraestructura productiva.

## Límites de datos y seguridad

- Outbox solo almacena tipo de evento, UUIDs necesarios y clave de idempotencia; no almacena token, email, HTML renderizado ni mensaje completo.
- Datos de contacto se consultan al despachar y se usan únicamente para esa entrega.
- Un evento repetido no produce un segundo efecto local.
- Las preferencias se verifican server-side y se aplican en cada productor.
- La plantilla no acepta HTML arbitrario ni texto editable desde Admin.
- No se amplía el acceso del Admin ni se crean endpoints de administración para correo.

## Pruebas y criterios de aceptación

- Pruebas RED/GREEN de que `NEW_REVIEW` y `NEW_REQUEST` encolan correo dentro de la transacción y dejan de hacer envío best-effort separado.
- Pruebas de preferencia desactivada, destinatario ausente, fallo de entrega, reintento y evento duplicado.
- Verificar que ningún payload persistido contiene correo, token o contenido del mensaje.
- Mantener las pruebas del sink local, outbox, recordatorios, identidad, pagos y marketplace.
- Migración solo si el esquema actual no basta; upgrade/downgrade/upgrade en `safe_test` si se añade esquema.
- Regresión completa de backend y frontend, revisión de seguridad y diff.
- No se requiere QA visual si la fase no modifica UI; Browser QA confirmará que no hay cambio visible si el entorno puede iniciarse.

## Fuera de alcance y decisiones pendientes

- Proveedor productivo, manejo de credenciales, SPF/DKIM/DMARC, dominio, rebotes y reputación (D07).
- Almacenamiento o envío durable de tokens de verificación, recuperación y activación.
- CRUD/editor de plantillas, campañas, audiencias, programación comercial o retención de comunicaciones (D04).
- Unsubscribe o preferencias nuevas no respaldadas por el modelo existente.
- Topología, disponibilidad y despliegue de workers productivos.
