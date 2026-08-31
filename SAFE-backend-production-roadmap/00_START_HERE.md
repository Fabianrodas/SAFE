# SAFE — Backend Production Roadmap

Este roadmap fue construido contra el snapshot actual de SAFE entregado en este chat:

- `SAFE-main.zip`: frontend React 18 + TypeScript + Vite con datos mock.
- `SAFE_dump(3).sql`: esquema PostgreSQL actual, susceptible a cambios.
- `SAFE_ERD(2).pdf` y `SAFE_ERD_explicacion(2).pdf`: ERD y explicación del modelo.
- `Especificación de Requerimientos del Sistema de Software(...).pdf`: SRS, requerimientos, arquitectura, historias de usuario y sprints.
- `albumfp-security-scale-roadmap.zip`: usado solamente como referencia de continuidad y organización; este roadmap no copia su estructura ciegamente.

## Objetivo

Construir un backend de producción para SAFE, integrarlo progresivamente con el frontend existente y terminar con un sistema que pueda operar de forma real: autenticación, autorización, multiempresa, planes, pagos, finanzas, indicadores, obligaciones, diagnóstico, simulaciones, marketplace, colaboradores, administración, auditoría, seguridad, observabilidad, rendimiento, backups y despliegue.

No se trata de un roadmap de MVP. Se preserva el orden conceptual de los sprints del SRS, pero se añade el trabajo que un backend de producción requiere.

## Orden de ejecución solicitado

1. Preparación y foundation compartida.
2. **Usuario Empresa** completo, respetando Sprint 1 → Sprint 2 → Sprint 3 → Sprint 4 → Sprint 5 → Sprint 6.
3. **Profesional Colaborador** completo.
4. **Administrador SAFE** completo.
5. Hardening transversal de producción y release final.

El SRS mezclaba tareas administrativas/colaborador dentro de Sprints 2, 3 y 6. Para respetar simultáneamente el orden de sprints y la instrucción de terminar primero Usuario Empresa, esas tareas conservan su etiqueta de sprint/épica original pero se ejecutan en su bloque de perfil posterior.

## Regla de continuidad

**Una fase → baseline por consola → tests nuevos → implementación → regresión completa → QA en navegador cuando corresponda → commit → usuario prueba → STOP.**

El usuario decide si se avanza. El agente no debe encadenar fases por iniciativa propia.

## Cuando el usuario diga `Continúa`

Lee únicamente:

1. `MASTER_PROMPT.md`
2. `STATUS_BOARD.md`
3. `CURRENT_STATE.md`
4. el plan activo en `plans/`
5. su prompt en `prompts/`
6. el código que ese plan cite.

No releas todo el roadmap salvo que haya una inconsistencia real.

## Estado inicial

El primer plan es `BOOT-00_repo_split_and_baseline.md`.
## Mapas de apoyo

Cuando una fase toque integración o seguridad, consultar solo según necesidad:
- `15_FRONTEND_BACKEND_INTEGRATION_MAP.md`
- `20_API_ENDPOINT_BLUEPRINT.md`
- `16_ACCEPTANCE_GATES.md`
- `17_SECURITY_TEST_MATRIX.md`
- `database/PROPOSED_SCHEMA_EVOLUTION.md`
- `18_AGENT_HANDOFF_TEMPLATE.md`
- `19_PRODUCTION_DEFINITION_OF_DONE.md`

