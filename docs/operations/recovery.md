# Recuperación y rollback

## Base de datos no disponible

Consulta el estado de readiness antes de reiniciar servicios. Si PostgreSQL no responde, la API debe devolver un error de servicio no disponible para las rutas que usan la base; restablece primero la conectividad de PostgreSQL y confirma readiness.

## Correo y trabajos pendientes

El worker retoma trabajos cuyo lease venció. Revisa los eventos `DEAD` según [Correo y notificaciones](notifications.md), resuelve la causa y después reencola únicamente los eventos afectados.

## Restaurar una base

Usa una copia del mismo entorno y sigue su procedimiento de restauración. El runner local de [Copias y restauración](backups.md) solo está autorizado para `safe_test` en loopback; no equivale a un proceso de restauración productivo.

## Rollback de una versión

Conserva la imagen anterior y una copia previa a cada migración. No despliegues una imagen anterior ejecutando todo el Compose sin revisar el esquema: su servicio de migración puede no conocer la revisión más nueva.

- Si el cambio de esquema es aditivo y compatible, fija `SAFE_RELEASE` a la versión previa y actualiza API, Caddy y worker sin ejecutar otra vez la migración.
- Si el esquema nuevo no es compatible, restaura primero una copia verificada. Solo ejecuta un downgrade con una imagen que conozca la migración y cuando el downgrade esté definido como seguro; luego despliega la versión anterior.

Después, comprueba readiness, acceso al frontend, sesiones y procesamiento de trabajos pendientes.
