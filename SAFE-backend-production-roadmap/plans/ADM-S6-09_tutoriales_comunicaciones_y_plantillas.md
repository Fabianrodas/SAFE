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

- [x] **1. Reconstruir contexto.** HEAD `aa26749`, árbol limpio, dependencias ADM-S2-01/ADM-S5-08 terminadas por automatización; QA manual acumulado se difiere según instrucción del usuario. Se revisaron plan, SRS, D04/D07/D08, schema `video_tutorial`, consumidor Empresa/Colaborador y Admin UI.
- [x] **2. Baseline antes de cambiar código.** Se reutiliza el baseline reproducible del HEAD previo: backend `check.py` 7/7, pytest 514/514; frontend Vitest 259/259, build PASS, lint 0 errores/73 avisos heredados y Playwright producción 16/16. `safe_dev` sigue en 0030 y tutoriales=0.
- [x] **3. Capturar comportamiento actual.** Admin Tutoriales y Admin Contenido solo modifican semilla en memoria; el file dropzone persiste `blob:` sin subir el archivo; Company/Colaborador tienen GET DB de tutoriales publicados con scope de audiencia. No existe CRUD Admin ni consumidor productivo de comunicaciones/plantillas.
- [x] **4. Definir contrato mínimo.** D04 queda `CLOSED_FOR_MVP_REVISABLE`: comunicaciones/plantillas solo lectura, sin persistencia/renderizado/envío. Tutoriales usan `video_tutorial`, ADMIN_ACCESS para lectura, step-up+CSRF en mutaciones, auditoría atómica, `published_at` server-owned, módulos PostgreSQL, URL HTTPS directa (sin uploads hasta PROD-04), sin métricas de vistas ficticias; `TODOS` aplica a Empresa y Colaborador.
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
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(adm-s6-09): tutoriales, comunicaciones y plantillas` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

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
