# ADM-S6-09 — Tutoriales, comunicaciones y plantillas

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 63 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E8 / RF-28  
**Dependencias:** ADM-S2-01

## Goal

Integrar CRUD de tutoriales con PostgreSQL y cerrar D04 de forma segura para comunicaciones/plantillas.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminTutorials; AdminContent; EmailTemplateDialog`  
**DB/modelo relacionado:** `video_tutorial + D04`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D04 CLOSED_FOR_MVP_REVISABLE: no persistir/publicar comunicaciones ni plantillas en esta fase. Mantenerlas como referencia de solo lectura mientras D07 y PROD-09/10 no ofrezcan entrega confiable; reabrir con contrato de producto/retención/audiencias aprobado.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Se revisaron Git, SRS, D04/D07/D08, esquema `video_tutorial`, consumidores Empresa/Colaborador, Admin UI y dependencias. QA manual acumulada se difiere al cierre global por instruccion del usuario.
- [x] **2. Baseline antes de cambiar codigo.** Backend previo: 7/7 gates, pytest 514/514; frontend Vitest 259/259, build PASS, lint 0 errores/73 avisos y Playwright 16/16.
- [x] **3. Capturar comportamiento actual.** Admin usaba semilla en memoria; el dropzone guardaba un `blob:` sin subirlo; Company/Colaborador leian tutoriales publicados y no existia CRUD Admin.
- [x] **4. Definir contrato minimo.** D04 cerrado `CLOSED_FOR_MVP_REVISABLE`; tutoriales sobre `video_tutorial`, lectura `ADMIN_ACCESS`, escritura con step-up+CSRF, auditoria atomica, fechas/actor server-owned, URL HTTPS publica y audiencia `TODOS` en Company/Colaborador.
- [x] **5. Escribir tests que demuestren el comportamiento.** Cobertura unitaria de schemas/URL y API integration de autorizacion, CRUD, CSRF, TOTP, transaccion, auditoria, modulo y audiencia.
- [x] **6. Ejecutar tests nuevos y comprobar RED.** Los tests de URL privada abreviada, hexadecimal, host codificado y canonicalizacion IDNA fallaron antes de endurecer el validador y pasaron despues.
- [x] **7. Implementar dominio/application primero.** Servicios de tutoriales en `modules/admin/tutorials.py` y schemas estrictos en `tutorial_schemas.py`.
- [x] **8. Implementar persistencia/migracion solo si aplica.** No se requirio migracion; la tabla existente cubre el contrato.
- [x] **9. Implementar endpoint/adapters.** GET/lista/detalle y CRUD con permisos, step-up+CSRF y auditoria dentro de la misma transaccion.
- [x] **10. Integrar frontend despues del backend focal.** API real en AdminTutorials; AdminContent permanece read-only; Company/Colaborador reciben audiencia `TODOS`.
- [x] **11. Tests focalizados.** **27/27** pruebas backend; pruebas focales API/UI incluidas en la regresion frontend.
- [x] **12. Regresion backend completa.** **537/537** tests; `check.py --fast` **4/4** puertas.
- [x] **13. Regresion frontend completa.** Vitest **265/265**, 48 archivos; `build:ci` PASS; ESLint 0 errores/71 avisos.
- [x] **14. DB disposable check.** Sin cambios de schema; el runner E2E uso solo `safe_dev`, confirmo base local y limpio sus fixtures. Alembic permanece en 0030.
- [x] **15. Revisar seguridad.** Auth anonima/rol, ADMIN_ACCESS, step-up/CSRF, campos extra, URLs no publicas, ownership server-side y auditoria cubiertos.
- [x] **16. Browser QA del agente.** Playwright de produccion **17/17**; recuperacion 503, escritura y refresh, rechazo preflight y D04 read-only; sin page/console errors en el spec nuevo.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin whitespace errors ni secretos/datos temporales.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Evidencia y QA manual pendiente registradas.
- [x] **19. Commits enfocados y descriptivos.** Backend, frontend/E2E y checkpoint documental por separado.
- [x] **20. Crear punto seguro y continuar.** La QA manual queda pendiente para el cierre global; seguir en ADM-S6-10 por autorizacion explicita del usuario.

## Resultados registrados

- E2E tuvo dos corridas fallidas por precondiciones incorrectas del spec; ambos defectos se corrigieron. Dos corridas integrales posteriores terminaron 17/17, incluida la cobertura de host IDNA privado.
- El test de `payment_methods` tenia una asercion probabilistica que encontraba un CVC dentro de UUIDs aleatorios; se cambio a comprobaciones exactas de campos sensibles.
- La auditoria elimina query y fragmento de las URLs solo en snapshots almacenados/devueltos; se verifico tanto API como JSONB despues de las tres operaciones. `safe_dev` no recibio migracion y las fixtures E2E fueron limpiadas por el runner.
- User QA permanece pendiente para el cierre global y no bloquea la siguiente fase, por instruccion del usuario.

## Tests específicos esperados

- CRUD de tutoriales: permiso ADMIN, step-up + CSRF, campos extra, módulo inexistente, enlaces inseguros, auditoría, publicación y borrado.
- Audiencia publicada: `TODOS` aparece en Empresa y Colaborador; borradores/ocultos y otras audiencias no se filtran.
- D04: comunicaciones y plantillas son solo lectura y no exponen controles que sugieran persistencia/publicación/envío.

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

El usuario prueba. Por instrucción expresa, esta QA manual se acumula para el cierre global del roadmap; no bloquea las siguientes fases.

## Definition of Done

- feature respaldada por tests automáticos;
- regresión previa verde;
- autorización server-side verificada;
- DB consistente/transaccional;
- frontend integrado solo en alcance;
- browser QA del agente completada si aplica;
- usuario pendiente/aprobado según board;
- documentación/state actualizados;
- commits enfocados y descriptivos;
- ningún TODO/TBD de implementación escondido dentro de la fase.

> Al concluir esta fase, registrar el commit/checkpoint, dejar `User QA` pendiente y continuar con la siguiente fase del roadmap sin esperar intervención humana, según autorización explícita del usuario.
