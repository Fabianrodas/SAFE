# COL-S6-12 — Perfil público final y privacy review

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 54 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-19,21  
**Dependencias:** COL-S2-04, COL-S6-05, COL-S6-06

## Goal

Asegurar que vista pública y marketplace exponen solo campos aprobados; revisar CV/credencial flags.

## Superficies conocidas

**Frontend a inspeccionar:** `VistaPreviaPerfil; marketplace shared component`  
**DB/modelo relacionado:** `colaborador + derived reviews/services`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE - RESUELTO

D44 fija los campos públicos: CV solo con `cv_visible=true`; licencia, emisor y archivos de credencial nunca se publican. D56 concreta que foto pública solo acepta URL absoluta HTTPS y omite locators internos. No requiere cambios de esquema.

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
- [x] **19. Commits locales enfocados y descriptivos.** Separar backend, frontend, E2E y documentación conforme a la instrucción del usuario.
- [x] **20. Registrar QA manual pendiente y continuar.** La instrucción explícita vigente autoriza continuar el roadmap sin intervención; no declarar QA manual aprobada ni detenerse en `WAITING_USER_QA`.

## Tests específicos esperados

- `privacy snapshot`
- `suspended hidden`
- `no sensitive upload URL leakage`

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
- usuario QA manual pendiente según board; autorización vigente permite continuar el roadmap;
- documentación/state actualizados;
- commits locales descriptivos;
- ningún TODO/TBD de implementación escondido dentro de la fase.

## Cierre COL-S6-12 - 2026-10-02

- **Ruling:** además del CV, la ficha solo serializa foto de perfil si es URL HTTPS absoluta con host y sin userinfo. Las rutas relativas y `private-asset://` se omiten porque D50 define storage privado y no hay consentimiento separado para publicar un locator; se mantiene la URL HTTPS explícita como formato de foto pública. Las URLs heredadas HTTP dejan de mostrarse hasta migración. No hay cambios de esquema.
- **RED-GREEN:** la integración primero reprodujo la fuga del locator relativo de CV; tras el filtro, el mismo archivo pasó. Revisor independiente encontró luego el caso equivalente en foto; una aserción adicional falló con `applications/private-photo-object-key`, se añadió el filtro compartido de HTTPS y el archivo focal pasó 3/3.
- **Backend completo final:** `backend/.venv/Scripts/python.exe check.py` con `PYTEST_ADDOPTS="--basetemp=.pytest-tmp-col-s612-final2 -p no:cacheprovider"`: 7/7 puertas; pytest 434/434; Ruff check/formato, mypy 145 módulos, compileall y Alembic heads/current PASS. El head sigue `0026_col_notif_prefs`.
- **Frontend:** Vitest 211/211 en 38 archivos; ESLint 0 errores / 77 advertencias preexistentes; `npm run build:ci` PASS. Bundle principal 1,278.44 kB / 330.71 kB gzip; Vite mantiene el aviso conocido >500 kB.
- **Browser QA final:** `python -m tests.e2e.run_collaborator_browser --all --production`: 44/44 Playwright, API real, fixtures desechables limpiados. La prueba Marketplace cubre URL HTTPS pública, locator privado, recarga y retorno a URL pública. Chrome DevTools MCP no disponible; fallback Playwright conforme al procedimiento.
- **Revisión independiente:** un primer pase detectó locator de foto; después de corregirlo, un segundo pase no reportó hallazgos. `git diff --check` ejecutado al preparar el commit.
- **Ruling:** el paso 20 original decía `WAITING_USER_QA` + STOP. Se adapta por la instrucción explícita vigente de continuar sin intervención humana: QA manual se mantiene pendiente, pero no bloquea ADM-S2-01. No se presenta la autorización como aprobación visual/manual.
- **QA manual pendiente:** 1) abrir ficha Empresa de perfil con CV HTTPS público; 2) confirmar que CV privado/invisible no muestra URL; 3) verificar foto HTTPS y que ruta relativa no aparece en Network/DOM; 4) confirmar ausencia de licencia, emisor, credencial y locators privados; 5) comprobar perfil suspendido/no visible como 404/no listado; 6) revisar preview, refresh y copy existente.
- **Commits locales:** `1fa6328` backend; `29ed97b` frontend/unit tests; `a064366` E2E. Documentación en commit separado. No se hizo push.
