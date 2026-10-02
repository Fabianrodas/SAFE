# COL-S3-11 — Tutoriales y configuración colaborador

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 53 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Origin Sprint 3  
**Epic / requerimientos:** E8 / RF-24,04  
**Dependencias:** COL-S2-03, UE-S3-05

## Goal

Integrar tutoriales por audiencia y configuración de cuenta sin duplicar auth logic.

## Superficies conocidas

**Frontend a inspeccionar:** `CollaboratorTutorials; settings`  
**DB/modelo relacionado:** `video_tutorial, preferencia_usuario`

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

- [x] **1. Reconstruir contexto.** Plan, Git y fuentes revisados; dependencias completadas por agente. La QA manual acumulada continúa pendiente para el cierre global según autorización explícita del usuario.
- [x] **2. Baseline antes de cambiar código.** Backend `check.py` 7/7 y pytest 432; Vitest 195; ESLint sin errores; build y Playwright 43/43 PASS en el checkpoint anterior.
- [x] **3. Capturar comportamiento actual.** El catálogo Colaborador usa datos estáticos; preferencias genéricas, cambio de contraseña y MFA simulan éxito local. Exportación y baja no están integradas y corresponden a PROD-13.
- [x] **4. Definir contrato mínimo.** `GET /api/v1/collaborators/me/tutorials`, basado en sesión y perfil aprobado, devuelve publicaciones de audiencia COLABORADOR/TODOS, máximo 200; ajustes reutilizan los endpoints de cuenta existentes.
- [x] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores. Test de contrato backend, cliente API y componentes: 2/2 focales backend y 68/68 focales frontend antes del ajuste; luego 12/12 para configuraci?n.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio. RED/GREEN registrado para el rechazo de contrase?a: antes faltaba role=alert; despu?s 12/12 pruebas del componente pasan.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino. Cat?logo de tutoriales aislado en capa de m?dulo; la pantalla conserva UI com?n y consume respuesta del servidor.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic. No se requiere migraci?n; contratos existentes de cuenta y cat?logo son suficientes.
- [x] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs. Endpoint privado valida sesi?n, rol/perfil activo aprobado y audiencia; no filtra campos internos ni URL vac?a.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius. Tutoriales y ajustes del colaborador integrados con sus APIs; privacidad no implementada queda diferida expl?citamente a PROD-13.
- [x] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica. Backend focal 2/2; configuraci?n 12/12 y cobertura API/tutorial/settings 68/68.
- [x] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos. check.py repetido: 7/7 gates, pytest 434/434, Ruff, format, mypy 145 archivos, compileall y Alembic PASS.
- [x] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando. Vitest 207/207 en 36 archivos; ESLint 0 errores/77 avisos; build:ci PASS durante Playwright.
- [x] **14. DB disposable check.** Si hubo schema: upgrade limpio, integration suite, downgrade/upgrade cuando sea seguro, inspección de constraint/índice. Sin cambio de esquema; bases siguen en Alembic 0026_col_notif_prefs y suite de integraci?n aprobada.
- [x] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes. Tests verifican sesi?n, rol, perfil, publicaci?n, aislamiento de audiencia, tope 200 y protecci?n de MFA/password.
- [x] **16. Browser QA del agente** según el bloque siguiente. Playwright headless de producci?n con API real: 44/44; incluye MFA real, cambio de modo, error password y cleanup de fixtures.
- [x] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase. Revisi?n independiente sin hallazgos; git diff --check PASS; no se detectan artefactos o secretos agregados.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción. CURRENT_STATE, STATUS_BOARD y mapa de integraci?n actualizados; QA manual se conserva como pendiente global.
- [x] **19. Commits descriptivos y enfocados.** Se separaron backend, integraci?n frontend y browser QA por instrucci?n expl?cita del usuario.
- [x] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase. QA manual queda pendiente del usuario para el cierre global. La instrucci?n expl?cita vigente autoriza continuar el roadmap sin detenerse en esta fase.

## Tests específicos esperados

- `audience isolation`
- `account changes`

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
