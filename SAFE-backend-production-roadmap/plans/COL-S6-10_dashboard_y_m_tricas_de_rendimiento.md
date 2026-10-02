# COL-S6-10 — Dashboard y métricas de rendimiento

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 52 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7  
**Dependencias:** COL-S6-08

## Goal

Mover KPIs de calculo.ts al backend como agregados auditables/eficientes.

## Superficies conocidas

**Frontend a inspeccionar:** `CollaboratorDashboard; calculo.ts`  
**DB/modelo relacionado:** `cita, solicitud_contacto, resena_colaborador`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Metric definitions must match current UI/SRS; ask if changing semantics

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Git status/log, prompt y fuentes revisadas; dependencias COL-S6-08/09 terminadas por agente. QA manual acumulada sigue pendiente al cierre global por instrucción explícita del usuario.
- [x] **2. Baseline antes de cambiar código.** Backend `check.py` con pytest, Ruff, formato, mypy, compileall y Alembic; frontend tests, lint y build ejecutados durante la fase.
- [x] **3. Capturar comportamiento actual.** `calculo.ts` preserva las definiciones actuales de métricas; disponibilidad continúa usando el perfil propio.
- [x] **4. Definir contrato mínimo.** `GET /api/v1/collaborators/me/dashboard`; identidad tomada de sesión y respuesta agregada privada.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unitarios, integración DB/API, contrato del cliente, hook, pantalla y Playwright.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** La primera ejecución focal RED falló por la implementación ausente; pasó tras añadirla.
- [x] **7. Implementar dominio/application primero** como agregado de dashboard del colaborador.
- [x] **8. Implementar persistencia/migración.** No se necesitó cambio de esquema; agregación SQL acotada sobre tablas existentes.
- [x] **9. Implementar endpoint/adapters.** Rol y perfil propios, límites de periodo local IANA, respuesta tipada y teaser sin datos privados.
- [x] **10. Integrar frontend.** KPIs, solicitudes recientes y métricas cargan desde API con estados de carga/error/reintento; disponibilidad sigue derivando del perfil propio.
- [x] **11. Tests focalizados por consola.** Pruebas de dashboard y aislamiento entre colaboradores verdes.
- [x] **12. Regresión backend completa.** `check.py`: 7/7 puertas, 432 pruebas.
- [x] **13. Regresión frontend completa.** Vitest 195/195, ESLint 0 errores (77 avisos existentes), `build:ci` PASS.
- [x] **14. DB disposable check.** Sin schema nuevo; Alembic head/current verificados en `0026_col_notif_prefs`.
- [x] **15. Revisar seguridad.** Autenticación/rol, ownership y aislamiento de solicitudes, citas y reseñas de otros colaboradores.
- [x] **16. Browser QA del agente.** Playwright de producción focal 12/12 y recorrido integral de la app 43/43; Chrome DevTools MCP no disponible, fallback documentado.
- [x] **17. Revisar `git diff` y `git diff --check`.** Revisión independiente sin hallazgos críticos/importantes; se corrigió la fecha UTC de la solicitud reciente para usar la zona horaria del perfil y se repitió la suite frontend y Playwright integral.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Checkpoint, pruebas, QA manual pendiente y siguiente fase documentados.
- [x] **19. Commits enfocados.** `cc92da1`, `9cbf7db`, `97fb454`, `56b0b26`, `90db9d1` y checkpoint documental separado.
- [x] **20. Cerrar seguro y continuar roadmap.** El usuario autorizó continuar sin intervención humana; QA manual se mantiene pendiente para el cierre global y no se representa como aceptación manual. Siguiente fase COL-S3-11.

## Tests específicos esperados

- `monthly boundaries`
- `no data`
- `query budget`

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
