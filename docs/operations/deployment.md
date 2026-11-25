# Despliegue

`deploy/compose.yaml` ejecuta Caddy, la API, el worker y la migración previa al arranque. Solo Caddy publica HTTP/HTTPS. PostgreSQL puede ser externo o local mediante el perfil `bundled-db`.

## Preparación

1. Configura DNS y abre los puertos 80/443 de la máquina.
2. Copia `deploy/.env.example` a `deploy/.env` y completa los valores del entorno. No subas ese archivo a Git.
3. Fija `SAFE_RELEASE` al tag de imagen aprobado. Revisa los valores de base de datos, correo, almacenamiento y escaneo de archivos.
4. Inicia el stack. Para usar PostgreSQL local del Compose:

   ```sh
   docker compose -f deploy/compose.yaml --env-file deploy/.env --profile bundled-db up -d --build
   ```

   Con una base gestionada, omite `--profile bundled-db` y configura `SAFE_DATABASE_URL`.

5. Comprueba `https://<dominio>/api/v1/health/ready`; HTTP debe redirigir a HTTPS. En producción `/metrics` responde 404 y OpenAPI está deshabilitado.

## Límites operativos

- El proxy de confianza debe coincidir con la dirección fija de Caddy configurada en Compose.
- La limitación global de solicitudes reside en memoria; mantén un proceso API y una réplica hasta usar un contador compartido.
- El perfil `bundled-db` no configura archivado WAL ni recuperación a un punto en el tiempo.
- Configura SMTP, almacenamiento privado y ClamAV de acuerdo con las funciones habilitadas. El dominio, TLS y credenciales reales pertenecen al operador del entorno.

Antes de una publicación, consulta [Recuperación](recovery.md) y [Copias y restauración](backups.md).
