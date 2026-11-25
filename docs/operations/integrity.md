# Auditoría de integridad de datos

Desde `backend/`, configura `SAFE_DATABASE_URL` para la base que quieres inspeccionar y ejecuta:

```powershell
.venv\Scripts\python -m scripts.integrity_audit
```

El auditor es de solo lectura: abre una transacción `READ ONLY`, no corrige filas y finaliza con código 1 si encuentra una invariante de severidad `error`. El informe limita los IDs por regla y no incluye datos personales.

Ejecuta la auditoría después de una restauración o de operaciones de mantenimiento relevantes. Para corregir un hallazgo, investiga primero su causa y prepara una migración o herramienta específica, revisada y auditable; no edites los resultados manualmente.
