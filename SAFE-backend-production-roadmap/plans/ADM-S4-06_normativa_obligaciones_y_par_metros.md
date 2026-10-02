# ADM-S4-06 — Normativa, obligaciones y parámetros

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 60 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 4  
**Epic / requerimientos:** E5/E8 / RF-27  
**Dependencias:** ADM-S2-01, UE-S4-08

## Goal

Administrar normas/parámetros con vigencia coherente y trazabilidad.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminParametersScreen`  
**DB/modelo relacionado:** `norma_legal, parametro_normativo, obligacion, regla_obligacion`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE — D59 cerrado

Las reglas y parámetros que afectan cálculos usan versiones fechadas, efectivas solo desde una fecha futura respecto a la fecha de PostgreSQL. El reemplazo cierra la versión activa anterior el día previo (rangos inclusivos), registra ambos cambios en la misma transacción y rechaza solapamientos; instancias generadas conservan sus snapshots y no se recalculan. D02 (revisión por experto de fórmulas tributarias antes de producción) sigue abierto: esta fase no carga tasas ni marca fórmulas como revisadas.

El usuario autorizó expresamente decidir sin intervención humana y diferir su QA manual al cierre global. Ver D59 en `14_DECISIONS_GATES.md`.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** HEAD `aa7c8bf`, árbol limpio. ADM-S2-01 y UE-S4-08 están implementadas por el agente; la QA manual acumulada permanece diferida por instrucción explícita. Se revisaron código, esquema heredado, reglas de obligación y estado.
- [x] **2. Baseline antes de cambiar código.** `backend/check.py` PASS **7/7**, pytest **467/467**, Ruff, formato, mypy 156 archivos, compileall y Alembic current/head `0028_plan_sale_availability`. `PYTEST_ADDOPTS='--basetemp=.pytest-adm-s4-06-baseline-check -p no:cacheprovider'` evita el error previo del cleanup temporal de AppData. Frontend vigente: `build:ci` PASS, Vitest **245/245 en 45 archivos**, ESLint **0 errores/74 warnings**; Playwright producción **33 pasaron/16 omitidos**, tras repetición pasan email y catálogo.
- [x] **3. Capturar comportamiento actual.** `AdminParametersScreen` sirve las cuatro entidades tributarias y auditoría desde `AdminDataContext` semilla; su `upsertEntity` crea auditoría efímera local. Regla/valor ya tienen campos `vigente_desde/hasta`, pero el UNIQUE global en `parametro_normativo.codigo` impide múltiples versiones. `safe_dev` local en 0028 tiene cinco obligaciones y cero normas, reglas, parámetros o instancias; la UI debe dejar de mostrar el seed en el área tributaria.
- [x] **4. Definir contrato mínimo.** GET agregado del catálogo tributario y auditoría; escrituras ADMIN con `ADMIN_ACCESS`, step-up TOTP, CSRF y auditoría transaccional. Normas/obligaciones no se borran; reglas/parámetros efectivos se versionan hacia adelante. D59 fija rangos inclusivos sin retroactividad ni recálculo de instancias. Validación de fórmulas no ejecuta ni reemplaza revisión experta D02.
- [x] **5. Escribir tests que demuestren el comportamiento.** Se agregaron pruebas unitarias de sintaxis segura de fórmulas, integración de autorización/versionado/auditoría API y constraints/downgrade de migración.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** RED confirmado: falta el módulo validador, no existe la ruta del catálogo y `UNIQUE(codigo)` bloquea la segunda versión; se usó pytest con basetemp dentro del workspace.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino. Servicio dedicado valida fórmulas sin ejecutarlas, fechas, referencias y tipos.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Migración `0029_norm_param_versions`; downgrade protegido por preflight de duplicados y roundtrip verificado.
- [x] **9. Implementar endpoint/adapters.** Catálogo agregado y mutaciones bajo `ADMIN_ACCESS`, TOTP step-up, CSRF, validación y auditoría dentro de la transacción.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** El área Tributarios usa catálogo real y conserva mocks de las demás áreas; errores permiten reintentar.
- [x] **11. Tests focalizados por consola.** 15/15 focales; cubren negativos, step-up/CSRF, auditoría, fórmulas, vigencia y concurrencia.
- [x] **12. Regresión backend completa.** `backend/check.py`: 7/7 gates, pytest 482/482; `--fast`: 4/4.
- [x] **13. Regresión frontend completa.** Vitest 251/251 en 46 archivos; `build:ci` PASS; ESLint 0 errores/73 warnings heredados.
- [x] **14. DB disposable check.** Upgrade limpio, downgrade/upgrade, constraint y datos revisados; `safe_dev` quedó en 0029 sin fixtures normativos.
- [x] **15. Revisar seguridad.** Cobertura de acceso anónimo/rol, step-up, CSRF, payload/formula inválida, solapamientos, auditoría y repetición/concurrencia.
- [x] **16. Browser QA del agente** según el bloque siguiente. DevTools MCP no está disponible; fallback Playwright de producción PASS 50/50, incluye retry tras 503, refresh y cero errores de página.
- [x] **17. Revisar `git diff` y `git diff --check`.** Diff revisado; sin debug/secrets, `git diff --check` limpio.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Checkpoint ADM-S4-06, evidencia, QA manual acumulada y ADM-S4-07 como siguiente.
- [x] **19. Commits descriptivos y enfocados.** Migración, backend, frontend/E2E y checkpoint documental se separan para facilitar reversión.
- [x] **20. Marcar `WAITING_USER_QA`.** QA manual de esta fase queda pendiente para el cierre global, según autorización expresa del usuario; continuar el roadmap no se bloquea.

## Tests específicos esperados

- `overlapping validity`
- `invalid formula`
- `audit`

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
