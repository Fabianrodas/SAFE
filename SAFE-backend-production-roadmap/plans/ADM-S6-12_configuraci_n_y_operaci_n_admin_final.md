# ADM-S6-12 — Configuración y operación admin final

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 66 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E8  
**Dependencias:** ADM-S6-10

## Goal

Conectar configuración de admin y cerrar permisos/UX del portal.

## Superficies conocidas

**Frontend a inspeccionar:** `AdminSettings; AdminEditAccount`  
**DB/modelo relacionado:** `usuario, preferencia_usuario, permissions`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

Any system-wide settings not represented in DB require decision, not generic JSON dump

**Estado al 2026-10-23:** `CLOSED_FOR_MVP_REVISABLE` por decisión explícita del usuario (D60). Esta fase conecta solo la cuenta propia del administrador mediante APIs existentes: perfil, contraseña, MFA y preferencias personales. Los controles globales de seguridad, SMTP, recordatorios y datos operativos permanecen como solo lectura; no se agregan modelos, migraciones ni endpoints genéricos para esos valores. El checkpoint de `CURRENT_STATE.md` conserva la historia del gate.

No continuar más allá del punto que dependa de una decisión abierta.

## Tareas de implementación y revisión

### Task 1 — Perfil propio del administrador

Reemplazar el guardado en memoria de `AdminEditAccountScreen` con `updateAccount` sobre `/api/v1/account`, sincronizar `AuthContext`, exigir contraseña actual solo cuando se cambia correo y cerrar la sesión si el correo queda pendiente de verificación. Cubrir carga inicial, validación, éxito, errores y sesión/email actualizados con pruebas focales. No modificar la pantalla de cuenta de otros roles.

### Task 2 — Seguridad, preferencias y ajustes globales de solo lectura

En `AdminSettingsScreen`, mostrar datos del administrador autenticado; mantener enrolamiento/MFA con la API actual; conectar cambio de contraseña y preferencias personales (correo/notificaciones, recordatorios tributarios, contacto/suscripción, frecuencia y modo guiado) a las APIs existentes con estados de carga, error/reintento y confirmación. Retirar mutaciones contra `AdminDataContext`; reemplazar controles globales de contraseña/sesión, SMTP/recordatorios globales y versión/licencia/servicios por información explícitamente de solo lectura/no disponible. Mantener comunicaciones/plantillas como referencia no editable. Cubrir éxito, rechazo recuperable y persistencia tras recarga en pruebas de frontend y Browser QA.

Cada tarea debe pasar pruebas focales y revisión independiente antes de comenzar la siguiente. Los commits de tareas deben limitarse a sus archivos; el cierre de fase actualizará la documentación de roadmap y conservará la QA manual acumulada como pendiente.

### Task 3 — Browser QA con backend y persistencia real

Agregar un spec Playwright focal y una opción selectiva al runner E2E existente. Usar un administrador temporal con MFA en `safe_dev`; verificar login en dos pasos, lectura y actualización del perfil propio, preferencia personal con fallo temporal → reintento real → recarga persistida, rechazo recuperable y cambio exitoso de contraseña, y ausencia de controles globales editables. Capturar endpoints/statuses; los errores de consola derivados de respuestas negativas deliberadas deben coincidir exactamente con la lista esperada y no puede haber errores de página ni otros errores de consola. Confirmar limpieza de fixtures. No modificar la arquitectura de backend ni las rutas productivas del runner fuera de la opción focal.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Revisados Git, roadmap, estado, APIs existentes, pantallas y pruebas.
- [x] **2. Baseline antes de cambiar código.** Backend completo y frontend se verificaron en el HEAD base; al cierre se repitieron frontend completo, build focal y lint.
- [x] **3. Capturar comportamiento actual.** Se identificó el guardado en memoria de perfil/preferencias y los controles globales sin persistencia.
- [x] **4. Definir contrato mínimo.** Se reutilizaron `/api/v1/account`, `/account/password/change`, `/account/preferences` y `/account/mfa/*`; sin contrato nuevo.
- [x] **5. Escribir tests que demuestren el comportamiento.** Cobertura focal frontend, runner y navegador.
- [x] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Red-green registrado en los reportes de tarea.
- [x] **7–9. Backend, persistencia y endpoint:** no aplican; la decisión D60 y el inventario confirmaron APIs existentes y alcance sin cambios backend/esquema.
- [x] **10. Integrar frontend.** Se conectaron únicamente las pantallas Admin del alcance aprobado.
- [x] **11. Tests focalizados.** Frontend, runner y Browser QA productivo; casos negativos y reintento cubiertos.
- [x] **12. Regresión backend completa.** Baseline completo verde; no hubo cambios productivos de backend. El test del runner pasa 7/7.
- [x] **13. Regresión frontend completa.** Vitest 354/354, build de producción PASS y ESLint focal PASS.
- [x] **14. DB disposable check.** No aplica: sin cambios de esquema; Browser QA usó safe_dev y limpió fixtures.
- [x] **15. Revisar seguridad.** Se verificaron ownership de cuenta propia, MFA obligatorio y rechazo de contraseña incorrecta; las APIs existentes conservan sus controles.
- [x] **16. Browser QA del agente.** Producción local sobre backend/DB real, 1/1 PASS; evidencia en el reporte de Task 3.
- [x] **17. Revisar diff y `git diff --check`.** Cambios aislados, sin secretos ni fixtures residuales.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Evidencia, commits, D60 y QA pendiente registrados.
- [x] **19. Commits enfocados.** Un commit por tarea/reparación revisada; documentación se guarda por separado.
- [x] **20. Marcar agente completado y User QA pendiente.** La QA manual no se marca aprobada. El usuario ya autorizó continuar el roadmap; por ello se puede iniciar PROD-01.

## Tests específicos esperados

- `permission matrix`
- `account security`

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
