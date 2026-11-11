# PROD-14 — CI/CD por fases (GitHub Actions, D62)

Cada fase es un commit enfocado, se verifica en GitHub con una corrida real (no solo localmente) y se registra en `CURRENT_STATE.md`. No se avanza a la siguiente fase con la actual en rojo.

## Estado de partida (2026-11-09)

- No hay workflows (`.github/` no existe). Todo el equipo hace push directo a `main`.
- Las puertas existen y se ejecutan a mano:
  - `backend/check.py` (7 puertas, 676 tests contra PostgreSQL).
  - Frontend: lint, tipos/build, vitest (435) y `api:check`.
  - `scripts/security-check.sh`.
  - Runner E2E (64 specs + auditoría de integridad).
  - Dockerfiles, Compose y runbooks de despliegue/rollback.
- Supuestos locales a resolver para CI:
  - Python 3.14 en Mac frente a 3.13 en la imagen: CI usa **3.13**, la versión de producción.
  - El runner E2E exige una base llamada `safe_dev` y un Chrome local.
  - `security-check.sh` necesita `uv`.

## CI-1 — Calidad (cada push y PR a `main`)

- Job backend:
  - Python 3.13 y `uv sync --locked`.
  - Servicio PostgreSQL 17 con rol `safe_app` y bases `safe_dev`/`safe_test`.
  - `.env` de CI sin secretos reales.
  - `python check.py` (ruff, formato, mypy, compileall, pytest, alembic heads/current).
- Job frontend:
  - Node 24 y `npm ci`.
  - `lint`, `build`, `test:run` y `api:check`.
- Concurrencia: cancelar corridas viejas de la misma rama. Caché de `uv` y `npm`.
- **Hecho cuando:** una corrida real en GitHub queda verde en `main`.

## CI-2 — Seguridad (cada push y PR, más una revisión semanal)

- `npm audit --audit-level=high`, `uv lock --check`, `pip-audit`.
- Detección de secretos sobre el diff del push o PR (no solo lo *staged*): `staged_secret_scan.py --range BASE..HEAD`.
- SBOM CycloneDX (frontend y backend) como artefacto, 90 días.
- Dependabot semanal y agrupado para npm, `uv`, GitHub Actions y Docker.
- Política: en npm, una vulnerabilidad alta o crítica falla el job; `pip-audit` falla con cualquier vulnerabilidad conocida. Excepciones solo documentadas aquí y con fecha de revisión (hoy: ninguna).
- El barrido semanal (lunes) y el manual auditan dependencias y SBOM; el escaneo de secretos corre solo en push y PR.
- **Hecho cuando:** el workflow *Seguridad* queda verde en `main`.

## CI-3 — E2E en navegador (cada push a `main` + manual)

- Adaptar el runner a Linux:
  - Chromium de Playwright si no hay Chrome del sistema.
  - ~~Base E2E configurable~~: no hace falta. El servicio PostgreSQL de CI ya se llama `safe_dev`, es efímero y el runner mantiene su guarda (solo `safe_dev` y entorno `local`).
- PostgreSQL de servicio, build de producción, suite completa (hoy 65 tests) y auditoría de integridad al final.
- Artefactos si falla: trazas de Playwright y logs de API y preview (sin secretos).
- Disparadores: `push` a `main` y `workflow_dispatch`. No en PR (decisión del usuario).

## CI-4 — Imágenes (push a `main`)

- Build de `safe-api` y `safe-web`.
- Smoke del stack con Compose (`bundled-db` + Mailpit como SMTP): readiness, 308 a HTTPS, `/metrics` 404 y un correo real recibido.
- Escaneo de vulnerabilidades de la imagen (Trivy).
- Publicación en GHCR con etiqueta `sha-<commit>` (más `main`), para el rollback por versión de PROD-16.
- Implementación: `.github/workflows/images.yml`, `scripts/smoke-stack.sh` (reutilizable en local), `deploy/smoke/compose.smoke.yaml` y `deploy/trivyignore`.
- Política de Trivy: falla con vulnerabilidades HIGH/CRITICAL que tengan arreglo publicado. Las excepciones van en `deploy/trivyignore`, con motivo y vencimiento (`exp:`).
  - Hoy: CVE-2026-78661 (`golang.org/x/net` dentro de Caddy 2.11.9, sin release que lo arregle), vence el 2026-11-25.
- ClamAV y S3 no se levantan en el smoke: la configuración los exige, pero ningún paso sube archivos.

## CD-5 — Staging (preparado; bloqueado por VM y dominio)

- Workflow con `environment: staging`. Despliegue por SSH:
  `SAFE_RELEASE=sha-…` → `migrate` → `api/web/worker` → smoke post-deploy.
- Rollback automático con el procedimiento A si el smoke falla.
- Secretos (SSH, `deploy/.env`) en el *environment* de GitHub, nunca en el repo.

## CD-6 — Producción (preparado; bloqueado por infraestructura y PITR)

- Igual que staging, con aprobación manual (*required reviewers*).
- Backup previo a la migración (PROD-12) y despliegue solo de una imagen ya probada en staging.

## Tareas del dueño del repositorio (Fabián)

- Proteger `main`: PR obligatorio y checks de CI-1/CI-2 requeridos.
- Habilitar GHCR para el paquete (si la organización restringe paquetes; con `packages: write` el `GITHUB_TOKEN` del workflow publica).
- Crear los *environments* `staging`/`production` con sus secretos cuando exista infraestructura.
