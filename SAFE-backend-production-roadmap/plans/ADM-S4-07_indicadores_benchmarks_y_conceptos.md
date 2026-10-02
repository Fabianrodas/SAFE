# ADM-S4-07 — Indicadores, benchmarks y conceptos

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 61 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 4  
**Epic / requerimientos:** E4/E8 / RF-27  
**Dependencias:** ADM-S4-06, UE-S4-04

## Goal

Administrar fórmulas/config sin permitir publicar fórmula inválida.

## Superficies conocidas

**Frontend a inspeccionar:** `parameter admin extensions`  
**DB/modelo relacionado:** `indicador, benchmark_indicador, concepto_financiero, magnitud_derivada`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

No hay gate de producto anticipado en esta fase. D38 documenta la gramática financiera existente; su texto de división por cero se corrige para reflejar implementación y prueba (`None`/no disponible). No se modifica la semántica de runtime en esta fase. D39 deja los umbrales de semáforo en `indicador`, distintos de percentiles; D40 exige fuente y muestra positiva para benchmarks y prohíbe promover los ejemplos sin procedencia de la semilla. No se reemplaza el catálogo de cálculo de Empresa ni se altera `semilla.json`.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** HEAD `d215e29`, árbol limpio y publicado. Plan/prompt, master prompt, board/state, SRS/reconciliación, decisiones, esquema y superficies existentes revisados. Dependencias de implementación listas; QA manual diferida al cierre global por instrucción expresa.
- [x] **2. Baseline antes de cambiar código.** `backend/check.py` PASS 7/7, pytest 482/482, Ruff/formato/mypy 159 archivos/compileall y Alembic current/head 0029. Frontend Vitest 251/251 en 46 archivos, `build:ci` PASS, ESLint 0 errores/73 warnings heredados. E2E producción del checkpoint previo 50/50.
- [x] **3. Capturar comportamiento actual.** El área Indicadores lee/guarda por seed local; los otros módulos (Tributarios, Simulador y Otros catálogos) están separados y no se reemplazan. No hay API Admin para seis entidades financieras; los checks de `formula_validada` vienen del cliente. Las tablas SQL ya existen con auditoría, constraints y campos necesarios; los benchmarks de seed carecen de procedencia.
- [x] **4. Definir contrato mínimo.** `GET` agregado de entidades/referencias/auditoría; escrituras tipadas, IDs/referencias server-side, `ADMIN_ACCESS` + step-up TOTP + CSRF, transacción con before/after. El servidor compila fórmula con parser seguro existente y no acepta `formula_validada` del cliente; umbrales coherentes según dirección; benchmark con P10≤P25≤P50≤P75≤P90, fuente no vacía, muestra positiva y vigencia coherente.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unitarias de schemas/parser, integración transaccional/API con permisos, CSRF, auditoría, referencias y validaciones; Vitest para carga/error/reintento/mutaciones y Playwright de catálogo persistido.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** TDD RED confirmado para versión decimal de magnitud y límite JSON de validación. El pase final también detectó mocks sin el catálogo financiero en cuatro pruebas Tributarias; se agregó respuesta mock compartida y los cuatro quedaron verdes. Los tests de puerto ocupado y fórmula activa heredada inválida quedaron RED antes de sus guards y GREEN después.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; parser financiero seguro compartido, schemas estrictos y validaciones server-side en módulo admin.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Las seis tablas/constraints/auditorías existentes cubren el contrato; no hubo cambio de esquema y `safe_dev` conserva `0029_norm_param_versions`.
- [x] **9. Implementar endpoint/adapters.** Catálogo agregado y CRUD por entidad, referencias verificadas, fórmula compilada y `formula_validada` server-owned, step-up ADMIN + CSRF y auditoría atómica.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** El área Indicadores usa PostgreSQL, muestra error y reintento sin fallback de semilla; crea/edita con step-up y payload permitido.
- [x] **11. Tests focalizados por consola.** API, dominio y parser; Vitest del panel 7/7; test runner Playwright 5/5; negativas de contrato, fórmula, percentiles y timeout de API.
- [x] **12. Regresión backend completa.** `backend/check.py` PASS 7/7; pytest final 499/499; Ruff, formato, mypy (161 archivos), compileall y Alembic heads/current PASS.
- [x] **13. Regresión frontend completa.** Vitest 255/255 en 46 archivos, `build:ci` PASS, ESLint 0 errores/73 warnings heredados; Playwright producción 51/51.
- [x] **14. DB disposable check.** Suite de migraciones/reconstrucción/downgrade-upgrade pasa en `safe_test`; no se agregó migración. `safe_dev` está en head y el runner limpia los fixtures E2E.
- [x] **15. Revisar seguridad.** Pruebas de sesión/rol ADMIN, step-up TOTP, CSRF, campos extra/server-owned, referencias inválidas, fórmulas no permitidas, coherencia de umbrales/percentiles y auditoría/rollback.
- [x] **16. Browser QA del agente** con Playwright headless de producción: carga 503/reintento contra API real, persistencia tras refresh, rutas admin con MFA, y 51 escenarios del producto. DevTools MCP no estaba disponible. Primera corrida chocó con el puerto 18000 ocupado; se identificó que reutilizaba otro server, se añadió rechazo preventivo y la corrida aislada final pasó 51/51 en 18183/15183.
- [x] **17. Revisar `git diff` y `git diff --check`.** Verificación final antes de commits; archivos temporales/build ignorados y no incluidos.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Registrar pruebas, browser QA, D15, commits y continuación ADM-S5-08.
- [x] **19. Commits descriptivos y enfocados.** Separar backend, UI/E2E/harness y checkpoint documental según instrucción del usuario.
- [x] **20. Marcar QA manual pendiente para el cierre global.** El usuario autorizó explícitamente seguir el roadmap sin intervención; ADM-S4-07 queda automatizado y manual QA continúa pendiente.

## Tests específicos esperados

- `compile before publish`
- `benchmark percentile constraints`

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
- commits enfocados y reversibles;
- ningún TODO/TBD de implementación escondido dentro de la fase.

## Resultado y checkpoint - 2026-10-02

- Sin migración; catálogo financiero admin conectado a las entidades existentes y protegido con ADMIN_ACCESS, step-up, CSRF, referencias server-side, compilación segura y auditoría transaccional. No se promueven benchmarks sin fuente/muestra válida ni se modifica el cálculo financiero de Empresa.
- Backend final: `backend/check.py` 7/7 puertas y pytest 499/499; safe_dev y safe_test en `0029_norm_param_versions`. La primera corrida integral tuvo tres fallos no reproducidos (deadlocks/locks y columna ausente en login); casos afectados pasaron aislados y tres regresiones integrales posteriores pasaron (497/497, 498/498 y 499/499). La corrida final es la evidencia de cierre.
- El guard de dependencias falla de forma segura (409) cuando encuentra una fórmula activa que no puede parsear; evita desactivar una referencia sin poder verificar si está usada. Test unitario RED/GREEN dedicado.
- Frontend final: Vitest 255/255 en 46 archivos; ESLint 0 errores/73 warnings existentes; build de producción exitoso con warning existente de chunk principal de 1,284 kB. Playwright de producción 51/51 con API real; sink de correo y fixtures temporales eliminados por el runner.
- Salvaguarda agregada al runner: falla rápido si el puerto API/preview está ocupado, evitando dar por sano un proceso local ajeno. Test RED/GREEN incluido.
- Commits descriptivos: `4a21e8b` backend/API/tests; `ca5c584` frontend/API/Playwright; `bc869b5` estabilización del test UI. El checkpoint documental se registra por separado. `origin/main` se intentará actualizar si la red está disponible.
- QA manual permanece pendiente hasta el cierre global; ADM-S5-08 es la siguiente fase autorizada (62/86), con D15 cerrado en `14_DECISIONS_GATES.md`.
