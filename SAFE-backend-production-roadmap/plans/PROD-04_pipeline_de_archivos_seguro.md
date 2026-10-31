# PROD-04 — Pipeline de archivos seguro

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 70 de 86  
**Perfil:** Production / Cross-cutting  
**Sprint de origen:** Post-Sprint hardening  
**Epic / requerimientos:** RNF / Production  
**Dependencias:** COL-S6-01

## Cierre verificado (2026-10-30)

**Estado:** completada por agente, aprobada por revisión independiente y publicada en el commit `ff18c87` de `main`; QA `✅†` permite avanzar por la instrucción explícita del usuario de continuar el roadmap. No representa sesión manual ni aprobación de QA manual.

- **Contrato D08/D50 vigente:** local/test usan storage privado fuera del webroot; staging/production exigen S3 compatible privado y ClamAV mediante INSTREAM. El servidor genera claves aleatorias; no entrega URLs firmadas de upload al cliente. Las lecturas autorizadas sirven archivos como attachment. CV: PDF hasta 10 MiB; credencial: PDF/JPEG/PNG hasta 10 MiB; foto: JPEG/PNG hasta 5 MiB; cuerpo completo hasta 28 MiB. Validación de tipos y tamaños, decode/re-encode de imágenes y escaneo fail-closed permanecen vigentes.
- **Cobertura añadida:** `backend/tests/unit/modules/professional_applications/test_files.py` verifica que una foto PNG con HTML/JavaScript anexado se reserializa sin el payload, conservando formato y dimensiones válidos. `backend/tests/integration/api/test_professional_applications.py` envía el mismo polyglot por el endpoint y comprueba que el escáner y el almacenamiento privado reciben bytes sin ese payload. Se preservan los casos existentes de archivos malformados, límites, infección, fallo del escáner/storage y compensación.
- **Evidencia de regresión aportada:** ambas suites focales PASS; backend `check.py` **7/7**, **557 tests** aprobados, incluidos descargas Admin y matriz de roles de PROD-02. Ruff, formato, mypy, compileall y Alembic PASS; current=head `0031_admin_ops_audit_indexes`. Frontend build, Vitest **386/386**, contrato API y lint PASS (0 errores; 57 warnings existentes).
- **Alcance del cambio:** tests y documentación; sin cambios runtime, esquema/migraciones, endpoints ni UI. Las pruebas nuevas pasan contra la implementación existente de COL-S6-01; son cobertura de regresión, no una afirmación de ciclo rojo/verde ni de implementación nueva. Los pasos genéricos de implementación/migración no aplican.
- **Browser QA:** no aplica una sesión nueva al cambio de tests. Se conserva la evidencia de COL-S6-01: recuperación 503→201, envío multipart con CSRF, persistencia real en PostgreSQL, doble clic/refresh y ausencia de excepciones JS, con scanner/storage en memoria. No ejerció infraestructura real S3/ClamAV.
- **Fuera de esta fase:** despliegue e integración reales del bucket S3 privado y ClamAV en staging/production, y retención legal D11. No se declara verificada la infraestructura productiva de extremo a extremo ni resuelto D11.
- **Revisión:** inspección completa del diff y `git diff --check`; revisión independiente PASS sin hallazgos críticos, importantes ni menores. Commit `ff18c87` en `main`, push a `origin/main` confirmado.
- **QA manual acumulada:** sigue pendiente para el cierre global. Comprobaciones sugeridas sobre un entorno preparado: (1) postular con CV, credencial y foto válidos; (2) refrescar tras éxito y comprobar que no se duplica el envío; (3) adjuntar un archivo inválido o excedido y corregir el error; (4) abrir la descarga como Admin autorizado y comprobar attachment, y denegarla sin autorización; (5) confirmar que el diseño/copy del formulario y las lecturas Admin previas se conservan.

La siguiente fase del roadmap es PROD-05 (71/86).

El procedimiento siguiente queda como referencia del plan original; el alcance y cierre efectivos son los de este bloque y D08/D50.

## Goal

Verificar el pipeline existente de CV/credenciales/fotos: tamaños y tipos exactos, normalización de imágenes, claves aleatorias del servidor, storage privado, escaneo fail-closed y lecturas autorizadas como attachment conforme a D08/D50.

## Superficies conocidas

**Frontend a inspeccionar:** `Postulacion/Profile uploads`  
**DB/modelo relacionado:** `upload metadata + collaborator docs`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

D08/D50 cerradas para storage privado y malware scanning; D11 retención legal permanece abierta fuera de PROD-04. El despliegue e integración reales de S3/ClamAV quedan pendientes y no bloquean esta verificación local del pipeline existente.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [ ] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [ ] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [ ] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [ ] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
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
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(prod-04): pipeline de archivos seguro` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

## Tests específicos esperados

- `malformed/polyglot fixtures safe`
- `authorization download`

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
