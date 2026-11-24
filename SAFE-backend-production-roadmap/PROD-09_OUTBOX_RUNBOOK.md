# PROD-09 — Scheduler y worker local

## Qué ejecuta

- El worker consulta PostgreSQL cada 30 segundos y programa un lote diario por usuario con
  preferencias internas/recordatorios activas. La clave `reminder-sweep:{usuario}:{fecha}` evita
  encolar el mismo lote más de una vez por fecha del sistema operativo. Si una persona vuelve a
  activar cualquiera de esas dos preferencias después del barrido diario, el API solicita el lote
  de ese usuario para el mismo día.
- Los recordatorios internos y trabajos de email se confirman en la misma transacción PostgreSQL.
- La respuesta inmediata reporta `email_queued_count`; los campos compatibles `email_sent_count` y
  `email_failed_count` permanecen en cero porque el request ya no espera al worker.
- `SKIP LOCKED` distribuye trabajos entre workers. Un lease de cinco minutos permite recuperar una
  fila si el proceso cae mientras la maneja.
- Errores de handler dejan un código estable, esperan con backoff exponencial (máximo una hora) y
  pasan a `DEAD` al décimo intento. No se persisten mensajes de excepción.
- El sink local recibe solo email de desarrollo. Su escritura idempotente evita archivos duplicados
  si el worker cae después de escribir y antes de marcar el trabajo como procesado.
- Al arrancar, el worker registra `notifications_worker_started`. Cada lote con trabajo registra
  únicamente los totales `succeeded` y `failed` (`outbox_batch_completed`); no escribe payloads ni
  datos de destinatarios. Un ciclo fallido deja `outbox_iteration_failed`.

## Ejecución manual local

1. Asegúrate de que PostgreSQL local esté disponible y que `safe_dev` tenga las migraciones al día.
2. Desde `backend/`, configura `SAFE_DATABASE_URL` apuntando a `safe_dev` (por ejemplo,
   `postgresql:///safe_dev` si tu PostgreSQL local usa autenticación por socket).
3. Inicia el proceso con `python -m app.modules.notifications.worker` en una terminal separada.
4. Usa SAFE y activa recordatorios/correo en una cuenta de prueba. El API también permite procesar
   recordatorios manualmente; el trabajo de email aparece en el sink configurado después de que el
   worker lo recoja.
5. Detén el worker con Ctrl+C. Los trabajos pendientes permanecen en PostgreSQL y se recuperan al
   volver a iniciarlo.

## Despliegues y transporte de correo

- `sink` (archivos JSON locales) solo se permite en `local`/`test`. En staging/production el
  transporte `smtp` es obligatorio; el worker arranca si están configurados host y remitente, y
  Compose lo ejecuta como el servicio `worker`. La configuración del transporte no demuestra que
  el proveedor entregue correo correctamente: D07 sigue abierto hasta probar entrega, alertas y
  operación con el proveedor elegido.
- No se ejecutan renovaciones/cobros: D06 continúa abierto y ningún handler procesa pagos.
- Fecha y hora del scheduler siguen la zona horaria del host. Zona horaria empresarial, ventanas de
  envío, alertas operativas y cantidad/topología de workers deben definirse antes de escalar.
- El endpoint manual y el scheduler comparten claves idempotentes de recordatorio, así que repetir
  el comando no duplica inbox ni outbox.

## Comprobaciones

La suite `backend/tests/integration/modules/test_outbox.py` cubre deduplicación, lease recuperable,
completado y reintento. `backend/tests/integration/api/test_notifications.py` cubre el commit
conjunto de inbox/outbox. `backend/tests/unit/modules/identity/test_email_adapter.py` cubre el sink
idempotente tras retry.
