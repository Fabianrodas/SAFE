# Referencias externas de diseño

Consultar versiones actuales al ejecutar, no copiar snippets antiguos sin verificar.

- FastAPI documentation: https://fastapi.tiangolo.com/
- FastAPI CORS: https://fastapi.tiangolo.com/tutorial/cors/
- SQLAlchemy 2.0: https://docs.sqlalchemy.org/en/20/
- Alembic: https://alembic.sqlalchemy.org/
- PostgreSQL documentation: https://www.postgresql.org/docs/current/
- PostgreSQL Row Security: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- OWASP API Security Top 10: https://owasp.org/API-Security/
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- Chrome DevTools MCP: https://github.com/ChromeDevTools/chrome-devtools-mcp
- awesome-codex-skills: https://github.com/ComposioHQ/awesome-codex-skills

Principios usados en este roadmap: autorización por objeto en cada endpoint con IDs, límites de recursos, CORS explícito con credenciales, una SQLAlchemy Session/AsyncSession por unidad de trabajo y no compartida entre tareas concurrentes, índices medidos y browser QA complementaria a tests automatizados.
