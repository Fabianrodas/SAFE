# PROD-12 — Backup y restauración local

## Metas de recuperación decididas

- **RPO objetivo:** hasta 1 hora de pérdida de datos.
- **RTO objetivo:** servicio recuperado en hasta 4 horas.
- Estas son metas de diseño; no constituyen SLA ni se consideran verificadas hasta medirlas sobre la plataforma de producción.
- No se contratará ni provisionará infraestructura durante este paso.

## Ensayo local

Configura `SAFE_TEST_DATABASE_URL` en el `.env` local no versionado con un rol local autorizado para leer `safe_test`; no pegues la contraseña en el chat ni la guardes en el repositorio. Desde `backend/`, ejecutar:

```sh
.venv/bin/python -m scripts.postgres_backup_drill --backup-dir /ruta/privada/backups
```

En Windows, desde `backend/`, usa PowerShell:

```powershell
.\.venv\Scripts\python.exe -m scripts.postgres_backup_drill --backup-dir "$env:LOCALAPPDATA\SAFE\backups"
```

`initdb` fija `--locale=C` para que la restauración no dependa del idioma instalado. En Windows,
el PostgreSQL temporal de restauración escucha solo en `127.0.0.1` en un puerto efímero; el modo
`trust` corresponde únicamente a ese clúster temporal aislado. La fuente sigue limitada a
`safe_test` en loopback.

El runner solo acepta `safe_test` en loopback y rechaza parámetros de conexión o overrides `PG*` que puedan redirigir el host. Crea un dump PostgreSQL custom, un checksum SHA-256 con permisos privados, restaura el dump en un clúster temporal aislado y compara el número de filas de cada tabla. El clúster temporal se detiene y elimina al terminar.

El usuario `safe_app` de esta instalación no tiene permiso `USAGE`/lectura en `public`, así que el dump con la URL habitual falla cerrado. Ejecutar el ensayo con un rol local dedicado con permiso de lectura en `safe_test`; no elevar ni modificar el rol de aplicación. No usar credenciales de `safe_dev`, staging o producción para este runner.

El 2026-11-06 se probó el runner completo contra una base sintética `safe_test` en loopback y un clúster restaurado efímero: **1 tabla, 3 filas, SHA-256 válido, conteos iguales y restauración confirmada**. También se inyectaron `PGHOSTADDR`/`PGSERVICE` hostiles y la conexión permaneció local. Esto verifica el mecanismo del runner, no el dump del esquema SAFE compartido; ese intento sigue pendiente por los permisos de `safe_app`.

El 2026-11-08, en otra máquina del equipo donde `safe_app` sí lee `public` en `safe_test`, el ensayo pasó con el esquema SAFE completo: **64 tablas, 166 filas, SHA-256 válido, restauración verificada y conteos iguales**. La URL debe usar `127.0.0.1` (el runner rechaza `localhost`).

## Lo que falta para producción

- El repositorio no configura un trabajo programado ni almacenamiento externo cifrado/retención. No se afirma que haya backups periódicos.
- PITR exige archivado continuo de WAL y una plataforma PostgreSQL que lo soporte; no está configurado ni medido.
- Antes de declarar PROD-12 completa, seleccionar la plataforma, probar backups/WAL, restaurar en entorno aislado y registrar RPO/RTO medidos dentro de las metas.
- Estos pasos se mantienen locales hasta aprobar infraestructura; este runbook no incurre en cobros ni habilita cobros a usuarios.
