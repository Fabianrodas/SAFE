# Política de migraciones

1. `SAFE_dump(3).sql` se importa una sola vez como baseline de referencia/desarrollo.
2. A partir de la creación del backend, Alembic es la fuente de evolución de schema.
3. Cada migración incluye test `upgrade head` desde DB limpia y desde snapshot anterior representativo.
4. Migraciones de datos grandes se separan de DDL riesgoso cuando corresponda.
5. Constraints/índices se nombran de forma estable.
6. Downgrade se implementa si es seguro; si perdería datos, se documenta como irreversible y se requiere backup/gate.
7. No modificar manualmente producción.
8. No depender de triggers para ocultar reglas que el dominio necesita explicar al usuario.
