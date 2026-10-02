# ADM-S3-05 — Planes, módulos, límites y permisos

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 59 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 3 / E8 partial  
**Epic / requerimientos:** E3/E8 / RF-26  
**Dependencias:** ADM-S2-01, UE-S3-01

## Goal

Hacer Admin UI real para plan config con impacto controlado a suscripciones vigentes.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminPlansScreen`  
**DB/modelo relacionado:** `plan, modulo, plan_modulo, plan_limite, rol_permiso`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Price/change effective-date policy if impacting current subscribers

No continuar más allá del punto que dependa de una decisión abierta.

## Contrato ADM-S3-05

- `GET /api/v1/admin/plans`: `{items, modules}`. Cada plan lleva identidad, terminos, `activo`, `disponible_venta`, modulos, los cuatro limites, usuarios con historial, suscripciones protegidas y pagos pendientes. No incluye datos personales de suscriptores.
- `POST /api/v1/admin/plans` crea un plan y sus modulos/limites como un solo agregado. `PUT /api/v1/admin/plans/{plan_id}` reemplaza el agregado completo con validacion y bloqueo D58. `DELETE /api/v1/admin/plans/{plan_id}` exige ausencia de historial y nunca elimina ESENCIAL.
- `GET /api/v1/admin/roles/permissions` lee roles y permisos activos de `rol`, `rol_permiso` y `permiso`; solo lectura.
- Lecturas exigen sesion ADMIN/MFA y `ADMIN_ACCESS`. Mutaciones exigen tambien step-up TOTP reciente y CSRF. Cada INSERT/UPDATE/DELETE de plan registra auditoria before/after en la misma transaccion.
- `codigo` se normaliza a mayusculas; moneda USD; limits debe contener exactamente EMPRESAS, SIMULACIONES_MENSUALES, CONTACTOS_MENSUALES e INFORMES_MENSUALES con enteros no negativos; modules solo admite catalogo activo.
- D58: mientras haya suscripcion vigente que use el plan, cambio programado hacia el plan, o pago pendiente que lo referencie, no se cambian codigo/precio/moneda/trial/soporte/auto-renew/activo/modulos/limites. Nombre/descripcion/orden/disponible_venta siguen editables. Ocultar venta conserva entitlements, renovaciones y cambios ya programados; nuevos catalogos, trials y cambios exigen disponible_venta.

## Procedimiento paso a paso


- [x] **1. Reconstruir contexto.** Revisados estado, plan, fuentes y dependencias; la QA manual anterior sigue pendiente y el usuario autorizo continuar. D58 se resolvio verificando entitlements y renovacion reales.
- [x] **2. Baseline antes de cambiar codigo.** Backend `check.py` PASS, 458/458 y 7/7. Frontend `build:ci` PASS; ESLint 0 errores/75 avisos; Vitest 43/43 archivos, 233/233 con 2 workers y timeout 15 s. La corrida default paralela dio timeouts; el archivo de login paso aislado y la suite controlada completa paso. `npm run build` fallo dos veces al cargar vite.config.ts por acceso denegado del sandbox a ../../..; `build:ci` valido TypeScript y bundle de produccion sin esa carga. Alembic actual/head 0027.
- [x] **3. Capturar comportamiento actual.** AdminPlansScreen usa AdminDataContext semilla para planes/modulos; permisos se hardcodean; el formulario incluye CONTACTOS_MARKETPLACE, rechazado por la constraint DB. Entitlements/renovacion toman precio/modulos/limites actuales; disponible_venta no existe.
- [x] **4. Definir contrato minimo.** API agregada de planes y catalogo de modulos; GET de permisos DB read-only por rol; POST/PUT/DELETE con ADMIN_ACCESS + step-up + CSRF; before/after transaccional. Ver Contrato ADM-S3-05.
- [x] **5. Escribir tests que demuestren el comportamiento.** Ocho casos de integración API cubren acceso/roles, step-up/CSRF, CRUD/auditoría, límites/módulos, vigencia de suscripciones, renovación, pruebas nuevas y cambios programados; un caso DB cubre upgrade/downgrade seguro. Ruff y formato pasan.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** RED confirmado: 9/9 fallan antes de implementar; las 8 API reciben 404 por rutas ausentes y la migración no encuentra `plan.disponible_venta`. Los errores de limpieza por columna ausente son consecuencia de la migración no implementada.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino. `modules/admin/plans.py` valida el agregado, serializa cambios por fila, protege D58 y registra snapshots auditados en la transacción.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Migración `0028_plan_sale_availability`: columna aditiva con default `true`; downgrade rechaza ocultar planes activos y el ciclo upgrade/downgrade/upgrade disposable pasa.
- [x] **9. Implementar endpoint/adapters.** API ADMIN para catálogo CRUD y permisos por DB; step-up + CSRF en mutaciones, errores estables para límites/módulos/código/uso y commit único por UOW. Trials, catálogo público, cambios y checkout coordinan disponibilidad/bloqueo de plan.
- [ ] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [x] **11. Tests focalizados por consola.** 8/8 pruebas `test_admin_plans.py` pasan; incluyen autorización, step-up, CSRF, auditoría CRUD, límites/módulos, vigencia, trial, pago pendiente, plan creado y renovaciones.
- [x] **12. Regresión backend completa.** `pytest`: 467 passed. `check.py --fast`: 4/4 puertas (Ruff, formato, mypy y compileall). `alembic heads` confirma `0028_plan_sale_availability`; DB disposable verifica upgrade/downgrade.
- [ ] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [x] **14. DB disposable check.** Upgrade limpio en la suite; downgrade protegido ante plan oculto; downgrade+upgrade repetido al restaurar flags; 467 pruebas usan migración head 0028.
- [ ] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [ ] **16. Browser QA del agente** según el bloque siguiente.
- [ ] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [ ] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(adm-s3-05): planes, módulos, límites y permisos` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

## Tests específicos esperados

- `invalid limits`
- `audit old/new`
- `existing subscription safety`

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
