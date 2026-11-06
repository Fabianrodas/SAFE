# Prompt de ejecución — PROD-12

Ejecuta **únicamente** la fase `PROD-12 — Backups, restore y PITR`.

Antes de tocar código:
1. lee `MASTER_PROMPT.md`, `STATUS_BOARD.md`, `CURRENT_STATE.md`;
2. localiza `plans/PROD-12_*.md` y léelo completo;
3. ejecuta baseline por consola;
4. D12 ya define objetivos de diseño (RPO ≤1 hora, RTO ≤4 horas); no los presentes como garantías. No contrates ni habilites infraestructura facturable.

Durante la fase:
- aplica TDD;
- prueba primero por consola;
- después corre regresión completa;
- si hay integración visible, usa Chrome DevTools MCP para browser QA intensivo y revisa Console + Network;
- no rompas ni rediseñes pantallas fuera de alcance;
- no elimines mocks de otros módulos;
- actualiza status/current state;
- haz un solo commit enfocado;
- marca WAITING_USER_QA;
- entrégame pasos de QA manual y **detente**.
