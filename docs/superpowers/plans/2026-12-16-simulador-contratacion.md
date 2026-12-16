# Simulador de contratación: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Ejecución nativa en esta sesión (Dylan pidió empezar).

**Goal:** Costo laboral de Ecuador mes a mes, con desglose por rubros y calendario de pagos.

**Architecture:** Módulo puro en `simulations/`; `execution.py` expone sus totales como variables reservadas de las fórmulas y guarda el detalle en JSON. El frontend dibuja el detalle si existe.

**Tech Stack:** FastAPI, PostgreSQL/Alembic, React, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-simulador-contratacion-design.md`

## Global Constraints

- Tasas: patronal 11,15 %, IECE/SECAP 1 %, personal 9,45 %, fondos 8,33 %, utilidades 15 %.
- Meses a simular: 12–36. El SBU de 2027 no se carga.
- Montos en centavos con redondeo acumulado: pagos + queda por pagar = costo total = suma de rubros, exacto.
- Simulaciones guardadas sin detalle se ven como antes. Commits locales, sin push.

## Review Focus

- Antigüedad previa de 12 meses o más: fondos desde el mes 1.
- Sin ingreso adicional: no hay mes de recuperación ni utilidades.
- Opción 0/1 con decimales (0,5): error de campo, no cálculo.
- Empresa sin provincia o con tilde distinta: Sierra estimada y aviso.
- Periodo que termina antes de abril o agosto: lo generado queda por pagar.

### Task 1: Cálculo puro
- Create `backend/app/modules/simulations/contratacion.py`: `EntradaContratacion`, `calcular_contratacion(entrada) -> dict`, `region_decimo_cuarto(provincia) -> tuple[str, bool]`
- Test `backend/tests/unit/modules/test_contratacion.py`
- [ ] Pruebas (valores de control y Review Focus) → fallan → implementar → pasan → commit

### Task 2: Persistencia y API
- Create `contratacion_schemas.py`, migración `0059_hiring_monthly_detail.py` (columna `detalle_mensual_snapshot`, cinco variables, fórmulas reservadas, reversión)
- Modify `execution.py`, `parameters.py`, `admin/simulation_catalog.py` (bloquea editar fórmulas reservadas), `api/v1/simulations.py`, `exports/`
- [ ] Pruebas de integración → fallan → implementar → pasan → commit

### Task 3: Pantalla
- Create `opciones.ts`, `DesgloseRubros.tsx`, `CalendarioPagos.tsx`; modify `SimuladorScreen`, `ResultadosSimulacion`, `sugerencias`, `ayudas-campos`
- [ ] Regenerar tipos → pruebas → implementar → pasan → lint, build, e2e y revisión visual → commit
