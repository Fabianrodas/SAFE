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
- [x] **19. Commits enfocados.** Por instruccion del usuario, implementacion/UI y cobertura browser quedaron en commits descriptivos separados; la documentacion se guarda en otro commit.
- [x] **20. Dejar QA manual pendiente y continuar.** La instrucción vigente autoriza avanzar el roadmap sin intervención; no declarar aprobación manual ni detenerse en `WAITING_USER_QA`.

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

### Resultado del browser QA - 2026-10-02

- Chrome DevTools MCP no esta disponible; se utilizo Playwright headless con build de produccion y API real.
- **13/13** pruebas del runner focal pasaron: flujo ADMIN MFA y regresion de perfil, activacion, dashboard, servicios, disponibilidad, solicitudes, respuestas y notificaciones del colaborador.
- El flujo ADMIN comprobo ingreso sin MFA limitado a Configuracion, rechazo API `ADMIN_MFA_REQUIRED`, setup y activacion TOTP, re-login con desafio TOTP, permiso `ADMIN_ACCESS`, ruta admin permitida, MFA activa sin control para desactivarla y cero errores de pagina.
- El primer recorrido detecto pantalla en blanco por falta de `PortalDataProvider` para el perfil ADMIN. Se corrigio y la repeticion paso completa. El runner confirmo cleanup de fixtures.

## Verificacion final del agente - 2026-10-02

- Backend `check.py`: **7/7 gates**, pytest **443/443**, Ruff check/formato, mypy, compileall y Alembic heads/current en `0027_admin_step_up`.
- Frontend: Vitest **220/220** (42 archivos), ESLint **0 errores / 77 warnings ya existentes**, `build:ci` PASS. El bundle minificado principal mantiene el aviso conocido de tamano (~1,280 kB).
- DB local `safe_dev`: upgrade completado a `0027_admin_step_up`; suite de migraciones cubre seed y downgrade/upgrade.
- `git diff --check` ejecutado antes de cerrar; QA manual acumulada sigue pendiente para el cierre global.

## Addendum de revision de codigo - 2026-10-02

- **Hallazgos corregidos:** el login TOTP de ADMIN fija `admin_step_up_at`; ADMIN sin MFA queda restringido a `/auth/me`, logout y su enrolamiento en todas las APIs protegidas por sesion; la pagina de permiso denegado ofrece cerrar sesion; la migracion falla de forma segura si ya existe `ADMIN_ACCESS` y no adopta ni modifica filas ajenas.
- **Regresion de contrato:** el test de rol de colaborador ahora usa `EMPRESA` (no ADMIN sin MFA), preservando la distincion entre el gate de MFA y la autorizacion por rol. Su cleanup elimina pago/suscripcion antes del usuario.
- **TDD/revision:** las pruebas nuevas fueron observadas en rojo antes de produccion; despues pasan los cuatro casos focales (`test_admin_without_mfa_can_only_reach_own_enrollment_flow`, `test_admin_totp_login_starts_a_five_minute_session_step_up_window`, `test_admin_step_up_migration_preserves_preexisting_permission_on_conflict`, `test_profile_requires_session_and_collaborator_role`).
- **Verificacion final fresca:** backend `check.py` **7/7 gates**, **445/445 tests**; frontend Vitest **221/221 / 42 archivos**, ESLint **0 errores / 77 warnings existentes**, `build:ci` PASS con warning conocido del chunk de ~1,280 kB; Playwright de produccion/API real **13/13**. `git diff --check` PASS y fixtures E2E limpiados.
- Chrome DevTools MCP no disponible; se uso Playwright headless como fallback. QA manual del usuario continua pendiente. Siguiente paso seguro: abrir ADM-S2-02.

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
- commits enfocados que separan feature, cobertura y checkpoint documental;
- ningún TODO/TBD de implementación escondido dentro de la fase.
