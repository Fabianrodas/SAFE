# Correo y notificaciones

## Worker

El worker consulta PostgreSQL periódicamente y procesa la outbox. Los eventos se guardan en la misma transacción que la notificación; las claves idempotentes evitan duplicados. Las filas se reclaman con bloqueo y un lease permite recuperarlas si el proceso se detiene durante un envío.

Los errores se reintentan con espera creciente; después del límite de intentos quedan en estado `DEAD` para revisión. Los mensajes de excepción y los datos personales no se guardan en la outbox ni en los logs.

## Ejecución local

1. Configura `backend/.env` para una base local y aplica migraciones.
2. Desde `backend/`, inicia en otra terminal:

   ```powershell
   .venv\Scripts\python -m app.modules.notifications.worker
   ```

3. En local, los mensajes se escriben en el sink configurado (por defecto `backend/.email-sink/`). La carpeta puede contener enlaces de verificación o activación; mantenla fuera de Git.
4. Detén el worker con `Ctrl+C`. Los trabajos pendientes continúan en PostgreSQL y se procesan cuando el worker vuelva a iniciar.

## Despliegue y operación

- `sink` solo se permite en `local`/`test`; en despliegues se requiere SMTP configurado.
- Revisa que el worker esté activo, que pueda conectarse a PostgreSQL y que SMTP acepte la entrega.
- Para revisar eventos pendientes de intervención:

  ```sql
  SELECT event_type, count(*)
  FROM public.outbox_event
  WHERE status = 'DEAD'
  GROUP BY event_type;
  ```

- Reencola eventos solo después de corregir la causa y revisar la fila afectada.
- El scheduler usa la zona horaria del host. Verifica la zona horaria y la topología de workers antes de operar en varios servidores.

Los mensajes de verificación, recuperación y activación incluyen tokens de un solo uso y no se persisten en la outbox.
