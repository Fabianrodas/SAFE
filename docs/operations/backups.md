# Copias de seguridad y restauración

El repositorio no configura copias automáticas ni almacenamiento externo con retención. La restauración a un punto en el tiempo requiere archivado continuo de WAL y una plataforma PostgreSQL que lo soporte.

## Ejercicio local seguro

El runner está restringido a `safe_test` en loopback. Usa un rol local dedicado con permiso de lectura; no uses credenciales de `safe_dev`, staging o producción. Desde `backend/`:

```powershell
.venv\Scripts\python -m scripts.postgres_backup_drill --backup-dir "$env:LOCALAPPDATA\SAFE\backups"
```

El ejercicio crea un dump PostgreSQL, calcula SHA-256, restaura en un clúster temporal aislado y compara las filas. El clúster temporal se detiene y elimina al terminar. En Windows el puerto de restauración es efímero y escucha solo en `127.0.0.1`.

No declares una copia recuperable en producción hasta configurar la programación, retención protegida y restauración aislada en la plataforma real, y medir sus objetivos de recuperación.
