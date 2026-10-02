# COL-S2-04 — Especialidades y credenciales

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 46 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Origin Sprint 2  
**Epic / requerimientos:** E2 / RF-21  
**Dependencias:** COL-S2-03

## Goal

CRUD de especialidades asignadas con principal única y validaciones.

## Superficies conocidas

**Frontend a inspeccionar:** `EspecialidadesEditor`  
**DB/modelo relacionado:** `colaborador_especialidad, especialidad_profesional`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Rules for regulated license requirements by profession

Resuelto para el MVP mediante D52 en `14_DECISIONS_GATES.md`, por la instrucción explícita de decidir sin intervención. Los metadatos privados declarados no acreditan habilitación ni alteran la aprobación administrativa.

## Diseño y registro de ejecución

- Extender `GET/PATCH /api/v1/collaborators/me/profile` como agregado de pantalla: respuesta con asignaciones propias, catálogo activo y metadatos privados de licencia/emisor/presencia de credencial; nunca locators de archivos. PATCH opcional `especialidades` reemplaza el conjunto activo y se guarda atómicamente con los campos existentes.
- Validación server-side: sesión/rol/aprobación vigentes, UUIDs únicos, catálogo activo, exactamente una principal, máximo 50 relaciones, enteros estrictos 0–120 o null, payload anidado estricto y CSRF. Las bajas son lógicas; el índice único parcial de `0022_collaborator_specialties` y el bloqueo por colaborador protegen concurrencia. Una migración con principales duplicadas falla sin reconciliarlas silenciosamente.
- Integrar editor/lecturas/vista previa con IDs y nombres del backend. La edición de licencia/emisor preserva nulos y bloquea pares incompletos; no publica ni acredita esos datos. Los controles de reemplazo de archivos permanecen explícitamente pendientes de COL-S6-12.
- Ruling: continuar en el checkout existente y conservar commits por fase conforme al workflow autorizado; QA manual sigue diferido al cierre global por instrucción del usuario.
- Ruling: usar basetemp local y desactivar cacheprovider para la regresión en este sandbox Windows; el temporal global preexistente tiene ACL denegada. Vitest y Vite build usan API con `configFile:false`, mismos plugins/alias, y proceso de build con `NODE_ENV=production`.
- Verificaciones: baseline completo, RED/GREEN API y UI, DB upgrade/downgrade/reupgrade, concurrencia con sesiones independientes, auth/ownership/CSRF/mass assignment, no-op/auditoría, error sin escritura parcial y regresión integral incluida E2E real.

### Cierre verificado 2026-10-01

- Backend 364 pruebas, check.py 7/7; frontend 139 pruebas/22 archivos, TypeScript/build PASS, ESLint 0 errores/77 advertencias preexistentes; Playwright 35/35 sin omisiones. safe_dev en migración 0022; safe_test reconstruida a head, roundtrip y preflight de duplicados probados.
- Revisión independiente: null/0 y especialidades retiradas corregidos mediante RED/GREEN. Browser real: login, carga propia, catálogo, edición atómica, 503 recuperable, retry 200, refresh, payload inválido 422 sin escritura parcial, vista previa privada y ausencia de errores de página. Activación real también cubierta. El menú de catálogo fuera de viewport se corrigió en SelectContent y pasó con interacción normal.
- Script reproducible `backend/tests/e2e/run_collaborator_browser.py`: crea perfil/aprobación/activación en safe_dev local, credenciales efímeras por entorno, limpieza automática; comprobados 0 usuarios/postulaciones sintéticos restantes.
- Commits de implementación: 48fb99b (backend), d17e2c3 (frontend), d61573c (fixtures/E2E). QA manual queda pendiente al cierre global por instrucción del usuario. La autorización vigente permite continuar con COL-S6-05 y sustituye el STOP de esta plantilla.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [x] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [x] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [x] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
- [x] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio.
- [x] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino.
- [x] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic.
- [x] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs.
- [x] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [x] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica.
- [x] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos.
- [x] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [x] **14. DB disposable check.** Si hubo schema: upgrade limpio, integration suite, downgrade/upgrade cuando sea seguro, inspección de constraint/índice.
- [x] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [x] **16. Browser QA del agente** según el bloque siguiente.
- [x] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [x] **19. Commit único y enfocado.** Mensaje sugerido: `feat(col-s2-04): especialidades y credenciales` (adaptar `fix/test/chore` si corresponde).
- [x] **20. Registrar QA manual diferida.** Continuar con COL-S6-05 por autorizaci?n expl?cita del usuario.

## Tests específicos esperados

- `duplicate specialty`
- `multiple principal`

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
