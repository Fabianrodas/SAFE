# ADM-S6-11 — Métricas administrativas agregadas

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 65 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E8 / RF-30  
**Dependencias:** ADM-S2-02

## Goal

KPIs agregados sin exponer innecesariamente datos financieros individuales.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminDashboard; adminMetrics.ts`  
**DB/modelo relacionado:** `aggregates across users/company/subscription/marketplace`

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

- [x] **1. Reconstruir contexto.** Git status/log, roadmap, contrato de DB, prompt, estado y superficies leídos; ADM-S2-02 ya estaba implementada.
- [x] **2. Baseline antes de cambiar código.** Frontend 335/335 + build; backend inicial 544/544 y 7/7 puertas.
- [x] **3. Capturar comportamiento actual.** Identificadas las cifras/gráfico sembrados en el dashboard y registrados en el brief antes de reemplazarlos.
- [x] **4. Definir contrato mínimo.** Tipos/respuesta, ADMIN_ACCESS, agregados temporales y estados de carga/error/reintento documentados en `.superpowers/sdd/ADM-S6-11_admin_metrics/`.
- [x] **5. Escribir tests que demuestren el comportamiento.** Backend unit/integration, API authorization/privacy y frontend contract/screen; E2E browser añadido.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** El implementador verificó rojo antes de conectar API y pantalla.
- [x] **7. Implementar dominio/application primero.** Servicio agregado conserva SQL de lectura acotado y ruta fina.
- [x] **8. Implementar persistencia/migración solo si hace falta.** No hizo falta migración.
- [x] **9. Implementar endpoint/adapters.** Endpoint `GET /api/v1/admin/dashboard-metrics` con `ADMIN_ACCESS`, una consulta y salida solo agregada.
- [x] **10. Integrar frontend cuando backend focal estaba verde.** Dashboard usa la API tipada, sin cifras mock para las cuatro tarjetas ni el gráfico.
- [x] **11. Tests focalizados.** Frontend 70/70; backend API 4/4; runner E2E unitario 6/6.
- [x] **12. Regresión backend completa.** `backend/check.py`: 7/7; pytest 549/549; Alembic head/current 0031.
- [x] **13. Regresión frontend completa.** Vitest 339/339; `build:ci` y ESLint focal PASS.
- [x] **14. DB disposable check.** No hubo cambios de schema; E2E con actor/fixtures efímeros en `safe_dev`, limpiados por el runner.
- [x] **15. Revisar seguridad.** 401 anónimo, 403 rol Empresa, ADMIN_ACCESS, respuesta agregada y ausencia de campos privados comprobados.
- [x] **16. Browser QA del agente.** E2E focal 1/1 con API/DB real, respuesta 503 recuperable, 200, 12 meses, recarga, consola/página limpias.
- [x] **17. Revisar `git diff` y `git diff --check`.** Cambios limitados al endpoint, dashboard, E2E y documentación; los checks pasaron.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Se documenta evidencia, limitación del intento ampliado y siguiente fase.
- [x] **19. Commits enfocados y revisados.** Backend `4e39bc1`, frontend `5fe2b8e`; los commits de Browser QA y documentación se completan en el cierre de fase.
- [x] **20. Registrar `WAITING_USER_QA` acumulada.** QA manual continúa pendiente, no aprobada; por autorización expresa de continuar, se abre ADM-S6-12.

## Tests específicos esperados

- `no data period`
- `query budget`
- `privacy fields absent`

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
