# Cómo usar este ZIP

1. Extrae la carpeta completa en la raíz del repositorio SAFE.
2. No copies los `.md` sueltos al backend: conserva esta carpeta como roadmap persistente.
3. Abre un chat nuevo de Claude Code/Codex en el repo.
4. Pega el contenido de `MASTER_PROMPT.md` como prompt inicial (o indícale que lo lea).
5. Luego normalmente basta `Continúa`.
6. El agente se detendrá después de cada fase para QA manual.

La fase BOOT-00 se encarga de mover el frontend actual a `frontend/` y preparar `backend/`; por eso no hagas esa mudanza manualmente antes salvo que quieras ajustar el plan.
