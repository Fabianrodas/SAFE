# ADM-S2-01 — Admin authorization y step-up security

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 55 de 86  
**Perfil:** Administrador  
**Sprint de origen:** Origin Sprint 2  
**Epic / requerimientos:** E2/E8  
**Dependencias:** UE-S1-05

## Goal

Conectar rol ADMIN con permisos server-side y controles reforzados.

## Superficies conocidas

**Frontend a inspeccionar:** `Admin routes/RoleRoute`  
**DB/modelo relacionado:** `rol, permiso, rol_permiso, usuario`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE - RESUELTO

D13 y D57: MFA TOTP obligatorio para obtener permisos ADMIN; ADMIN sin MFA queda limitado al enrolamiento propio. Cada permiso se consulta server-side en cada request. Las operaciones sensibles requieren step-up TOTP vinculado a la sesión por 5 minutos; 5 fallos bloquean esa sesión 15 minutos. MFA ADMIN no se puede desactivar por el endpoint común. TOTP es la capacidad MVP actual y WebAuthn/passkeys queda como gate explícito antes de privilegios en producción.

## Contrato de autorización

- `require_admin_permission(code, step_up=False)` exige sesión vigente, rol ADMIN activo, MFA habilitado y permiso `rol_permiso` activo; deniega por defecto.
- `GET /api/v1/admin/me/authorization` expone solo el conjunto efectivo de permisos de la propia sesión ADMIN con MFA.
- `POST /api/v1/admin/step-up` verifica TOTP de un solo uso y asocia el momento a la sesión actual. Los endpoints futuros de escritura deben declarar permisos específicos y `step_up=True` cuando cambien seguridad, cuentas o datos globales.
- Cuenta ADMIN sin MFA puede consultar `/auth/me`, salir y usar exclusivamente setup/enable MFA; no obtiene permisos ADMIN. La ruta UI se fuerza a configuración segura.
- No se introduce un bypass de recuperación MFA. La restauración de un factor perdido debe revocar sesiones y quedar sujeta al proceso operativo/auditoría de producción.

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
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(adm-s2-01): admin authorization y step-up security` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Dejar QA manual pendiente y continuar.** La instrucción vigente autoriza avanzar el roadmap sin intervención; no declarar aprobación manual ni detenerse en `WAITING_USER_QA`.

## Tests específicos esperados

- `non-admin direct URL/API`
- `ADMIN` sin MFA: enrolamiento propio disponible, permisos ADMIN negados en API y rutas
- `permission denial` por código requerido ausente/inactivo y refresco dinámico por request
- `session step-up`: login MFA, step-up reciente/vencido, TOTP replay y lockout tras 5 intentos
- intento directo de desactivar MFA desde una cuenta ADMIN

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
