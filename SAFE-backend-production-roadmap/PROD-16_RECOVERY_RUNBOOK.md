# PROD-16 — Recuperación ante desastres y caídas externas

Ensayos locales del 2026-11-08 sobre la topología D64 (Docker Compose + Caddy), con base desechable. D06 excluye ensayos de cobros/pagos. Los tiempos son locales, con datos sintéticos pequeños: **no** demuestran RPO/RTO productivos (D12).

## 1. Caída de PostgreSQL

**Comportamiento:**
- Los endpoints que usan la DB responden `503 DATABASE_UNAVAILABLE` con `Retry-After: 5`. Antes de PROD-16 respondían 500 `INTERNAL_ERROR`.
- `/api/v1/health/ready` responde 503. `/api/v1/health` (liveness) sigue en 200, así que el contenedor no se reinicia en bucle.
- El log registra `database_unavailable` como warning, sin traza: no se filtran host ni usuario.
- Un `ConnectionRefusedError` de otro servicio (ClamAV/S3) no se clasifica como caída de DB.

**Ensayo:** `docker compose stop postgres` con la API en marcha → 503/`Retry-After`, readiness 503, liveness 200. Tras `start postgres` la API se recuperó en **0,6 s sin reiniciarse** (`pool_pre_ping`), con 0 excepciones no controladas.

**Operación:** vigilar readiness; no reiniciar la API por esta causa. Si la base no vuelve, restaurar (sección 3).

## 2. Caída del correo / reintento de jobs

- La outbox (PROD-09/10) reprograma con backoff exponencial creciente (2, 4, 8 s…; máximo 1 h) y guarda solo `HANDLER_FAILED`. Al recuperarse entrega **una sola vez**; tras 10 intentos queda en `DEAD` y deja de reclamarse.
- Un worker caído a mitad de un lote libera el trabajo cuando vence el lease de 5 minutos (cubierto en `test_outbox.py`).
- Ensayo automatizado: `tests/integration/modules/test_outbox_outage_drill.py`.
- Los correos de verificación y restablecimiento son síncronos: si el envío falla, el registro hace rollback (UE-S1-03).
- **Revisar eventos `DEAD`:**
  ```sql
  SELECT event_type, count(*) FROM public.outbox_event WHERE status='DEAD' GROUP BY 1;
  ```
- **Reencolar tras corregir la causa:**
  ```sql
  UPDATE public.outbox_event SET status='PENDING', attempts=0, available_at=now() WHERE status='DEAD' AND event_type=...;
  ```
- Compose incluye el worker también en despliegues; usa SMTP allí. La entrega, alertas y operación
  del proveedor siguen pendientes de D07.

## 3. Restauración de la base

`backend/scripts/postgres_backup_drill.py` (PROD-12) genera el dump con SHA-256, restaura en un clúster aislado y compara conteos. Ensayo en `safe_test`: **65 tablas, restore verificado, conteos iguales, 1,4 s en total**. Para producción falta la plataforma con WAL/PITR (PROD-12).

## 4. Rollback de despliegue

Las imágenes llevan versión: `SAFE_RELEASE` (p. ej. el SHA corto del commit). Se conservan la imagen anterior y un backup previo a cada migración.

**Hallazgo del ensayo:** desplegar la imagen anterior con `up -d` corre su `migrate`, que no conoce la revisión nueva (`Can't locate revision '0034…'`), y `api` no arranca: **sitio caído**. Nunca hacer rollback así.

**Procedimiento A — la migración fue aditiva** (el código viejo tolera el esquema nuevo). Es lo preferido porque no pierde datos:

```sh
SAFE_RELEASE=<anterior> docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --no-deps api caddy worker
```

Incluye `worker`: API y consumidor de outbox deben volver juntos a la misma versión para evitar
procesar eventos con código distinto del que los encoló.

Ensayo: servicio de vuelta en **5,9 s**, esquema intacto en `0034`. Roll-forward con `up -d` en 7,5 s.

**Procedimiento B — el esquema nuevo rompe el código viejo.** Primero se hace backup. Luego se hace downgrade con la imagen **actual**, que es la única que conoce la revisión, y después se despliega la anterior:

```sh
SAFE_RELEASE=<actual> docker compose ... run --rm --no-deps migrate alembic downgrade <revisión-anterior>
SAFE_RELEASE=<anterior> docker compose ... up -d
```

Ensayo: **8,3 s**. El downgrade de `0034` **borra la tabla y sus datos**, por eso el backup previo es obligatorio.

**Regla para nuevas migraciones:** preferir el patrón expand/contract (agregar primero, quitar en una versión posterior) para que el procedimiento A siempre sea posible.

## Pendiente

- Medir RPO/RTO reales en la plataforma elegida con WAL/PITR (PROD-12).
- Proveedor de correo real (D07) y alertas operativas (D63).
- Ensayo de pérdida total de la VM (reconstruir desde imágenes, `deploy/.env` y backup) una vez que exista infraestructura.
