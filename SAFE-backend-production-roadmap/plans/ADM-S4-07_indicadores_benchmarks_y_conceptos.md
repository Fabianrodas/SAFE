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
- [ ] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores.
- [ ] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio.
- [ ] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino.
- [ ] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic.
- [ ] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs.
- [ ] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [ ] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica.
- [ ] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos.
- [ ] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [ ] **14. DB disposable check.** Si hubo schema: upgrade limpio, integration suite, downgrade/upgrade cuando sea seguro, inspección de constraint/índice.
- [ ] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [ ] **16. Browser QA del agente** según el bloque siguiente.
- [ ] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [ ] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [ ] **19. Commits descriptivos y enfocados.** Mantener separado el checkpoint, backend, UI/E2E y correcciones.
- [ ] **20. Marcar QA manual pendiente para el cierre global.** El usuario autorizó explícitamente seguir el roadmap sin intervención; no detener la secuencia por QA manual de fase.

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
