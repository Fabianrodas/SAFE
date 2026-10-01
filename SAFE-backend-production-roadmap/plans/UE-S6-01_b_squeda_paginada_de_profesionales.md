# UE-S6-01 — Búsqueda paginada de profesionales

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 37 de 86  
**Perfil:** Usuario Empresa  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-19  
**Dependencias:** UE-S2-03

## Goal

Buscar solo colaboradores aprobados/activos/visibles con filtros seguros y paginación.

## Superficies conocidas

**Frontend a inspeccionar:** `MarketplaceScreen`  
**DB/modelo relacionado:** `colaborador, colaborador_especialidad, servicio_profesional, resena_colaborador`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

No hay gate de producto anticipado. Si durante inspección aparece una contradicción SRS/front/DB que cambie contrato, detenerse y preguntar.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Git status/log, plan/prompt, contrato, pruebas y dependencias aprobadas revisados.
- [x] **2. Baseline antes de cambiar código.** Backend completo y frontend build, lint, Vitest y Playwright ejecutados antes de cambios.
- [x] **3. Capturar comportamiento actual.** Se documentaron catálogo local, resultados ficticios, filtros, destacados, paginación, vacío y perfil anterior.
- [x] **4. Definir contrato mínimo.** Endpoint autenticado Empresa, `MARKETPLACE`, DTO público, errores FastAPI, límites y parámetros server-side.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unit, integración/API, migración, cliente API y browser QA.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Se verificó el 404 previo al endpoint y luego los casos nuevos.
- [x] **7. Implementar dominio/application primero.** Normalización, filtros, acceso y consultas de búsqueda.
- [x] **8. Implementar persistencia/migración.** Semilla segura de especialidades preexistentes; sin profesionales ficticios.
- [x] **9. Implementar endpoint/adapters.** Endpoint, tipos y contratos revisados contra datos reales y respuestas sensibles excluidas.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** `MarketplaceScreen` consume API y deja de filtrar el catálogo ficticio local.
- [x] **11. Tests focalizados por consola.** API/unit 5/5 y E2E focal 2/2 PASS.
- [x] **12. Regresión backend completa.** 290/290 PASS.
- [x] **13. Regresión frontend completa.** Vitest 91/91, build PASS, ESLint 0 errores/77 avisos y Playwright 22/22.
- [x] **14. DB disposable check.** Upgrade limpio, suite de migraciones 13/13 y downgrade/upgrade PASS.
- [x] **15. Revisar seguridad.** Sesión/rol/entitlement, cuenta no verificada, perfiles no publicables, inyección literal y privacidad probados.
- [x] **16. Browser QA del agente.** Playwright headless completado; fallback documentado por indisponibilidad de Chrome DevTools MCP.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin whitespace inválido ni artefactos de aplicación.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Decisión D42, resultados, estado y siguiente fase registrados.
- [x] **19. Commit único y enfocado.** `feat(ue-s6-01): búsqueda paginada de profesionales`.
- [x] **20. QA manual acumulado pendiente del cierre final.** Por instrucción explícita del usuario, continuar con el roadmap sin interrumpir para esperar intervención.

## Tests específicos esperados

- `filter combinations`
- `hidden/suspended professional`
- `bounded page size`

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
