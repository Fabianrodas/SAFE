# ADM-S5-08 — Escenarios y reglas de diagnóstico

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 62 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 5  
**Epic / requerimientos:** E6/E8 / RF-27  
**Dependencias:** ADM-S4-07, UE-S5-03

## Goal

Administrar escenarios/variables/resultados y reglas versionadas.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminParameters if applicable`  
**DB/modelo relacionado:** `escenario_simulacion, variable_escenario, resultado_escenario`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D15 publish state

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Git sincronizado; plan/prompt, D15, dependencias, SQL, endpoints de simulación y Admin actual revisados. QA manual acumulado queda diferido al cierre global por instrucción del usuario.
- [x] **2. Baseline antes de cambiar código.** Backend `check.py` 7/7 y pytest 499/499 usando basetemp en workspace; frontend Vitest 255/255, lint 0 errores/73 warnings existentes y `build:ci` PASS.
- [x] **3. Capturar comportamiento actual.** Admin guarda escenarios/variables/resultados en estado de semilla local; catálogo y ejecución de empresa ya son DB-backed. El snapshot de simulación conserva fórmula/hash, pero aún no conserva revisión explícita.
- [x] **4. Definir contrato mínimo.** Catálogo agregado Admin, ADMIN+step-up+CSRF, schemas estrictos, auditoría atómica, publicación derivada por D15 y revisión de fórmula server-owned, copiada a cada resultado histórico.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unitarios de compilador/schemas, integración CRUD/auth/errores/auditoría y snapshots/export; también migración reversible.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** La primera pasada roja detectó endpoints/columnas ausentes; las regresiones completas posteriores detectaron y actualizaron el conteo de constraints y el contrato del runner.
- [x] **7. Implementar dominio/application primero** con compilación segura y reglas de publicación derivadas.
- [x] **8. Implementar persistencia/migración** `0030_simulation_rule_versions`, preservando la semilla con revisión inicial `1`.
- [x] **9. Implementar endpoint/adapters.** Catálogo y CRUD Admin con validación, permisos, límites, errores y auditoría transaccional.
- [x] **10. Integrar frontend solo cuando el backend focal estuvo verde.** Se conectó el área Simulador a PostgreSQL y se omitió fallback de semilla en error.
- [x] **11. Tests focalizados por consola.** 32 tests focales de simulación/migración/export y el test de planificación del runner pasan.
- [x] **12. Regresión backend completa.** `backend/check.py`: 7/7 puertas; pytest 514/514.
- [x] **13. Regresión frontend completa.** Vitest 259/259; build PASS; lint 0 errores/73 avisos heredados.
- [x] **14. DB disposable check.** Upgrade limpio, downgrade a 0029 y upgrade a head pasan; `safe_dev` queda actualizado a `0030_simulation_rule_versions`.
- [x] **15. Revisar seguridad.** Cobertura de ADMIN/step-up/CSRF, payload sensible, reglas inválidas, códigos/parentales, atomicidad, auditoría e historial inmutable.
- [x] **16. Browser QA del agente.** Playwright headless sobre preview de producción 16/16; se probó catálogo DB, recuperación 503, refresh, MFA y regresiones de portal. Chrome DevTools MCP no está disponible; fallback Playwright registrado.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin errores de whitespace ni archivos temporales/secretos de prueba.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** QA manual acumulado queda pendiente para el cierre global.
- [x] **19. Commits descriptivos por capa y checkpoint.** Se separan backend, frontend/Playwright y documentación según solicitud del usuario.
- [x] **20. Dejar checkpoint seguro.** QA manual permanece pendiente; la instrucción explícita del usuario autoriza continuar inmediatamente con ADM-S6-09 en vez de detener el roadmap.

## Tests específicos esperados

- `cannot publish invalid config`
- `history preserved`

### Negativos estándar

- endpoint sin autenticación si requiere sesión;
- role incorrecto;
- ID de otra empresa/usuario/colaborador;
- campos extra sensibles en payload;
- estado repetido/inválido;
- límites de tamaño/paginación si aplica;
- error externo no deja commit parcial si aplica.

## Browser QA del agente — obligatorio

Usar Chrome DevTools MCP sobre un entorno local/staging desechable:

1. abrir la ruta principal de la fase;
2. esperar a que la app termine su carga dinámica;
3. inspeccionar snapshot/DOM accesible;
4. ejecutar happy path;
5. ejecutar al menos un error path;
6. revisar Network: endpoints esperados, códigos, ausencia de requests duplicadas anómalas;
7. revisar Console: ningún error nuevo;
8. refrescar y repetir el estado crítico;
9. probar URL directa/protegida cuando aplique;
10. guardar en CURRENT_STATE qué se verificó.

Si Chrome DevTools MCP no está disponible, declarar el bloqueo o usar Playwright headless solo como fallback aprobado/documentado.

## QA manual del usuario

Al terminar, el agente debe entregar entre 3 y 10 pasos concretos para que el usuario pruebe **esta fase**, incluyendo al menos:

1. happy path principal;
2. refresh/deep link si hay UI;
3. un error visible y recuperable;
4. una regresión de la funcionalidad inmediatamente anterior;
5. confirmar que diseño/copy existente no cambió sin requerimiento.

El usuario prueba. Si reporta un problema, la fase continúa abierta.

## Definition of Done

- feature respaldada por tests automáticos;
- regresión previa verde;
- autorización server-side verificada;
- DB consistente/transaccional;
- frontend integrado solo en alcance;
- browser QA del agente completada si aplica;
- usuario pendiente/aprobado según board;
- documentación/state actualizados;
- un commit enfocado;
- ningún TODO/TBD de implementación escondido dentro de la fase.
