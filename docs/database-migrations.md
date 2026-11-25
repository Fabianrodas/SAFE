# Migraciones de base de datos

Alembic es la fuente de verdad para evolucionar el esquema. No apliques cambios manuales al esquema compartido o productivo.

- Cada migración debe probarse desde una base limpia y desde una revisión anterior representativa.
- Separa migraciones grandes de datos de cambios DDL riesgosos cuando sea conveniente.
- Usa nombres estables para constraints e índices.
- Implementa `downgrade` cuando sea seguro. Si perdería datos, deja explícito que es irreversible y exige una copia verificada antes del cambio.
- Conserva las reglas del dominio en el backend; los triggers no sustituyen validaciones que la aplicación debe explicar a sus usuarios.

Comandos habituales desde `backend/`:

```powershell
.venv\Scripts\python -m alembic current
.venv\Scripts\python -m alembic heads
.venv\Scripts\python -m alembic upgrade head
```
