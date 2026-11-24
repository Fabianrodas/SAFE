# PROD-15 — Despliegue en una VM con Docker Compose (D64)

## Topología

```
Internet ──80/443──▶ caddy (172.30.0.5, HTTPS automático, SPA estático)
                        │ /api/v1/*
                        ▼
                      api (uvicorn, 1 proceso) ──▶ PostgreSQL (gestionado o perfil bundled-db)
                        │
                        └──▶ clamav (INSTREAM, D50)      S3 privado externo (D50)

                worker (outbox: SMTP, recordatorios, resúmenes) ──▶ PostgreSQL/SMTP
```

- Solo Caddy publica puertos. `migrate` corre `alembic upgrade head` y debe terminar bien antes de que arranque `api`.
- La API confía únicamente en la IP fija de Caddy (`SAFE_TRUSTED_PROXIES=172.30.0.5/32`). Caddy descarta el `X-Forwarded-For` del cliente y pone la IP real. La API lo lee solo si el par directo es Caddy, tomando la primera IP no confiable desde la derecha.
- Throttling global: `SAFE_GLOBAL_RATE_LIMIT_PER_MINUTE` (600 por defecto) por IP en `/api/v1`. `health` queda exenta. El contador vive en memoria: **no subir `--workers` ni réplicas** sin mover el contador a un almacén compartido (reabrir D64).
- Contenedores sin root (API uid 10001), sistema de archivos de solo lectura, `cap_drop: ALL` y `no-new-privileges`. El SIGTERM drena con `--timeout-graceful-shutdown 20` y `stop_grace_period: 30s`.
- `/metrics` responde 404 desde fuera. Docs/OpenAPI están deshabilitados en `production`.
- Compose también ejecuta el servicio interno `worker` con la misma imagen/versionado de la API.
  En despliegues exige SMTP; D07 (validación de entrega, alertas y operación del correo) sigue abierto.

## Pasos

1. Dominio apuntando a la VM (pendiente: D21). Puertos 80/443 abiertos.
2. `cp deploy/.env.example deploy/.env` y completar los valores reales. `deploy/.env` está ignorado por git.
3. Fijar `SAFE_RELEASE` (versión de imagen) y, con base en contenedor: `docker compose -f deploy/compose.yaml --env-file deploy/.env --profile bundled-db up -d --build`. Con base gestionada se omite el perfil y `SAFE_DATABASE_URL` apunta a ella.
4. Verificar: `https://DOMINIO/api/v1/health/ready` → `ready`; `http://` redirige a `https://`; `/metrics` → 404.
5. Backups/PITR según `PROD-12_BACKUP_RUNBOOK.md`. El perfil `bundled-db` no configura archivado WAL.
6. Rollback y caídas: `PROD-16_RECOVERY_RUNBOOK.md`. Nunca desplegar la imagen anterior con `up -d` sin revisar las migraciones.

## Smoke test local (2026-11-08)

Se probó en Docker Desktop con `SAFE_DOMAIN=localhost` (CA local de Caddy), `SAFE_ENVIRONMENT=production` y una base `bundled-db` desechable. ClamAV no se levantó porque solo interviene al subir archivos.

Resultados:
- Las imágenes construyen y `migrate` aplica la cadena completa hasta `0034`. API `healthy`.
- `http→https` responde 308. Deep link del SPA 200 con `no-cache`; assets con caché `immutable`. CSP, HSTS, `X-Frame-Options` y `nosniff` presentes.
- `/api/v1/health` y `/ready` responden OK; `/metrics` → 404.
- Con límite 5/min, el sexto request da 429 con `Retry-After`, aunque `X-Forwarded-For` cambie en cada intento.
- En Chrome no hubo violaciones de CSP ni errores de página. Fuentes OK. Login a través de Caddy con cookies `Secure` + CSRF.
- SIGTERM: apagado ordenado con salida 0. El stack se eliminó con sus volúmenes.

El smoke encontró dos fallos, ya corregidos: un `VAR=` vacío de Compose se tomaba como endpoint S3 (ahora vacío = sin valor), y `/metrics` caía en el SPA por el orden de directivas de Caddy.

### Confiar en el certificado local de Caddy en Windows

Al usar `SAFE_DOMAIN=localhost`, Caddy crea una CA local en su volumen `caddy_data`. Para que
Chrome/Edge confíe en el HTTPS del smoke test, copia el certificado raíz al almacén del usuario
actual (no al almacén de máquina):

```powershell
$cert = Join-Path $env:TEMP 'safe-caddy-local-root.crt'
docker compose -f deploy/compose.yaml --env-file deploy/.env cp caddy:/data/caddy/pki/authorities/local/root.crt $cert
certutil -user -addstore -f Root $cert
Remove-Item -LiteralPath $cert
```

Este certificado es solo para el dominio local y para el usuario de Windows actual. No lo instales
en servidores ni lo distribuyas como certificado de producción. Si se elimina el volumen
`caddy_data`, repite la copia e instalación con la nueva CA.

## Pendiente antes de producción

- Dominio real y correo ACME (D21).
- Provisión de la VM, S3 privado, credenciales y ClamAV con firmas actualizadas.
- Archivado WAL/PITR (PROD-12) y correo productivo (D07).
- Escaneo de imágenes y publicación en un registro: requieren CI (diferido por D62).
