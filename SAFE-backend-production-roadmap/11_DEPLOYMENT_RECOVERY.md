# Deployment, backup y recuperación

Roadmap objetivo: contenedores reproducibles, PostgreSQL administrado o bien operado, HTTPS obligatorio, secrets fuera de imagen, backups automáticos y restore verificado.

## Entornos
- local
- test/CI
- staging
- production

No compartir DB ni secrets entre ellos.

## Deployment gate
- migraciones preflight;
- health/readiness;
- frontend build;
- backend tests;
- dependency/security scans;
- smoke post-deploy;
- rollback documentado.

## Backup

No basta “backup habilitado”. Debe existir prueba de restauración y objetivos RPO/RTO aprobados por usuario/negocio.

## Recovery

Runbook para:
- deploy fallido;
- migración fallida;
- corrupción/pérdida DB;
- proveedor pago/email caído;
- secret comprometido;
- cuenta admin comprometida.
