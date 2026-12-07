# Plan de correcciones de SAFE

**Objetivo.** Resolver los hallazgos de la auditoría y dejar a Empresa, Colaborador y Administración con flujos verificables, datos consistentes y resultados que una MIPYME pueda usar para decidir.

**Base auditada.** `main` en `9d74241`, revisión del 2 de diciembre de 2026. Se registraron 118 vistas y estados de la interfaz (16 públicos, 42 de Empresa, 15 de Colaborador y 45 de Administración). El frontend obtuvo 564 pruebas aprobadas. En PostgreSQL 18.4, el backend obtuvo 713 aprobadas y 22 fallos. En bases independientes, 17 de esos fallos pasaron y cinco persistieron. La auditoría de negocio usó cuentas ficticias, buzón local y cobros simulados. Las pruebas tributarias de borde usaron reglas ficticias separadas del catálogo distribuido.

**Arquitectura.** React, TypeScript y Vite consumen la API FastAPI. PostgreSQL, Alembic y las transacciones del backend resguardan los estados que deben persistir. Se conserva el historial de cierres, reglas, pagos y acciones administrativas. El orden prioriza pruebas confiables, integridad de datos, cobros y vencimientos antes de agregar funciones de caja.


**Estado previo a la integración de A, B y C (2026-12-05, commit `b4208a5`).** `SAFE-01` a `SAFE-15` están implementados y verificados según la bitácora; no se reabren salvo regresión. `SAFE-16` ya tiene implementados sus cambios funcionales y evidencia focalizada, pero sigue abierto solo por las verificaciones indicadas abajo. El rediseño del perfil de Administración está terminado y ya no es trabajo pendiente. Quedan `SAFE-17` a `SAFE-29`; su asignación, dependencias y reglas de integración están en «Reparto paralelo».

**Integración de B y C (2026-12-07).** Se incorporan `095f18da` (Persona B) y `99cad3ce` (Persona C) sobre el trabajo de Persona A que ya estaba en `main`. La integración pasó 51 pruebas de backend en `safe_test` (caja, avisos, auditoría, migraciones e inventario de rutas) y las 723 pruebas de frontend. También pasaron mypy, la comprobación de OpenAPI y el build. Ruff y formato pasaron al excluir el script local sin seguimiento `backend/scripts/create_local_qa_admin.py`. Las casillas de cada paso indican las verificaciones y decisiones que siguen abiertas.

## Cómo ejecutar y retomar el plan

1. Lee esta página en `main` y sincroniza tu rama con el remoto antes de empezar. Revisa `git status --short --branch` y `git log -10 --oneline`. Al reanudar, evita repetir cambios que otra persona ya integró. Si un hallazgo se resolvió antes de llegar a su paso, reproduce el criterio de aceptación y registra el commit que contiene la solución.
2. Trabaja en la persona y los pasos asignados en «Reparto paralelo». Empieza por un paso sin dependencias pendientes, coordina los contratos antes de cruzar dominios y respeta el orden indicado dentro de tu frente. Si falta un servicio externo, registra el bloqueo y su alcance; puedes avanzar en trabajo independiente dejando claro qué falta para cerrar.
3. Añade una regresión para el fallo o registra un caso manual reproducible cuando la prueba automatizada existente ya ejerce el contrato. Ejecuta el caso antes y después del cambio. Usa una base desechable para cada batería que escribe datos o cambia migraciones. En la UI, prueba desde la ruta de entrada habitual y recarga después de guardar.
4. Cierra cada paso con un commit en español que incluya el código, las pruebas y la actualización de su casilla y del registro de avance en este archivo. Usa el identificador como tráiler, por ejemplo `SAFE-Plan: SAFE-03`. Si hay que pausar dentro de un paso, guarda el trabajo coherente en la rama de trabajo, deja su casilla pendiente y escribe el siguiente archivo, acción y prueba concretos. Conserva los commits de otras personas.
5. Para encontrar los commits de un paso, usa `git log --all --oneline --grep="SAFE-Plan: SAFE-03"`. El identificador se mantiene al hacer cherry-pick. El registro puede identificar un commit previo por su SHA. Para el commit que actualiza la misma línea basta el tráiler, que evita una referencia circular.

### Estado y bitácora

Las casillas reflejan el estado actual: una casilla marcada significa que todos los criterios de esa sección se verificaron y quedó evidencia; conserva el historial aunque cambie el estado. Usa `En curso`, `Bloqueado` o `Verificado` en la bitácora. Añade una fila por cambio de estado y deja visibles las anteriores. Si un componente local termina mientras un servicio externo sigue pendiente, conserva ambos estados por separado.

| Fecha | Paso y estado | Evidencia o referencia Git | Para continuar |
|---|---|---|---|
| 2026-12-02 | Plan registrado | Base de la auditoría `9d74241` | Empezar `SAFE-01`. |
| 2026-12-04 | `SAFE-01` · Verificado | `safe_test`: 737 pruebas aprobadas; 30 focales; recorrido API autenticado de reseñas; Ruff limpio; `SAFE-Plan: SAFE-01` | Iniciar `SAFE-02`. |
| 2026-12-04 | `SAFE-02` · Verificado | `safe_test`: 41 pruebas; frontend: 565 pruebas, 4 E2E financieros, build, lint y OpenAPI; Ruff limpio; `SAFE-Plan: SAFE-02` | Iniciar `SAFE-03`. |
| 2026-12-04 | `SAFE-03` · Verificado | `safe_test`: 62 pruebas; frontend: 570 pruebas, 13 E2E Marketplace, TypeScript, lint, build y OpenAPI; Ruff limpio; `SAFE-Plan: SAFE-03` | Iniciar `SAFE-04`. |
| 2026-12-04 | `SAFE-04` · Verificado | `safe_test`: 79 pruebas de Marketplace y colaborador, 19 de migración; E2E de cancelación y reprogramación: 1 aprobado; auditoría de navegador: 20 invariantes sin errores; frontend: 581 pruebas, build, lint y OpenAPI; Ruff limpio; `SAFE-Plan: SAFE-04` | Iniciar `SAFE-05`. |
| 2026-12-04 | `SAFE-05` · Verificado | `safe_test`: 39 pruebas API de Marketplace; frontend: 582 pruebas, TypeScript y lint; Playwright Marketplace: 14 aprobadas; auditoría E2E: 20 invariantes, 0 errores ni advertencias; `python check.py`: 755 pruebas backend y 7 controles aprobados; `SAFE-Plan: SAFE-05` | Iniciar `SAFE-06`. |
| 2026-12-04 | `SAFE-06` · Verificado | `safe_test`: 762 pruebas backend y 7 controles aprobados; Alembic en 0043. Frontend: 588 pruebas, TypeScript, lint, OpenAPI y build aprobados; Playwright financiero: 6 aprobadas. Se verificó la migración de cierres incompletos y la limpieza de la base al terminar pruebas; `SAFE-Plan: SAFE-06`. | Iniciar `SAFE-07`. |
| 2026-12-04 | `SAFE-07` · Verificado | `safe_test`: 763 pruebas backend y 7 controles aprobados; Alembic en 0043. Frontend: 590 pruebas, TypeScript, lint, OpenAPI y build aprobados; Playwright de historial: 1 aprobado; `SAFE-Plan: SAFE-07`. | Iniciar `SAFE-08`. |
| 2026-12-04 | `SAFE-08` · Verificado | `safe_test`: 768 pruebas backend, 19 pruebas de migración y 9 integraciones financieras aprobadas; Ruff, formato, mypy, compileall y Alembic en `0044_calculation_status`. Frontend: TypeScript, lint, OpenAPI, build, 596 pruebas y 1 E2E aprobadas en el checkpoint del paso; `SAFE-Plan: SAFE-08`. | Iniciar `SAFE-09`. |
| 2026-12-04 | `SAFE-09` · En curso | Iniciado desde `3ee0d75`; inspección del catálogo, su publicación, cálculo, historial y vistas. | Validar contratos y agregar regresiones antes de cambiar la implementación. |
| 2026-12-04 | `SAFE-09` · Verificado | Backend `safe_test`: 774 pruebas, 7/7 controles; frontend: TypeScript, lint, OpenAPI, build y 601 pruebas; E2E de indicador sectorial 1 aprobado; `SAFE-Plan: SAFE-09`, commit `b7b92f5`. | Iniciar `SAFE-10`. |
| 2026-12-04 | `SAFE-10` · Verificado | Frontend: 614 pruebas, TypeScript, lint, OpenAPI y build; onboarding Playwright 1 aprobado; backend `safe_test`: 774 pruebas; `SAFE-Plan: SAFE-10`, commit `3957bcb`. | Iniciar `SAFE-11`. |
| 2026-12-04 | `SAFE-11` · Verificado | En `safe_test`: 18 integraciones de registro, catálogos y edición más upgrade/downgrade de `0046` con una empresa previa (19/19). Registro real de interfaz en escritorio y móvil: 2/2; TypeScript, lint y Vitest 639/639. Se corrigió el downgrade de restricciones con nombres heredados. `SAFE-Plan: SAFE-11`. | Iniciar `SAFE-12`. |
| 2026-12-04 | `SAFE-12` · Verificado | En `safe_test`: cinco integraciones administrativas y una migración `0047` con regla heredada (6/6); conserva fórmula y vigencia al bajar/subir, y bloquea downgrade con revisión pendiente. E2E de revisión/publicación 1/1; frontend 639 pruebas. `SAFE-Plan: SAFE-12`. | Iniciar `SAFE-13`. |
| 2026-12-04 | `SAFE-13` · Verificado | Ejecución integrada SAFE-13/14 en `safe_test`: generación, aplicabilidad, recordatorios, reconciliación y migraciones `0047/0048` con datos heredados, 9/9; backend 43 pruebas unitarias y `check.py --fast` 4/4. Frontend: 639 pruebas, TypeScript, lint, OpenAPI y build; dashboard y obligaciones Playwright 13/13. Se corrigió el ID de revisión `0049` para el límite de Alembic. `SAFE-Plan: SAFE-13`. | Iniciar `SAFE-14`. |
| 2026-12-04 | `SAFE-14` · Verificado | Backend `check.py --fast` 4/4; integración SAFE-13/14 en `safe_test`, 9/9; frontend 639 pruebas, TypeScript, lint, OpenAPI y build; Playwright dashboard/obligaciones 13/13. Se probaron periodos distintos con el mismo vencimiento, conciliación de perfil, auditoría, idempotencia y desactivación del recordatorio retirado. `SAFE-Plan: SAFE-14`. | Iniciar `SAFE-15`. |
| 2026-12-04 | `SAFE-15` · Verificado | En `safe_test`: backend `check.py` 7/7 y 869 pruebas; migraciones/integridad 20/20, regresiones de dashboard y limpieza demo 6/6. Frontend: Vitest 643, TypeScript, lint, OpenAPI y build; Playwright de obligaciones 10/10. Se validaron montos con y sin trazabilidad, estimaciones, periodo y recordatorios. `SAFE-Plan: SAFE-15`. | Iniciar `SAFE-16`. |
| 2026-12-05 | `SAFE-16` · Implementación completa; verificación pendiente | Cambios funcionales guardados en `main` (`SAFE-Plan: SAFE-16`): snapshots/vigencia de parámetros laborales, SBU 2026, fondos de reserva desde mes 13, validación de entradas/fórmulas, resultados y exportación/historial paginado. En `safe_test`: 9 pruebas focalizadas backend/migración; E2E simulador 1/1 (20 invariantes, cero errores/avisos); frontend focalizado 29/29; TypeScript, lint, OpenAPI y build aprobados en la ejecución registrada. No cierra toda la fase. | C repite TypeScript, lint y pruebas frontend en un entorno que complete la ejecución; ejecuta `backend/check.py` en `safe_test` y registra resultados. La suite frontend total anterior se interrumpió sin salida; no usar `safe_dev`. |
| 2026-12-05 | Rediseño del perfil de Administración · Completado | El usuario confirma que el rediseño ya se realizó. No queda trabajo pendiente de rediseño; las correcciones administrativas nuevas están delimitadas en SAFE-23–26. | No reabrir el rediseño; validar solo SAFE-23–26 y la regresión SAFE-29. |
| 2026-12-06 | `SAFE-20` · En curso (Persona B) | Rama `codex/safe-b-avisos-admin-servicios` desde `f03efc5`. Backend: eventos de solicitud/cita a Empresa y Colaborador con destino, cursor y contador sin leer; 4 regresiones nuevas (`test_safe20_notifications.py`) y 85 de notificaciones/Marketplace aprobadas en `safe_test`. Frontend: panel con «Abrir» y «Marcar leída» separados, destino conservado al estar leído, «Cargar avisos anteriores», contador del servidor; Vitest 677, TypeScript, lint y `api:check` aprobados. `SAFE-Plan: SAFE-20` | Falta: recorrido E2E de los tres perfiles (cita, obligación, postulación), eventos de postulación (A, SAFE-18) y eventos administrativos reales. Ver «Contrato de eventos de aviso». |
| 2026-12-06 | `SAFE-20` · En curso (E2E de cita verificado) | `safe_test`, cuentas ficticias: `python -m tests.e2e.run_collaborator_browser --spec e2e/marketplace-request-lifecycle.spec.ts` con `SAFE_DATABASE_URL` apuntando a `SAFE_TEST_DATABASE_URL` → 1 aprobada (47 s), auditoría de 20 invariantes sin errores ni advertencias, fixtures eliminados. Cubre en navegador: la empresa cancela → el colaborador abre el aviso desde la campana; propuesta de horario → aviso; aceptación → aviso a la empresa; cancelación de cita → aviso, leído/abierto/contador y cursor sin repetidos. Obligación: el destino `/app/obligaciones/{id}` se verifica en `test_notifications.py` (API). La campana de Empresa ahora recarga al abrirse. `SAFE-Plan: SAFE-20` | Ver «Traspaso de la Persona B» para lo que falta y cómo continuar. |
| 2026-12-06 | `SAFE-16` · Verificado | Rama `codex/safe-c-plan-admin-caja`. Backend `check.py` en `safe_test`: 899 pruebas, 2 avisos; Ruff, formato, mypy, compileall, pytest y Alembic (heads/current), 7/7 puertas verdes. Se hizo reversible `0051_simulation_parameters`: restaura fórmulas/variables y el seed si no hay snapshots; bloquea downgrade tras guardar trazabilidad. Migraciones/integridad y reset demo reconocen 0051/0052; el inventario incluye la ruta pública de contacto. Frontend ya verificado en esta rama: 694 pruebas, TypeScript, lint, OpenAPI y build. `SAFE-Plan: SAFE-16`. | Iniciar SAFE-27; SAFE-28 depende de la configuración real de proveedores y SAFE-29 de los demás pasos. |
| 2026-12-06 | `SAFE-21` · Verificado | `safe_test`: 19 pruebas API de catálogo, entitlements, prueba, suscripción previa, cancelación, expiración, checkout, renovación y métodos de pago aprobadas. Frontend: 689 pruebas, TypeScript, lint focalizado sin avisos, OpenAPI y build aprobados. Se alinean Mi plan, Configuración, historial, administración, cambio de plan y métodos de pago para estados simulado, real, sin suscripción y error; una respuesta de sesión anterior no reemplaza la cuenta actual. `SAFE-Plan: SAFE-21`. | Iniciar `SAFE-23`. |
| 2026-12-06 | `SAFE-23` · Verificado | Catálogo maestro persistente con MFA/CSRF, auditoría, código inmutable, conflictos ante referencias/revisiones obsoletas y lecturas de Empresa/Marketplace después de recargar. Integración `test_admin_master_catalog.py`: 1 aprobada en `safe_test`; pantalla: 20 pruebas; frontend: 692 pruebas, TypeScript, OpenAPI y build aprobados; Ruff focalizado limpio. Mypy focalizado sigue señalando dos errores preexistentes fuera del módulo nuevo (`professional_applications/lifecycle.py` y `admin.py`). `SAFE-Plan: SAFE-23`. | Iniciar `SAFE-24`; SAFE-16 sigue abierto. |
| 2026-12-06 | `SAFE-24` · Verificado | `safe_test`: 14 integraciones de métricas y planes; cohorte sintética de 10 cuentas Empresa (2 pagos reales, 1 prueba, 1 simulada), ventana de 30 días y destino de cambio de plan; frontend: 694 pruebas, TypeScript, OpenAPI, build y lint focalizado aprobados; Ruff focalizado limpio. El dashboard reporta pagos confirmados por mes, convierte sobre la misma cohorte elegible y separa prueba/simulación; planes cuentan cuentas únicas, vigentes, prueba, programadas e historial, filtran disponibilidad efectiva y conservan centavos. `SAFE-Plan: SAFE-24`. | SAFE-16 cerrado; SAFE-27 ya puede iniciar. |
| 2026-12-06 | Persona B · traspaso inicial antes de corregir los hallazgos | Rama local y remota `codex/safe-b-avisos-admin-servicios`, basada en `origin/main=038c909`. Incluye commits `097168f`, `b07af59`, `04c7dc7`, `8ad5ee9`, `66358d0`, `e02f025`, merge de `main` y commits de traspaso `6496b40`/`258c98a`. El branch está publicado y el worktree temporal se retira tras verificar la copia remota. Vitest 687/687, TypeScript, OpenAPI, build y seis E2E en `safe_test` pasaron antes de la revisión, pero el revisor encontró fallas importantes que esas pruebas no cubren. | Desde el checkout original en `C:\Users\Asus Vivobook\Desktop\SAFE`, continuar con `git switch codex/safe-b-avisos-admin-servicios`. Preservar `.claude/`, que está sin seguimiento y pertenece al usuario. SAFE-20, SAFE-25 y SAFE-26 siguen abiertos; SAFE-28 solo queda documentado. No fusionar a `main` hasta corregir los hallazgos y repetir las pruebas indicadas. |
| 2026-12-06 | Persona B · 8 hallazgos corregidos (Dylan, macOS); pendiente segunda revisión | Commits locales `fba8986`, `2a15ed0`, `0d0013a`, `412c298`, `14a3486`, `b6b3c22`, `7d8d050`, `1dadee7` sobre `a5f3e9e`, cada uno con una regresión que se vio fallar antes del cambio. En `safe_test`: los seis E2E de la rama con `--production` pasaron 6/6 (2,4 min); la auditoría dio 20 invariantes, 0 errores y 0 advertencias, y los fixtures se borraron. Frontend: `tsc -b`, `api:check` y `build` aprobados; lint con 0 errores y 79 advertencias (sin cambios); Vitest 697/698. La falla es `PostulacionPage.test.tsx` (A), intermitente también sola (2 de 4). Backend: `ruff check` limpio. `ruff format` (6 archivos) y `mypy` (12 errores) solo señalan archivos de A. pytest completo: 23 fallas, todas por la reversión de `0051` (C) o por la tabla y ruta de contacto público `0052` (A/C); ninguna en archivos de B. | Segunda revisión de la rama antes de integrar. Pendientes de B: E2E con dos empresas (hallazgo 3) y verificar la CSP en un despliegue real (hallazgo 8). Siguen abiertas las decisiones de producto de SAFE-20 (bandeja admin y avisos programados). |
| 2026-12-06 | `SAFE-26` · Tutoriales verificados; pendiente CSP real y segunda revisión | Rama de B: `84ced86` (trampa de foco con `video`, `audio` e `iframe`; prueba de Shift+Tab que falló antes) y `fa75bbb` (indicación de reproducción en el diálogo del admin y misma validación que el portal; dos pruebas que fallaron antes). Vitest 701/701 antes de `fa75bbb`; tutoriales 19/19 después. E2E `admin-tutorials` y `collaborator-tutorials-settings` en `safe_test`: 2/2, 20 invariantes y 0 errores. | Comunicaciones quedan en D04 (solo lectura). Reabrir D04 es decisión del equipo; el backend está en `codex/safe-b-comunicaciones`. |

### Comprobaciones comunes

- Prepara el entorno como indica `README.md` y arranca con `python dev.py`. Mantén separadas las bases de desarrollo y de pruebas. La suite borra el esquema de `SAFE_TEST_DATABASE_URL`. Antes de ejecutarla, verifica que apunta a la base desechable y que el entorno de pruebas reproduce el `.env.example` con URLs separadas, como hace `.github/workflows/ci.yml`.
- En `backend/`, ejecuta `python -m pytest <ruta de prueba> -q` para el paso y `python check.py` al cerrar una fase de backend. Usa el intérprete de `.venv`. Para cambios de esquema, comprueba instalación desde cero y actualización con datos previos, además de las garantías de reversión que documente Alembic.
- En `frontend/`, ejecuta `npx tsc -b`, `npm run lint` y `npx vitest run <rutas>` para el paso. Al cerrar una fase, usa `npm run test:run:ci` y `npm run build`. Si cambia el contrato de API, actualiza los tipos con `npm run api:generate` y ejecuta `npm run api:check`. Corre las pruebas de navegador pertinentes con `npm run test:e2e -- <archivo.spec.ts>` según la preparación del repositorio.
- Registra cada resultado con el comando o la ruta, perfil, datos sintéticos, resultado observado y commit. Para temas y accesibilidad, anota ancho, tema y operación con teclado. Añade una captura redactada cuando explique una diferencia visual. El plan contiene ejemplos suficientes para reproducirlos sin acceso a los archivos temporales de la auditoría.
- Las afirmaciones tributarias, laborales y contables necesitan referencia, vigencia y casos aprobados para los perfiles soportados. Mantén identificables los datos de Tour. Conserva alertas de incertidumbre, datos incompletos y estados de integración en la interfaz.

## Reparto paralelo para tres personas

El trabajo pendiente SAFE-17–28 se divide por dominio en cuatro pasos funcionales por persona, con una carga de implementación comparable. El cierre de verificaciones de SAFE-16 y la coordinación de SAFE-29 son tareas transversales de prueba, no pasos extra de implementación. Cada persona conserva los criterios completos en las secciones SAFE-16–29.

### Reglas para evitar pérdida de cambios y conflictos

1. **Base y ramas.** Después de integrar estos dos commits documentales, cada persona sincroniza `origin/main`, anota el SHA base y crea una rama propia desde ese punto. Usa una copia de trabajo distinta; no compartan directorio ni trabajen directamente en `main`. Ramas sugeridas: `codex/safe-a-colaborador-publico`, `codex/safe-b-avisos-admin-servicios` y `codex/safe-c-plan-admin-caja`.
2. **Datos y ejecución.** Cada persona configura una base desechable propia en `SAFE_TEST_DATABASE_URL`, verifica la URL antes de cualquier prueba que escriba o limpie datos y nunca usa `safe_dev`. Usen cuentas ficticias. Las pruebas E2E que requieren el mismo servidor, puerto o cuenta se ejecutan secuencialmente.
3. **Archivos compartidos.** Cada quien modifica solo su dominio y sus pruebas. C es el único responsable de registrar routers en `backend/app/main.py`, ordenar/crear revisiones Alembic y actualizar esta bitácora. A y B entregan routers/modelos y requisitos de esquema en sus ramas; C integra cada cambio de base uno por uno, verifica instalación nueva y actualización desde la revisión de `main`, y regenera una sola vez los tipos/OpenAPI compartidos. Así no hay migraciones concurrentes ni sobrescritura de archivos generados.
4. **Contratos antes de cruces.** B entrega con SAFE-20 el contrato de evento: nombre, transición persistida que lo emite, destinatario, destino interno, preferencias/canales, idempotencia y reintentos. A y C lo consumen; nadie crea una cola alternativa. C entrega con SAFE-21 el contrato de plan: sin plan, onboarding simulado, prueba/real vigente, vencido/cancelado, permisos efectivos y acciones disponibles. A lo usa en SAFE-22 y B en SAFE-28. Registrar ejemplos de estados y commit en la bitácora.
5. **Cierre de paso.** Añadir/ajustar regresiones, ejecutar comprobaciones comunes y pruebas E2E indicadas por el paso. Actualizar casilla y bitácora con commit, comandos, perfil, datos ficticios, resultado y limitaciones. Cada commit funcional lleva el tráiler `SAFE-Plan: SAFE-XX`; compilar por sí solo no basta para marcar verificado.
6. **Integración serial.** C integra una rama a la vez, después de que su responsable la sincronice con `main` actualizado. Preservar commits ajenos y resolver conflictos manteniendo la intención de ambos cambios. Ejecutar controles del dominio tras cada integración. No iniciar SAFE-29 hasta que los pasos aplicables estén verificados o tengan un bloqueo externo concreto documentado.

### Persona A — Colaborador y entrada pública

**Pasos:** SAFE-17, SAFE-18, SAFE-19 y SAFE-22.

**Alcance:** postulación; validación por paso; revisión y vuelta desde documentos legales; conservación temporal de datos/archivos; aprobación/rechazo; activación y recuperación local; perfil aprobado y editable; contacto persistido; CTAs públicos de registro, ingreso y planes. Aplicar todos los casos de esos pasos: formularios vacíos, archivos incorrectos, escáner indisponible, reintentos, tokens vencidos/usados y navegación móvil.

**Archivos de referencia:** `frontend/src/components/PostulacionPage.tsx` y pruebas; páginas públicas de Privacidad, contacto, alta e ingreso y `frontend/src/routes/public.tsx`; `frontend/src/portal/colaborador/perfil/` y edición de cuenta; `backend/app/modules/professional_applications/`, identidad y perfil Colaborador; API de contacto persistido siguiendo la estructura existente.

**Límites y orden:** A es dueño del ciclo identidad/postulación/perfil y rutas públicas; no modifica `backend/app/modules/notifications/` ni crea un buzón alternativo. Emite eventos usando el contrato de B y consume el plan de C; no implementa permisos de facturación. SAFE-17 puede comenzar ya; SAFE-18 consume eventos de B; SAFE-19 verifica la transferencia después de aprobación; SAFE-22 integra el CTA de planes una vez publicado SAFE-21.

**Evidencia de cierre:** registrar y completar desde frontend postulaciones aprobadas y rechazadas, volver de Privacidad sin pérdida, recargar/editar perfil autorizado y recorrer contacto/contratación con y sin sesión. Repetir errores recuperables y confirmar rol/dashboard correctos. Ningún mensaje local afirma entrega externa.

### Persona B — Avisos, operación administrativa, contenido e integraciones

**Pasos:** SAFE-20, SAFE-25, SAFE-26 y SAFE-28.

**Alcance:** contrato/preferencias/destinos/paginación de avisos; auditoría, incidencias y alertas de seguridad; publicación/consumo de tutoriales y comunicaciones; comprobación de correo/pagos por entorno. Cubrir eventos duplicados, fallos/reintentos, cursores/páginas intermedias, redacción de datos, recursos inválidos, audiencias, sandbox y ausencia de proveedores.

**Archivos de referencia:** componentes topbar/bandeja/panel y ajustes Colaborador/Admin; vistas Admin de auditoría/incidencias/alertas y contenido/tutoriales; `backend/app/modules/notifications/`, operaciones administrativas y tutoriales; para SAFE-28, configuración y adaptadores de proveedor en `backend/app/core/config.py`, `backend/app/modules/billing/payment_gateway.py`, `payment_checkout.py` y `backend/app/modules/marketplace/payments.py`.

**Límites y orden:** B es dueño del transporte, preferencias, avisos y contenido/operaciones administrativas. Define SAFE-20 para que A emita eventos; no cambia identidad/postulaciones de A. Usa entitlements de C. SAFE-28 no inicia cobros reales ni expone secretos: prueba solo entornos autorizados y, si faltan credenciales, registra el bloqueo y demuestra el comportamiento local/simulado. No cambia `entitlements.py` ni `subscriptions.py`, que pertenecen a C; si una prueba descubre allí un defecto, C lo corrige. SAFE-25 puede avanzar desde el inicio; SAFE-26/28 avanzan tras los contratos pertinentes.

**Evidencia de cierre:** generar avisos desde transiciones guardadas de Empresa, Colaborador y Administración; confirmar destino incluso leído, preferencias, contador, paginación e idempotencia; publicar/consumir tutoriales por audiencia; probar local/sandbox sin afirmar entregas o cargos no observados.

### Persona C — Simulador, plan, catálogos, métricas y caja

**Pasos:** terminar verificación SAFE-16 y ejecutar SAFE-21, SAFE-23, SAFE-24 y SAFE-27.

**Alcance:** cerrar solo las puertas pendientes del simulador; definir estado común de plan/permisos; persistir catálogos administrativos; corregir métricas comerciales; implementar caja ligera y trazable para MIPYMES. Aplicar criterios completos de las secciones correspondientes. El plan de onboarding sigue claramente simulado y no aparenta un cobro real.

**Archivos de referencia:** simulador/parámetros laborales; `backend/app/modules/billing/entitlements.py` y `subscriptions.py`, onboarding Empresa y `frontend/src/portal/plan/`; módulos de catálogos/parámetros; métricas/dashboard/planes Admin; módulos financieros y futura vista de caja.

**Límites y orden:** C es dueño de planes/entitlements, catálogos, métricas y caja; B conserva avisos, tutoriales y auditoría. C publica SAFE-21 para A/B. Mantiene separado saldo real, proyección y movimientos pendientes. SAFE-27 no inicia hasta cerrar SAFE-16 y definir cómo obligaciones llevan origen/certeza para no duplicar egresos.

**Evidencia de cierre:** en `safe_test`, ejecutar `backend/check.py` y completar controles frontend SAFE-16; probar coherencia plan/permisos en Plan y Configuración; crear/editar/recargar catálogos; contrastar métricas con la cohorte manual SAFE-24; recorrer SAFE-27 con el ejemplo, pago parcial, atraso, corrección y obligación sin monto.

### Dependencias y orden

- **Inicio:** A empieza SAFE-17; B inicia SAFE-20 y acuerda contrato de avisos; C cierra SAFE-16 y publica contrato SAFE-21. B puede avanzar SAFE-25 en paralelo.
- **Tras los contratos:** A avanza SAFE-18/19/22; B avanza SAFE-25/26/28; C avanza SAFE-21/23/24. SAFE-18 consume avisos; SAFE-22 consume el plan; SAFE-28 valida ese estado y proveedores.
- **Fase final:** C inicia SAFE-27 tras cerrar SAFE-16. Cada responsable aporta evidencia a SAFE-29. Los defectos vuelven al dueño del paso; no se combinan arreglos de dominios distintos.

### Contrato de eventos de aviso (SAFE-20, entregado por B)

Código: `backend/app/modules/notifications/events.py`. Cada aviso se emite **desde la transición guardada**, en la misma transacción. No hay cola alternativa: el correo usa la outbox existente.

| Evento | Destinatario | Destino | Preferencia |
|---|---|---|---|
| `REQUEST_ACCEPTED`, `REQUEST_REJECTED`, `APPOINTMENT_COMPLETED`, `APPOINTMENT_CANCELLED` | Empresa | `/app/marketplace/solicitudes/{id}` | `notificaciones_internas` y `notificaciones_contacto`; correo con `notificaciones_correo` |
| `REQUEST_CANCELLED_BY_COMPANY` | Colaborador | `/app/solicitudes/{id}` | categoría `CANCELLATION_RESCHEDULE` |
| `RESCHEDULE_PROPOSED/ACCEPTED/REJECTED` | La otra parte | solicitud, según su perfil | contacto (Empresa) o `CANCELLATION_RESCHEDULE` |
| Nueva solicitud y reseña nueva | Colaborador | `/app/solicitudes/{id}`, `/app/perfil/resenas` | `NEW_REQUEST`, `NEW_REVIEW` |
| Recordatorio tributario | Empresa | `/app/obligaciones/{id}` | `recordatorios_tributarios` |

- **Idempotencia.** La bandeja de Empresa deduplica por `dedupe_key`. La del colaborador no tiene esa columna: se apoya en el guardia de estado de cada transición (un segundo intento devuelve 409 antes de emitir). Si C quiere deduplicar por clave también ahí, el requisito de esquema es una columna `dedupe_key` única y parcial en `notificacion_colaborador`.
- **Lectura y cursor.** `GET /notifications` y `GET /collaborators/me/notifications` aceptan `limit` y `cursor` (opaco, estable por `created_at` e `id`) y devuelven `next_cursor` y `unread_count`. Un cursor inválido responde 400.
- **Destinos antiguos.** Los avisos guardados con `/app/obligaciones?obligation=ID` se normalizan al leer a `/app/obligaciones/ID`.
- **Para A (SAFE-18).** Para avisar de una postulación o activación, llamar a `create_company_notification` o `create_collaborator_notification` desde la transición, con un destino interno `/app/...`.
- **Para C (SAFE-21).** Estos avisos no dependen del plan; si un plan vencido debe silenciarlos, aplicarlo en `create_company_notification`.

### Traspaso histórico de Persona B (2026-12-06)

**Punto de partida.** El checkout original `C:\Users\Asus Vivobook\Desktop\SAFE` queda en `main`, con la rama local/remota `codex/safe-b-avisos-admin-servicios` disponible; ejecutar `git switch codex/safe-b-avisos-admin-servicios` para continuar. El checkout temporal de Codex, que llevaba el nombre de Persona A, se elimina después de publicar el branch; no depender de esa ruta. La punta contiene el merge de `origin/main` (`038c909`), el código de Persona B y este traspaso. Usa `git status --short --branch` y `git log -5 --oneline` para obtener el SHA vigente. Hay un `.claude/` sin seguimiento en el checkout original: conservarlo. `main` permanece en `038c909` y no se modificó. El estado inicial del trabajo fue `f03efc5`.

**Qué está implementado y probado.** SAFE-20 de avisos de cita/solicitud y preferencias ya existía en `84b677e`/`6276cec` e ingresó a `main` en `038c909`. En este branch, `097168f` añade filtros y detalle de auditoría; `b07af59` el reproductor de tutoriales; `04c7dc7` estabiliza el E2E de auditoría; `8ad5ee9` agrega E2E de obligación/preferencias y el runner; `66358d0` aclara correo/pagos por entorno; `e02f025` documenta el cierre que ahora se reemplaza por este traspaso.

Verificación ya observada: frontend Vitest 687/687 en 130 archivos, `npx tsc -b`, `npm run api:check`, `npm run build` aprobados; `npm run lint` con cero errores y 79 advertencias; build advierte que el chunk principal mide 651.82 kB. Pruebas backend focalizadas de notificaciones/auditoría/tutoriales/pagos/runner, Ruff/formato en cinco archivos y mypy de `operations.py` pasaron. Seis E2E en build de producción pasaron en `safe_test`; el runner borró sus fixtures y la auditoría final dio 20 invariantes, cero errores y cero advertencias. El seeder nunca escribió en `safe_dev`.

La puerta completa `backend/check.py` se intentó en `safe_test` pero quedó **interrumpida**, no aprobada: `ruff format --check` reportó seis archivos por reformatear y mypy 12 errores en cinco archivos (entre ellos `admin.py:1203`); pytest alcanzó 8 % antes de parar al cambiar el alcance al traspaso. No usar esta ejecución parcial como evidencia de suite completa. Revisar los errores globales por separado y no formatear archivos ajenos a B sin confirmar su dueño.

**Hallazgos importantes del repaso fresco; corregir test primero y observarlo fallar antes del código:**

1. **Correo de cambios de cita no sale.** `backend/app/modules/notifications/worker.py` filtra `notificacion_colaborador.tipo` a `NEW_REQUEST` y `NEW_REVIEW`; `email_templates.py` solo renderiza esas dos categorías. `events.py` emite `CANCELLATION_RESCHEDULE`, por lo que la outbox no entrega el correo aunque la preferencia tenga `INMEDIATA`. Añadir regresión para cancelación y propuesta/aceptación de horario, incluir categorías y textos de correo y comprobar el buzón local más el estado final de la outbox. **Resuelto (2026-12-06, Dylan):** `email_templates.py` define el asunto de `CANCELLATION_RESCHEDULE` y `worker.py` toma la lista de categorías enviables de esas plantillas. Regresión `test_company_cancellation_email_reaches_the_collaborator_local_mailbox` (cancelación real → outbox `PROCESSED` → buzón local): antes la outbox quedaba procesada sin correo.
2. **Canales de Empresa no son independientes.** `events.py:create_company_notification` retorna si `notificaciones_internas` está apagado antes de considerar `notificaciones_correo`. Con correo/contacto encendidos e interno apagado, el usuario no recibe el correo. Añadir prueba de matriz de preferencias por canal; persistir el medio adecuado sin exponer avisos internos apagados en la bandeja ni alterar el contador. **Resuelto (2026-12-06, Dylan):** `notificaciones_contacto` (o `recordatorios_tributarios`) habilita el evento y luego cada canal se decide por separado. Con solo correo, el registro se guarda con `canal='CORREO'`, `leida=true` y `estado_envio='PENDIENTE'`. La bandeja, el contador y «marcar leída» filtran `canal='INTERNO'`. Los recordatorios tributarios siguen la misma regla y, sin preferencias guardadas, usan los valores por defecto del producto, igual que los avisos de solicitudes. El barrido diario incluye a los dueños de empresas activas sin fila de preferencias. Regresiones: tres casos de la matriz en `test_safe20_notifications.py` y tres en `test_notifications.py` (correo con bandeja apagada, valores por defecto y barrido); los que cubren el defecto fallaron antes del cambio. No requiere migración: `ck_notif_empresa_canal` ya admite `CORREO`.
3. **Las notificaciones no conservan la empresa propietaria.** `notifications/service.py` lista por usuario avisos de todas sus empresas, pero no devuelve `empresa_id`; `events.py` y los recordatorios generan URLs con solo el UUID. Si el usuario tiene activa la empresa A y abre un destino perteneciente a B, solicitudes (`marketplace/company_requests.py`) y obligaciones (`DetalleObligacionScreen`) consultan con A y responden 404. Crear E2E con dos empresas y resolver el destino/contexto sin debilitar la autorización entre empresas. **Resuelto en API y UI (2026-12-06, Dylan):** `GET /notifications` devuelve `empresa_id` (OpenAPI regenerado). Si el aviso es de otra empresa propia, `useTopbarItems.ts` le agrega `prepararApertura`, que activa esa empresa con `setEmpresaActiva`; la campana y `/app/notificaciones` esperan a que termine antes de navegar. La API sigue autorizando cada consulta por la empresa activa. Regresiones: `empresa_id` en `test_safe20_notifications.py` y tres pruebas de UI (hook, panel y pantalla), todas vistas fallar antes. **E2E verificado (2026-12-06):** `company-obligation-notification.spec.ts` agrega el caso de un usuario con dos empresas que trabaja en B y abre el recordatorio de A desde la campana: se activa A y se muestra el detalle de la obligación. El runner siembra ese usuario con `_seed_tax_reminder`, el mismo ayudante del caso de una empresa, y lo borra al terminar. Con la corrección desactivada el caso falla porque no aparece el detalle; con la corrección, los seis specs de B dan 7/7, con 20 invariantes y 0 errores.
4. **El estado leído deja la campana desactualizada.** `useTopbarItems.ts` mantiene un hook separado de `/app/notificaciones`; marcar como leída desde esa pantalla no actualiza de inmediato el contador del Topbar. En Colaborador también falla para un aviso de una página que el panel superior no había cargado. Compartir/invalidate el estado y probar Empresa y Colaborador con un aviso de página posterior. **Resuelto (2026-12-06, Dylan):** `useTopbarItems.ts` anuncia cada lectura con un único evento por perfil y usuario. Cada instancia del hook marca el aviso si lo tiene cargado y siempre descuenta su contador. Un registro por instancia evita el doble descuento por doble clic. Regresiones en `useTopbarItems.test.tsx`: Empresa (pantalla → campana) y Colaborador con un aviso de la segunda página. Ambas fallaron antes del cambio (3≠2 y 2≠1).
5. **La paginación por offset pierde registros si cambia el filtro.** En `admin/operations.py`, resolver una de las primeras 100 incidencias abiertas entre la primera y segunda carga desplaza la lista y puede ocultar la incidencia 101. `AdminAuditScreen.tsx` puede exportar una página mezclada si se intercambian filas sin cambiar el total. Reemplazar por cursor/continuación estable o snapshot y probar 101 abiertas, resolver una de las primeras 100 desde otra sesión, continuar y exportar el conjunto exacto. **Resuelto (2026-12-06, Dylan):** `GET /admin/operations-audit?tab=…` acepta `cursor` y devuelve `next_cursor`, con orden estable por `(created_at, id)`; un cursor inválido responde 400. El `offset` queda solo para el modo combinado sin pestaña. `encode_cursor`/`decode_cursor` pasan a `app/core/cursor.py`, compartido con los avisos. La pantalla carga más y exporta siguiendo el cursor desde el inicio, con un tope de páginas, y compara contra el total de la última respuesta. Regresiones: `test_cursor_pages_keep_the_101st_open_incident_after_another_is_resolved` y, en `AdminAuditScreen.test.tsx`, la paginación con cursor y la exportación completa. Todas fallaron antes del cambio.
6. **Auditoría desmonta filtros durante la carga/error.** `AdminAuditScreen.tsx` borra `data` al pedir offset 0 y el render condicional quita filtros; al escribir una búsqueda se pierde el foco. Una fecha inicial mayor a la final (400) o consulta de más de 200 caracteres (422) deja los controles ocultos y «Reintentar» repite el mismo error. Mantener controles montados, validar la fecha y longitud, y probar foco, error y recuperación sin perder filtros. **Resuelto (2026-12-06, Dylan):** pestañas y filtros quedan siempre montados y las filas anteriores se conservan mientras llega la respuesta. Una fecha inicial posterior a la final se valida en el cliente y no se consulta. La búsqueda se limita a 200 caracteres con `maxLength` (nueva prop opcional `searchMaxLength` de `AdminFilterBar`). Regresiones en `AdminAuditScreen.test.tsx`: foco durante la recarga, filtros usables tras un error y validación de rango y longitud. Las tres fallaron antes del cambio.
7. **El detalle/exportación de auditoría puede revelar datos.** `redact_text` deja credenciales en la autoridad de URLs como `https://usuario:clave@host/...`; los snapshots de cambios de usuario pueden incluir teléfono. `AdminAuditScreen.tsx` serializa los snapshots completos al exportar. Corregir la redacción de credenciales y definir campos autorizados para detalle/exportación, usando la misma sanitización en backend, UI y CSV; añadir tests con credenciales ficticias y PII. **Resuelto (2026-12-06, Dylan):** `redact_text` oculta la parte `usuario:clave@` de URLs de cualquier esquema; `operations.py` reemplaza teléfono, celular, correo, cédula, identificación, dirección y fecha de nacimiento por `[dato personal]` en los snapshots, a cualquier profundidad. El detalle, la tabla y la exportación consumen esas filas ya saneadas. Regresiones: `tests/unit/core/test_redaction.py` (2) y `test_audit_detail_and_export_hide_personal_contact_data_and_url_credentials`; ambas fallaron antes del cambio. Las historias propias de catálogos (`normative.py`, `tutorials.py`, `financial_catalog.py`, `simulation_catalog.py`) no guardan datos de contacto y quedan igual.
8. **CSP impide reproducir los videos embebidos en despliegue.** `deploy/Caddyfile` permite en `frame-src` solo `'self'`, `blob:` y `https://www.google.com`, pero `VideoModal` embebe `https://www.youtube-nocookie.com` y `https://player.vimeo.com`. Incluir solo los orígenes de reproductor requeridos y validar la cabecera CSP de producción y el flujo de reproducción. **Resuelto en configuración (2026-12-06, Dylan):** `frame-src` agrega solo `https://www.youtube-nocookie.com` y `https://player.vimeo.com`. `frontend/src/portal/tutoriales/deployCsp.test.ts` lee el `Caddyfile` y comprueba que permite el origen que genera `resolveVideoPlayback`; falló antes del cambio. **Pendiente:** verificar la cabecera y la reproducción en un despliegue real.

**Orden recomendado.** Primero redacción/exportación (hallazgo 7); luego canales de aviso/correo (1–2), destinos multiempresa y contador leído (3–4), estabilidad/persistencia de filtros de auditoría (5–6), CSP del reproductor (8). Para cada uno: escribir prueba mínima, ejecutar y registrar fallo esperado, corregir, correr prueba focalizada y suite del área. Después repetir los seis E2E de abajo, `backend/check.py` completo, y todas las puertas del frontend. No integrar en `main` hasta que los Important queden resueltos y una segunda revisión confirme el resultado.

**Comandos y seguridad de datos.** Para frontend: `npm run test:run -- --maxWorkers=3`, `npx tsc -b`, `npm run lint`, `npm run api:check`, `npm run build`. Para backend, antes de cualquier prueba destructiva validar que `SAFE_TEST_DATABASE_URL` termina en `safe_test` y asignarla a `SAFE_DATABASE_URL`; no usar `safe_dev`. Pruebas E2E de la rama: `python -m tests.e2e.run_collaborator_browser --production --spec e2e/marketplace-request-lifecycle.spec.ts --spec e2e/collaborator-notifications.spec.ts --spec e2e/company-obligation-notification.spec.ts --spec e2e/admin-operations-audit.spec.ts --spec e2e/admin-tutorials.spec.ts --spec e2e/collaborator-tutorials-settings.spec.ts`. El runner usa un solo worker, siembra fixtures y los limpia. No hay SMTP real ni procesador de pagos; `SAFE_MOCK` no cobra. No inventar bandeja general de Admin ni scheduler sin contrato de producto y coordinación de migración con C.

### SAFE-29 compartido — regresión final

SAFE-29 no es un cuarto frente de implementación. A entrega evidencia de público/Colaborador; B, de avisos, Administración operativa, contenido e integraciones; C, de Empresa, simulador, plan, catálogos, métricas y caja. C coordina la matriz completa y las puertas `frontend/e2e/`, `backend/tests/`, `backend/check.py`, `npm run test:run:ci`, TypeScript, lint, OpenAPI y build según «Comprobaciones comunes». Ejecutar los E2E secuencialmente con un servidor y una base por corrida. Registrar resultados y límites externos antes de marcar SAFE-29.

## Fase 1. Integridad y confiabilidad de las pruebas

### SAFE-01. Aislar la suite, reparar la limpieza demo y actualizar sus contratos

- [x] Verificar la suite completa y los cinco casos que fallaban en aislamiento.

**Hallazgos.** La limpieza de la prueba de reseñas rechazaba `onboarding_empresa` y dejaba cuentas, una simulación y una regla de IVA demo. Diecisiete fallos desaparecieron al separar bases. Las aserciones de esquema esperaban 66 tablas y 127 claves foráneas frente a 67 y 129 reales; también omitían los cinco checks del onboarding (117 checks en total). El inventario de rutas mezclaba el atajo local del buzón con rutas normales.

**Puntos de entrada.** `backend/scripts/seed_demo.py`, `backend/tests/conftest.py`, `backend/tests/integration/api/test_collaborator_own_reviews.py`, `backend/tests/integration/db/test_migrations.py`, `backend/tests/security/test_route_inventory.py` y `backend/app/main.py`.

1. Reproduce el fallo de reseñas en vacío y luego la secuencia reseñas → migración de servicios → búsqueda → generación de obligaciones → simulaciones → catálogo tributario. Cuenta cuentas demo, simulaciones y reglas antes y después de la limpieza.
2. Clasifica `onboarding_empresa` como dato operativo y conserva las protecciones del seeder. Separa la preparación de reseñas de la siembra completa o encapsula su base y sus catálogos efímeros. Aísla las pruebas de migración que retroceden revisiones y conserva la restricción de retroceso sobre simulaciones usadas.
3. Actualiza las expectativas de tablas, claves y restricciones con aserciones de los objetos de onboarding por nombre. Prueba que la ruta auxiliar está disponible únicamente bajo la configuración local prevista y ausente fuera de ella. Mantén en vigor las aserciones de autenticación de las demás rutas.
4. Verifica una suite completa desde cero y repite la secuencia que contaminaba la base. Cierra cuando los 22 casos históricos pasen y el esquema y catálogo permanezcan intactos después de los tests. Commit sugerido `fix: aislar pruebas y actualizar contratos del esquema`.

**Corrección posterior verificada (2026-12-04).** El inventario de limpieza ahora incluye `cita_reprogramacion`, incorporada por la migración 0042, por lo que el seeder sigue reconociendo el esquema vigente y puede vaciar todas las tablas operativas. La regresión `test_reset_runtime_data_clears_company_onboarding` y la suite completa del backend pasaron en `safe_test`.

### SAFE-02. Impedir pérdida de rubros y hacer compatibles los tipos del catálogo financiero

- [x] Garantizar ida y vuelta de cada tipo de rubro y el guardado atómico de borradores.

**Hallazgos.** Un rubro adicional guardado por USD 300 vuelve como cero al reabrir y se pierde al guardar otra vez. Administración permite publicar conceptos de texto o porcentaje que la carga no puede almacenar. Una cuenta obligatoria incompatible puede bloquear a todo un sector.

**Puntos de entrada.** `frontend/src/portal/financiero/wizard-steps.ts`, `frontend/src/portal/financiero/NuevaCargaScreen.tsx`, `backend/app/modules/finance/drafts.py`, `backend/app/modules/admin/financial_catalog.py` y `backend/tests/integration/api/test_financial_drafts.py`.

1. Crea un rubro personalizado y prueba guardar → recargar → retomar → guardar otro campo. Cubre borradores anteriores con claves ausentes del catálogo vigente, valores explícitos en cero y eliminación intencional de un valor.
2. Usa el código persistido del concepto como identidad de ida y vuelta. Hidrata conceptos estándar y personalizados con el mismo contrato tipado y conserva datos históricos. Distingue omisión, borrado y cero en API y UI. Si hay borradores concurrentes, detecta el conflicto de versión antes de sobrescribir.
3. Implementa la representación de moneda, número, porcentaje y texto de extremo a extremo. Mientras un tipo carezca de soporte, impide activarlo como obligatorio y explica la restricción en Administración. Mantén atomicidad en guardado y reintentos.
4. Verifica que el rubro de USD 300 permanece tras dos guardados y recarga, que un borrador antiguo conserva conceptos retirados y que cada campo obligatorio anunciado se puede completar. Commit sugerido `fix: conservar rubros y tipos de los borradores financieros`.

**Corrección posterior verificada (2026-12-04).** La confirmación idempotente vuelve a leer `revision_borrador` bajo bloqueo y la exportación incluye ese campo al reconstruir un registro financiero. La migración de valores tipados enlaza el JSON como parámetro, sin interpolarlo en SQL. Las regresiones focales de confirmación, exportación, indicadores y migraciones pasaron; el cierre completo del backend en `safe_test` obtuvo 755 aprobadas.

### SAFE-03. Reservar y pagar un turno exactamente una vez

- [x] Proteger la capacidad del turno desde la reserva hasta la aceptación o liberación.

**Hallazgo.** Dos solicitudes cobradas para el mismo profesional y turno. Una fue aceptada y la otra quedó en conflicto sin contacto disponible.

**Puntos de entrada.** `backend/app/modules/marketplace/reservations.py`, `availability.py` y `payments.py` de ese módulo, `backend/app/modules/marketplace/company_requests.py`, `frontend/src/portal/marketplace/ReservaModal.tsx` y `backend/tests/integration/api/test_marketplace_payments.py`.

1. Monta dos empresas o sesiones sobre el mismo profesional. Prueba solicitudes simultáneas y parcialmente superpuestas, dos pagos, confirmación repetida y reintento tras una respuesta perdida. Incluye turnos contiguos para comprobar que no se bloquean entre sí.
2. Persiste un bloqueo temporal del intervalo al iniciar la reserva. Haz exclusiva la ocupación desde el backend, por profesional e intervalo, durante reserva válida, pago confirmado y cita confirmada. Serializa transiciones y confirma idempotencia de reserva, pago y eventos. Si el bloqueo vence, un pago tardío debe seguir el flujo explícito de anulación o reembolso.
3. Revisa los estados de solicitudes ya existentes. Define una reconciliación que detecte dobles cobros sin reasignar citas automáticamente y deja eventos auditables. Muestra la razón de conflicto y la acción disponible en ambos perfiles.
4. Verifica que un turno admite una sola reserva cobrable y una sola cita. Revisa que reintentar y procesar eventos duplicados conserva el mismo pago y que un turno vuelve a estar disponible al liberar el bloqueo. Commit sugerido `fix: impedir cobros duplicados por un mismo turno`.

### SAFE-04. Hacer reservables los servicios y completar el ciclo de la cita

- [x] Completar modalidades, importes, horarios y salida de solicitudes pendientes.

**Hallazgos.** Un servicio gratuito se puede reservar pero el pago lo rechaza. Puede publicarse una combinación de servicio y agenda incompatible. No hay lugar de encuentro en citas presenciales. Las horas aparecen distintas sin zona y los cambios de agenda o servicio pueden impedir aceptar una solicitud ya pagada. Faltan opciones de cancelación, vencimiento y reembolso para pendientes sin respuesta.

**Puntos de entrada.** `backend/app/modules/collaborators/profile.py` y `availability.py`, `backend/app/modules/marketplace/company_requests.py`, `frontend/src/portal/colaborador/perfil/ServiciosEditor.tsx` y `DisponibilidadEditor.tsx`, `frontend/src/portal/colaborador/solicitudes/` y `frontend/src/portal/marketplace/reserva/`.

1. Define como reservable un servicio activo con un intervalo futuro compatible en modalidad y duración. En Mixta, la elección concreta determina el horario disponible. Comprueba la publicación y la reserva con ventanas que encajan, quedan cortas o se solapan.
2. Conserva una cotización y datos de la reserva capturados en ese momento. Para una tarifa de USD 0, confirma una solicitud sin crear un cobro. Para montos positivos, usa el flujo de SAFE-03. Muestra precio, zona y momento de confirmación en el resumen.
3. Persiste el instante y la zona de la cita. Muestra la hora local con su zona identificada en ambos perfiles. En presencia, recoge lugar de encuentro y conserva las restricciones de acceso al contacto. Evita que editar servicios y agenda invalide silenciosamente un compromiso existente.
4. Define y prueba cancelación, caducidad de respuesta, rechazo, reprogramación y reembolso cuando aplique, con transiciones y textos iguales para ambos perfiles. Comprueba reintentos y un solo reembolso por pago. Verifica la misma cita en Ecuador y Ciudad de México, con pruebas de aceptación, rechazo, finalización y liberación del turno. Commit sugerido `fix: cerrar el ciclo de servicios y citas del marketplace`.

**Resultado verificado.** Cada reserva conserva el servicio, tarifa, duración, modalidad y zona horaria aceptados; una tarifa de USD 0 no crea cobro y la aceptación usa esos datos aunque después cambie el perfil. Las solicitudes sin respuesta vencen en 48 horas sin depender de correo. Se puede cancelar antes de liberar el contacto, con devolución única de SAFE_MOCK cuando el cobro ya fue aprobado; una confirmación tardía también se devuelve y mantiene cerrada la solicitud. Después de liberar el contacto, la cancelación de la cita conserva el acceso entregado y el pago; la reprogramación exige aceptación de la otra parte y disponibilidad compatible. Al revertir la migración, las solicitudes canceladas o vencidas pasan al estado anterior de rechazo conservando un motivo y la fecha de respuesta. Verificación: 79 pruebas API de Marketplace/colaborador, 19 pruebas de migración, E2E real de los dos perfiles para cancelar y reprogramar (1 aprobado, auditoría de 20 invariantes sin errores), 581 pruebas frontend, TypeScript, lint, build de producción, contrato OpenAPI y Ruff. Una prueba adicional encontró y corrigió conteos de esquema desactualizados para las restricciones nuevas.

**Ajuste de verificación (2026-12-04).** La consulta que resuelve una propuesta de reprogramación tipa explícitamente el identificador persistido como UUID. Ruff y mypy pasan, y la suite completa del backend en `safe_test` permanece en verde (755 aprobadas).

### SAFE-05. Recuperar solicitudes, búsquedas y reseñas ante estados vacíos

- [x] Asegurar filtros repetidos, filtros sin resultados y paginación coherente.

**Hallazgos.** Pulsar de nuevo `Todas` en la primera página deja una carga indefinida y deshabilita Actualizar. Una reseña vacía o un filtro sin coincidencias puede causar una consulta con desplazamiento negativo y un error.

**Puntos de entrada.** `frontend/src/portal/marketplace/MisSolicitudesMarketplaceScreen.tsx`, `MarketplaceScreen.tsx` y `ResenasProfesionalPanel.tsx`, `frontend/src/portal/colaborador/perfil/use-own-collaborator-reviews.ts`, `backend/app/modules/marketplace/search.py`, `company_reviews.py` y los contratos de búsqueda y reseñas.

1. Reproduce `Todas → Todas` en página 1, filtro de cuatro estrellas sin coincidencias y catálogo con cero profesionales. Prueba una respuesta obsoleta al cambiar de filtro rápido.
2. Separa consulta, reintento y estado de selección. Cuando el filtro ya está activo, conserva la lista o solicita una recarga real. Asegura el fin de la carga tras éxito o error. Normaliza paginación vacía a una respuesta exitosa con cero resultados y ningún desplazamiento negativo.
3. Verifica que actualizar sigue disponible, los estados vacíos dicen cómo cambiar filtros y las reseñas propias y públicas respetan su ámbito de visibilidad. Commit sugerido `fix: recuperar filtros y listas vacías del marketplace`.

**Resultado verificado (2026-12-04).** Repetir `Todas` en la primera página solicita una recarga efectiva y no deja la vista cargando; la pantalla vacía de reseñas devuelve paginación con cero resultados sin generar un desplazamiento negativo. Las pruebas de API distinguen catálogo vacío de búsqueda sin coincidencias, validan el filtro de calificación y cubren respuestas obsoletas. La fixture E2E de solicitudes incluye los tiempos de respuesta exigidos por el esquema. Verificación en `safe_test`: 39 pruebas focales de Marketplace; frontend: 582 pruebas, `npx tsc -b` aprobado y lint sin errores (63 advertencias preexistentes); Playwright de Marketplace: 14 aprobadas; auditoría de integridad posterior: 20 invariantes, 0 errores y 0 advertencias. `python check.py`: siete controles aprobados, incluyendo 755 pruebas del backend y revisión de migración 0042.

## Fase 2. Cierres, indicadores y registro de Empresa

### SAFE-06. Validar cierres mensuales y proteger el periodo de referencia

- [x] Distinguir un borrador, un cierre sin actividad confirmado y un cierre completo.

**Hallazgos.** Se puede finalizar un periodo futuro o vacío y desplazar con él el resumen. Las MIPYMES necesitan saber qué datos mínimos hacen útil una carga y cómo registrar un mes realmente sin operación.

**Puntos de entrada.** `backend/app/modules/finance/drafts.py` y `dashboard.py`, `frontend/src/portal/financiero/NuevaCargaScreen.tsx` y `FinancieroScreen.tsx`, `frontend/src/portal/dashboard/DashboardScreen.tsx`.

1. Reproduce un periodo futuro y otro vacío. Construye cierres para comercio y servicios con 0 explícito, dato faltante, un balance descuadrado, pérdida y pasivo cero. Define el mes de referencia según la fecha local de Ecuador y la política aprobada de mes cerrado.
2. Separa guardado parcial y finalización. En finalización valida periodo, rubros mínimos del sector y consistencia contable, con guía concreta junto a cada campo. Permite un mes sin actividad mediante confirmación expresa y saldos de balance requeridos por el contrato. Representa faltantes como datos faltantes.
3. Elige para cada empresa el último cierre elegible y vigente. Identifica los registros futuros o incompletos anteriores como tales y protege el historial. Verifica que Dashboard, Financiero e Indicadores comparten el periodo de referencia y muestran fecha y calidad de los datos. Commit sugerido `fix: validar cierres y evitar periodos futuros en el dashboard`.

**Cierre verificado (2026-12-04).** En Ecuador un mes se puede confirmar desde el primer día del mes siguiente; antes de esa fecha se permite guardar o retomar el borrador, pero no finalizarlo. Un cierre con actividad exige los 13 saldos del balance y los ocho rubros de ingresos, costos y gastos con valores explícitos; cuando un rubro no aplica, se ingresa cero. Para declarar un mes sin actividad se exige confirmación expresa, saldos explícitos en todo el balance y cero en todos los movimientos; flujos y datos complementarios pueden quedar vacíos en un cierre con actividad. La API expone la calidad del registro y rechaza faltantes con nombres comprensibles. Dashboard, Financiero, Indicadores, Comparaciones y Simulador omiten del periodo de referencia los cierres abiertos, futuros e incompletos. Los cierres antiguos incompletos permanecen en el historial con su calidad visible; los metadatos de migración se completan sin modificar los valores financieros protegidos.

**Correcciones de cierre.** El backfill de 0039 desactiva el trigger de inmutabilidad solo durante la actualización de metadatos y lo reactiva al terminar. La exportación financiera incluye la calidad de cierre que su conversor consume. La regresión de migración limpia los resultados de indicadores que crea para no interferir con el control de retroceso completo.

**Verificación.** Backend `python check.py` sobre `safe_test`: 762 pruebas y 7 controles aprobados (Ruff, formato, mypy, compileall, pytest, Alembic heads/current; revisión 0043). Frontend: `npx tsc -b`, `npm run lint -- --quiet`, `npm run test:run:ci` (588 pruebas), `npm run build` y `npm run api:check` aprobados. Playwright `financial-drafts.spec.ts`: 6 pruebas aprobadas, incluidos borrador de mes abierto, declaración sin actividad, cierre, recarga y exclusión de periodo futuro. La primera ejecución de Playwright encontró otro servidor en el puerto 15173; se repitió en un puerto libre y probó la compilación del worktree. El build conserva el aviso del paquete principal sobre 500 kB y el backend dos avisos deprecados de dependencias/prueba.

### SAFE-07. Mostrar versiones reales y comparar cierres elegibles

- [x] Validar historial tras correcciones y coherencia del comparador.

**Hallazgos.** El detalle oculta una versión reemplazada que sí está en el listado. El comparador preselecciona v1 y v2 del mismo mes bajo un rótulo de vigentes. Un mes corregido varias veces puede desplazar meses de la evolución.

**Puntos de entrada.** `frontend/src/portal/financiero/DetalleRegistroScreen.tsx`, `CompararPeriodosScreen.tsx` y `FinancieroScreen.tsx`, `backend/app/modules/finance/drafts.py` y la consulta de registros e indicadores.

1. Genera dos meses vigentes, corrige uno dos veces y abre el detalle antes y después de recargar. Incluye un enlace directo a una versión reemplazada.
2. Devuelve el historial completo del periodo y señala la versión vigente, la reemplazada y la fecha de sustitución. Para comparar meses o mostrar evolución usa una versión vigente por periodo antes de aplicar el límite. Si se ofrece comparar correcciones, muestra un modo explícito con número de versión y estado.
3. Verifica las dos versiones tras recarga, valores históricos intactos y selección por defecto de dos meses distintos. Identifica claramente los huecos de tiempo. Commit sugerido `fix: mostrar el historial financiero y comparar periodos vigentes`.

**Cierre verificado (2026-12-04).** El detalle consulta las versiones confirmadas de todo el periodo incluso cuando se abre directamente una versión reemplazada o se recarga la página; cada versión muestra su estado, fecha de sustitución y número de la siguiente versión. Las consultas de evolución eliminan las revisiones históricas y aplican el límite después de escoger el último cierre completo y vigente de cada mes. Los dos comparadores solo admiten meses diferentes y cierres completos, cerrados y vigentes, y abren con dos meses distintos. No se ofrecía una comparación de correcciones como función separada, así que el alcance conserva el historial en el detalle y no agrega una modalidad paralela.

**Verificación.** Backend `python check.py` sobre `safe_test`: 763 pruebas y 7 controles aprobados; Alembic en `0043_financial_close_quality`. Frontend: `npx tsc -b`, `npm run lint -- --quiet`, `npm run test:run:ci` (590 pruebas), `npm run build` y `npm run api:check` aprobados. Playwright `financial-history.spec.ts`: 1 prueba aprobada; abre una versión reemplazada por enlace directo, recarga y verifica todo el historial, navega a la vigente y comprueba dos meses distintos en el comparador. Persisten únicamente las advertencias conocidas del tamaño del paquete frontend y dos deprecaciones de pruebas/dependencias backend.

### SAFE-08. Unificar cálculos, explicaciones y datos de referencia

- [x] Igualar los montos y diagnósticos en todas las vistas que consumen el mismo cierre.

**Hallazgos.** Liquidez de 0,00 y «Riesgo» en la ficha frente a «Sin dato» en Indicadores con pasivo cero. El periodo medio de cobro usa 365 sobre ingresos de un mes. El ROE puede parecer favorable con patrimonio negativo. El gráfico de financiación oculta ese patrimonio, y gastos totales difiere entre detalle y comparación por el tratamiento del costo de venta.

**Puntos de entrada.** `backend/app/modules/finance/indicators.py` y `dashboard.py`, `frontend/src/portal/financiero/formula.ts` y `viz-model.ts`, `frontend/src/portal/indicadores/viz-model.ts` y vistas de detalle, comparación y dashboard.

1. Fija con revisión contable la fórmula, unidad, base temporal, redondeo y tratamiento de dato faltante y denominador cero. Para una base mensual de 30 días, USD 1.000 por cobrar sobre USD 10.000 de ventas correspondientes representan 3 días bajo el supuesto simplificado. Si solo hay ventas totales, identifica explícitamente el supuesto o la falta de dato de crédito. Prueba el caso observado de USD 1.000 de activo corriente y cero pasivo.
2. Usa resultados del backend para cierres reales. Mantén una semántica común de «Sin dato», «No interpretable» y cero medido. Identifica patrimonio negativo en los ratios y muestra pasivos y patrimonio con signo y conciliación del balance. Fija una definición de costos y gastos para cascada, detalle y comparación.
3. Prueba cuentas con ganancia, pérdida, patrimonio negativo, cero y ausencia de saldos. Comprueba resultados, rótulos, leyendas y unidades desde Dashboard, Financiero e Indicadores. Commit sugerido `fix: unificar las cifras y ratios de cada cierre`.

**Avance (2026-12-04).** Implementada la separación entre cálculo válido, falta de datos y cálculo no interpretable; patrimonio nulo o negativo ya no produce ratios de solvencia/ROE que parezcan favorables. Las vistas reales usan los indicadores guardados, el detalle conserva patrimonio negativo con su conciliación, y dashboard, detalle, comparación y catálogo presentan costos de venta dentro de costos y gastos. El periodo medio de cobro usa 30 días sobre ventas mensuales. Para una base mensual de 30 días, USD 1.000 por cobrar sobre USD 10.000 de ventas da 3 días: es una adaptación de la fórmula anual de [ACCA](https://www.accaglobal.com/uk/en/student/exam-support-resources/fundamentals-exams-study-resources/f7/technical-articles/performance-appraisal.html) a la unidad mensual pedida en este plan; como SAFE no separa ventas a crédito, la cifra es una aproximación y la interfaz explica ese supuesto. La cascada mantiene costo de ventas separado de los gastos operativos, financieros y de impuestos, de acuerdo con la estructura de un estado de resultados de [OpenStax](https://openstax.org/books/introduction-business-2e/pages/14-5-the-income-statement).

**Verificación y cierre (2026-12-04).** En una instancia temporal de PostgreSQL 17, limitada a `127.0.0.1:55432`, se creó y comprobó `safe_test`; no se conectó ni modificó `safe_dev`. La suite completa `python check.py` obtuvo 768 pruebas aprobadas, Ruff, formato, mypy, compileall y `alembic heads` aprobados. El primer intento dejó rojo únicamente `alembic current` porque no se había definido `SAFE_DATABASE_URL`; al apuntarla explícitamente a `safe_test`, Alembic informó `0044_calculation_status (head)`. Las suites `test_migrations.py` (19), `test_financial_indicators.py`, `test_financial_comparisons.py` y `test_diagnostics.py` (9 en conjunto) aprobaron.

La primera integración reveló dos defectos de la migración: el identificador excedía el límite de 32 caracteres de `alembic_version`, y el nombre declarado del check repetía el prefijo `ck_` que agrega la convención de SQLAlchemy. Se acortó la revisión a `0044_calculation_status` y se dejó `calculation_status` como sufijo del check; la prueba verifica el nombre persistido y el ciclo completo de migraciones. Frontend permanece verificado con TypeScript, lint, OpenAPI, build y Vitest (596 pruebas), más una E2E `financial-history.spec.ts` aprobada en el checkpoint de SAFE-08.

### SAFE-09. Aplicar y versionar el catálogo real de indicadores

- [x] Mostrar indicadores publicados y compararlos con las reglas que les correspondían.

**Hallazgos.** Los indicadores por sector se configuran sin afectar el cálculo. Los personalizados pueden desaparecer de Todos, quedar fuera del selector de principales o causar una pantalla rota al llegar un código desconocido. La evolución puede usar umbrales actuales sobre un semáforo histórico, comparar una fórmula o unidad distinta con el mismo código y llamar «mes anterior» a un periodo no consecutivo. Algunas fórmulas del catálogo pueden publicarse con ciclos o dependencias inalcanzables para el sector.

**Puntos de entrada.** `backend/app/modules/admin/financial_catalog.py`, `backend/app/modules/finance/indicators.py` y `main_indicators.py`, `frontend/src/portal/indicadores/IndicadoresScreen.tsx`, `TodosIndicadoresScreen.tsx`, `IndicadoresPrincipalesScreen.tsx` y `CompararIndicadoresScreen.tsx`.

1. Valida dependencias, tipos, disponibilidad por sector y ciclos al publicar una magnitud o indicador. Define precedencia entre catálogo general y configuración del sector. Cubre un indicador agregado, uno retirado y otro cuya fórmula o unidad cambió.
2. Devuelve desde el backend nombre, unidad, fórmula o versión, referencia del semáforo y fecha de corte. Usa esa respuesta en principales, Todos, historial y detalle. Conserva auditoría y valores de periodos cerrados. Cuando cambie la definición, señala la discontinuidad o solo compara usando una base explícitamente homogénea.
3. Prueba que un indicador del sector se calcula, se puede elegir como principal y sobrevive a una recarga. Verifica que cambios en umbrales no recolorean datos anteriores en silencio, que los huecos incluyen el mes real de comparación y que una metodología pendiente no se muestra como puntaje validado. Commit sugerido `fix: aplicar y versionar el catálogo de indicadores`.

**Avance y cierre (2026-12-04).** El catálogo valida dependencias disponibles por sector, ciclos, precedencia de definiciones globales y sectoriales, y aumentos de versión cuando cambia una fórmula o unidad. Los cierres conservan una copia inmutable de la definición aplicada; indicadores retirados y desconocidos siguen visibles en el historial y solo se comparan cuando coinciden fórmula, unidad y reglas del semáforo. Si la metodología cambió, la comparación indica el motivo y no calcula una variación engañosa. La interfaz usa esas instantáneas en Dashboard, Indicadores, selección de principales, Todos, historial y comparación. La exportación mantiene la precisión decimal.

**Verificación.** Backend completo con `python check.py` contra `safe_test`: 774 pruebas aprobadas y 7/7 puertas verdes; Alembic `0045_indicator_snapshots`. Frontend: TypeScript, OpenAPI y build aprobados; lint con 0 errores (71 advertencias existentes); Vitest completo, 601 pruebas en 116 archivos. Playwright: 1 E2E aprobada, desde la selección sectorial hasta la recarga y el cálculo de 10,00×; auditoría final de integridad con 20 invariantes y 0 errores/advertencias. La limpieza de fixtures quedó verificada. `safe_dev` no se utilizó. Commit: `SAFE-Plan: SAFE-09`.

### SAFE-10. Completar la continuidad del tour, la selección de plan y el registro

- [x] Verificar la entrada, recarga y reingreso en cada estado del onboarding.

**Hallazgos.** Se conserva el paso pendiente después de la compra simulada, pero se pierde lo escrito en el registro. El diálogo de confirmación abre sin foco interno, permite tabular en el fondo y no se cierra con Escape. Debe comprobarse el acceso a repetir el tour desde un menú móvil y la separación entre datos de ejemplo y datos reales.

**Puntos de entrada.** `frontend/src/portal/onboarding/OnboardingGate.tsx`, `OnboardingWalkthrough.tsx` y `OnboardingPlanScreen.tsx`, `frontend/src/portal/empresa/EmpresaRegistrarScreen.tsx`, `backend/app/modules/identity/company_onboarding.py` y `backend/tests/integration/api/test_company_onboarding_flow.py`.

1. Escribe una matriz con cuenta nueva, recorrido en progreso, recorrido completado sin plan, pago simulado sin empresa y empresa creada. Cubre salir, recargar, cerrar sesión, reingresar y seguir un enlace directo inválido para el estado. Usa los siete módulos y el recorrido repetido con opción de omitir.
2. Reutiliza el diálogo accesible del repositorio para el pago simulado. Enfoca un control dentro, conserva el foco durante Tab y Shift+Tab, brinda salida segura con Escape cuando permita el estado y devuelve el foco al activador. Mantén la primera visita en claro y la elección de tema en visitas posteriores.
3. Persiste un borrador del registro asociado a la cuenta con un mecanismo que minimice los datos personales y respete el alcance de la sesión. Explica qué se recupera y ofrece descartar el borrador. Evita copias de datos sensibles en almacenamiento compartido entre cuentas. Limpia el borrador al registrar y comprueba la separación entre dos usuarios del mismo navegador.
4. Verifica reintento idempotente de la compra, vuelta al paso correcto, acceso a repetición en móvil y escritorio y ausencia de escrituras de negocio desde vistas de Tour. Prueba modo guiado activado y desactivado. Commit sugerido `fix: recuperar el avance y hacer accesible el onboarding`.

**Verificación.** Se corrigió el reingreso al tour cuando la URL conserva los parámetros después de salir; el diálogo de pago reutiliza `Dialog` con foco inicial, ciclo de teclado, Escape y retorno al activador. El registro guarda un borrador de 24 horas en la pestaña actual, separado por cuenta y sin RUC ni cédula, permite descartarlo y lo limpia al completar el alta. Se evitó que una consulta de preferencias atrasada revirtiera los cambios del modo guiado. Frontend: TypeScript, lint, OpenAPI, build y Vitest completos → 614 pruebas en 118 archivos. Playwright → 1 flujo E2E aprobado (registro por correo local, siete pasos, tema claro inicial, tour repetido en móvil, salida, compra simulada, logout/login después de pagar sin volver a pagar, recuperación/descartado del borrador, alta y recarga); auditoría de integridad con 20 invariantes, 0 errores y 0 advertencias, fixtures eliminados. Backend `python check.py` sobre `safe_test` → 774 pruebas y 7/7 puertas aprobadas; Alembic `0045_indicator_snapshots`. `safe_dev` no se utilizó. Se mantienen únicamente avisos deprecados de dependencias y el aviso conocido de tamaño del paquete de frontend.

### SAFE-11. Validar el perfil de Empresa en el paso correcto y con la fecha de Ecuador

- [x] Hacer consistente el registro y la edición de datos generales, fiscales y de contacto.

**Hallazgos.** Un RUC con prefijo provincial `00` se guardó. Los controles dejan avanzar con plantilla negativa, fecha futura o correo incompleto. El error de correo aparece en inglés. A las 20:00 de Ecuador, un día que ya era corriente en UTC se aceptó como fecha de constitución futura local. Una sociedad elegible no puede registrar RIMPE Emprendedor, mientras que Negocio Popular se ofrece a sociedades antes de rechazarlas. La clasificación interna de tamaño solo usa empleados.

**Puntos de entrada.** `backend/app/modules/companies/catalogs.py`, `registration.py` y `schemas.py`, `frontend/src/portal/empresa/registrar/`, `EmpresaRegistrarScreen.tsx` y `EmpresaEditarScreen.tsx`.

1. Define matriz de tipo de persona, estructura y régimen. Permite Régimen General según el tipo y RIMPE Emprendedor para sociedades y personas naturales elegibles. Limita Negocio Popular a persona natural. Respeta lo registrado en el RUC y muestra el alcance de la validación. Añade reglas de formato respaldadas por el SRI y evita algoritmos no oficiales para sociedades. Mantén el control de duplicados. [SRI, estructura del RUC](https://www.sri.gob.ec/ruc-sociedades) · [SRI, regímenes RIMPE](https://www.sri.gob.ec/en/web/intersri/declaracion-impuesto-a-la-renta-2025)
2. Valida número entero mayor o igual a cero, correo y fecha antes de avanzar. Repite en el backend. Compara la fecha con el día de `America/Guayaquil` tanto al crear como al editar. Traduce errores del servidor a etiquetas de campo, enfoca el primer error y anuncia el resumen visible, conservando valores y el paso adecuado.
3. Identifica el tamaño actual como una estimación por personal. Si esa clasificación alimenta reglas o comparaciones que requieren ventas, usa una clasificación separada con periodo, fuente y ventas anuales cuando estén disponibles. En las vistas, explica cuándo el dato de ventas falta. [INEC, tamaño por ventas y personal ocupado](https://www.ecuadorencifras.gob.ec/documentos/web-inec/Estadisticas_Economicas/Encuesta_Estructural_Empresarial/2024/2024_ENESEM_Boletin_tecnico.pdf#page=14)
4. Valida empresa natural con cero empleados, sociedad RIMPE Emprendedor, sociedad Negocio Popular, duplicado, RUC de formato imposible y un caso justo después del cambio de fecha UTC. Repite el flujo de cuatro pasos en móvil y escritorio y comprueba el dashboard al finalizar. Commit sugerido `fix: validar el registro tributario y los datos de empresa por paso`.

**Evidencia final (2026-12-04).** En PostgreSQL `safe_test` aprobaron las 18 integraciones de registro, edición y catálogos, incluida fecha de Ecuador, perfiles naturales y societarios, RIMPE, duplicados y RUC inválido. El upgrade de `0046` con una empresa previa preserva personal, tamaño, RUC y ventas ausentes; el downgrade preserva la empresa y el reupgrade restaura la fuente de clasificación. Las dos pruebas E2E completan los cuatro pasos y abren el dashboard tanto en escritorio como en móvil sin depender del correo. TypeScript, lint y Vitest (639/639) aprobaron en el checkpoint actual. La integración numérica compara ventas como `Decimal`, sin depender de ceros de representación.

## Fase 3. Vencimientos, montos y simulaciones

### SAFE-12. Publicar reglas tributarias con revisión, vigencia e historial

- [x] Asegurar que una regla nueva no deja un hueco ni modifica retrospectivamente su predecesora.

**Hallazgos.** Al versionar una regla se puede cerrar la anterior con la nueva fórmula pendiente de validar. Algunos campos trivalentes convierten «Cualquier valor» en «No» al editar. El catálogo distribuido declara cinco obligaciones de referencia sin reglas de generación.

**Puntos de entrada.** `backend/app/modules/admin/normative.py` y `normative_schemas.py`, `backend/app/modules/obligations/catalog.py` y `rules.py`, `frontend/src/portal/admin/parametros/AdminParameterFormDialog.tsx` y `AdminParametersScreen.tsx`.

1. Distingue borrador, revisión y publicación con entrada en vigencia. Un borrador puede existir sin desplazar la versión aplicada. Publica y cierra la predecesora de forma atómica cuando pasa revisión y conserva autor, fecha, fuente y motivo. Separa fecha y monto en la validación.
2. Preserva `Sí`, `No` y `Cualquiera` en el formulario y el modelo. Expón los discriminantes necesarios para reglas aprobadas, incluido agente de retención cuando corresponda, con criterios explícitos. Prueba solapamiento, prioridad ambigua, cambio por sector y vigencia exacta. Ante ambigüedad, deja un estado revisable.
3. Prepara las reglas de cobertura de SAFE-13 con citas y vigencia. Deja identificables en UI las obligaciones sin regla publicada. Valida una actualización desde una base anterior y que dos versiones conservan su vigencia y trazabilidad. Commit sugerido `fix: publicar reglas tributarias sin perder vigencia ni historial`.

**Evidencia final (2026-12-04).** Las cinco integraciones de `test_admin_normative.py` aprobaron en PostgreSQL `safe_test`: acceso, parámetros versionados, reglas nuevas, revisión separada de fecha/monto, publicación contigua, detección de huecos y solapamientos, y criterios trivalentes. La migración desde `0046` mantuvo fórmula, banderas de validación, condición de contabilidad y fechas en una regla anterior; su downgrade/reupgrade neutro preservó esos datos. Cuando la regla quedó en revisión, el downgrade falló sin cambiar la revisión aplicada. El E2E administrativo aprobó 1/1 y el frontend tiene 639 pruebas aprobadas. Las obligaciones de referencia sin calendario siguen identificadas, sin reglas activas no revisadas.

### SAFE-13. Generar vencimientos por periodicidad y calendario hábil

- [x] Generar fechas confiables para los perfiles incluidos en el alcance tributario de SAFE.

**Hallazgos.** El motor solo calcula el mes siguiente, omite reglas semestrales y anuales, deja vencer en sábado y no puede cubrir excepciones sin una tabla válida. El catálogo demo no representa una interpretación fiscal publicada.

**Puntos de entrada.** `backend/app/modules/obligations/instances.py`, `rules.py` y `schemas.py`, `backend/tests/integration/api/test_obligation_generation.py` y `test_obligation_applicability.py`.

1. Define periodos mensuales, semestrales y anuales con reglas explícitas por obligación y perfil. Arranca con IVA mensual del régimen aplicable, IVA semestral de RIMPE Emprendedor, renta de sociedades y reglas de retención donde corresponda. Revisa por separado los registros de anticipo y cuota RIMPE del catálogo y su vigencia. Etiqueta cualquier periodicidad sin soporte. [SRI, IVA y tablas por noveno dígito](https://www.sri.gob.ec/impuesto-al-valor-agregado-iva) · [SRI, renta según perfil](https://www.sri.gob.ec/web/intersri/declaracion-impuesto-a-la-renta-2025)
2. Aplica fin de semana y feriado nacional o local según el contribuyente y la obligación. Documenta la versión de feriados y el ajuste al último día hábil cuando el traslado cambiaría de mes. Cubre novenos dígitos 0 y 9, salto de año, límites de semestre, feriado local y parámetros ausentes. [SRI, calendario tributario y días hábiles](https://www.sri.gob.ec/calendario-responsabilidades-tributarias)
3. Guarda periodo fiscal, fecha calculada, versión y motivo del ajuste. Genera de forma idempotente, también con dos peticiones concurrentes. Da un estado verificable si faltan datos o vigencia. Prueba que el sábado 18 de julio de 2026 se ajusta según el calendario aplicable y que una regeneración idéntica conserva la misma instancia. Commit sugerido `feat: calcular vencimientos tributarios por periodo y días hábiles`.

**Checkpoint de implementación (2026-12-04).** El motor admite periodos mensuales, semestrales y anuales, calcula fechas por reglas revisadas y tabla del noveno dígito, ajusta feriados nacionales/locales con calendario versionado y guarda el periodo y la procedencia. El catálogo corrige RIMPE Emprendedor a IVA semestral, Negocio Popular a IVA no aplicable, registra Renta anual de RIMPE Emprendedor y deja anticipo sin programación general. RIMPE solo presenta retenciones semestrales cuando el perfil indica que la empresa es agente de retención; el reglamento establece que por regla general no lo es, salvo excepciones, y que las retenciones que haya realizado se declaran semestralmente ([SRI, Reglamento para la aplicación de la LRTI, arts. 231 y 236](https://www.sri.gob.ec/o/sri-portlet-biblioteca-alfresco-internet/descargar/0db3e803-7523-477b-8e9e-c9f0f4a82f8c/REGLAMENTO%20PARA%20APLICACION%20LEY%20DE%20REGIMEN%20TRIBUTARIO%20INTERNO.pdf#page=185)). Las obligaciones heredadas quedan como referenciales, no aceptan recordatorios ni generan avisos hasta contar con una fecha trazable. La lista y el detalle exponen periodo y fecha de origen, y los cambios de perfil especial/Gran Contribuyente se omiten con un motivo comprensible hasta modelar su calendario.

**Evidencia final (2026-12-04).** Backend: 43 pruebas unitarias y `check.py --fast` (Ruff, formato, mypy y compileall, 4/4). En PostgreSQL temporal `safe_test` aprobaron nueve pruebas de generación concurrente/idempotente, reglas por perfil, calendarios y feriados, recordatorios, reconciliación y migraciones tributarias. La prueba de migración parte de `0046` con empresa, regla e instancia heredadas, aplica `0047/0048`, comprueba conservación de datos y restricciones de downgrade, y repite downgrade/upgrade sin pérdida. Durante esta ejecución se acortó el identificador de revisión `0049`, que excedía el límite de 32 caracteres de `alembic_version` y hacía fallar `upgrade head`. Frontend: TypeScript, lint, OpenAPI, build y Vitest 639/639; Playwright de dashboard y obligaciones 13/13. El build finaliza correctamente y mantiene el aviso de un bundle principal mayor a 500 KB. `safe_dev` no se utilizó.

### SAFE-14. Conciliar cambios del perfil y mostrar obligaciones por fecha límite

- [x] Alinear dashboard, calendario, detalle y correcciones del perfil con el mismo conjunto de obligaciones.

**Hallazgos.** Dos obligaciones con el mismo vencimiento pueden aparecer en el dashboard y faltar en el calendario o detalle si el mes fiscal es anterior. Un cambio de perfil deja como próxima una obligación cuya regla dejó de coincidir. Aparecen porcentajes de cumplimiento como 100 % con 0 de 0.

**Puntos de entrada.** `backend/app/modules/obligations/instances.py`, `backend/app/modules/companies/registration.py`, `backend/app/modules/finance/dashboard.py`, `frontend/src/portal/PortalDataContext.tsx` y `frontend/src/portal/obligaciones/`.

1. Separa los filtros de periodo fiscal y fecha de vencimiento. Resuelve el detalle por identidad de obligación y empresa, con el mismo alcance de la lista. Usa vencimientos para calendario, próximos 30 días y resumen mensual.
2. Reevalúa con la fecha efectiva de un cambio confirmado. Conserva cumplimientos previos e historial de la regla aplicada. Si una pendiente deja de corresponder, identifícala como revisada o retirada y explica el motivo antes de cualquier cambio que afecte alertas o totales. Registra la reconciliación y hazla repetible.
3. Prueba dos obligaciones con igual vencimiento en diciembre y periodos fiscales noviembre y diciembre. Abre ambos detalles desde dashboard y calendario. Corrige una condición de contabilidad y comprueba el nuevo estado sin borrar su historial. Muestra «Sin obligaciones para el periodo» cuando el denominador sea cero y distingue calendario sin publicar. Commit sugerido `fix: conciliar y listar obligaciones por su vencimiento`.

**Checkpoint parcial (2026-12-04).** La lista consulta por fecha límite y permite navegar fuera de la ventana inicial de doce meses con carga del mes solicitado; el detalle carga por identidad y empresa. Los cambios confirmados del perfil pueden retirar instancias abiertas afectadas, conservan periodos cumplidos o ya terminados, guardan una revisión mínima auditable y desactivan avisos; el calendario y los totales excluyen las retiradas sin borrar su historial. El detalle muestra el motivo y el KPI vacío ya no representa 100 %.

**Evidencia final (2026-12-04).** La prueba transaccional en `safe_test` confirma que dos obligaciones con distinto periodo fiscal y el mismo vencimiento se conservan como registros independientes, se abren por identidad desde dashboard y calendario, y muestran el periodo correcto en detalle. Cambiar un dato sensible del perfil evalúa la misma regla publicada que originó cada instancia, retira solo obligaciones pendientes que ya no aplican, guarda el motivo y la fecha en auditoría, desactiva su recordatorio y mantiene intactos periodos cumplidos y anteriores; repetir la actualización no crea eventos duplicados. La suite conjunta de generación, aplicabilidad, notificaciones, reconciliación y migraciones terminó 9/9 en la base temporal. Backend `check.py --fast`: 4/4. Frontend: TypeScript, `api:check`, lint, build y Vitest 639/639; el build conserva un aviso de bundle principal mayor a 500 KB. Playwright de dashboard y obligaciones: 13/13, incluida la apertura de dos detalles con el mismo vencimiento y navegación a meses fuera del rango inicial. `safe_dev` no se utilizó.

### SAFE-15. Calcular montos trazables y programar recordatorios que sí puedan salir

- [x] Separar calendario y estimación, y hacer recuperable el envío de avisos.

**Hallazgos.** Hay fechas que se omiten por no tener monto validado, fórmulas aprobadas que dejan monto sin calcular y totales que toman solo parte de las obligaciones o convierten desconocidos en cero. Se pueden activar siete días de antelación a dos días del vencimiento. El proceso de recordatorios depende del día exacto.

**Puntos de entrada.** `backend/app/modules/obligations/rules.py` e `instances.py`, `backend/app/modules/notifications/service.py`, `worker.py` y `outbox.py`, `frontend/src/portal/obligaciones/ConfigurarRecordatorioDialog.tsx`, `DetalleObligacionScreen.tsx` y `ResumenObligacion.tsx`.

1. Genera una fecha validada aunque el monto esté pendiente. Calcula una estimación solo con fórmula aprobada, base identificada y datos requeridos. Distingue «No aplica», «Sin datos para estimar», «Pendiente de revisión» y cero comprobado. Muestra el periodo, base, supuestos y versión de una estimación.
2. Suma el conjunto completo de vencimientos visibles para el filtro. Si parte del conjunto queda sin estimar, indica cantidad de obligaciones y subtotal conocido. Ejercita más de cuatro vencimientos, montos cero y nulos, y base disponible con resultado pendiente.
3. Si ya pasó la fecha de disparo normal, informa y ofrece el aviso más próximo viable o impide programarlo. Recupera ejecuciones omitidas sin duplicar. Prueba activar, cambiar, desactivar y cumplir la obligación antes del disparo, con fallo temporal del proceso y eventos duplicados. Verifica el enlace de destino en SAFE-20. Commit sugerido `fix: estimar obligaciones y programar recordatorios confiables`.

**SAFE-15 implementación y criterio final.** La generación del calendario ya no depende de que exista un monto; las fórmulas solo estiman con regla publicada/revisada, fuente HTTPS vigente, parámetros efectivos y datos financieros cerrados requeridos. Cada monto trae estado explícito y traza de periodo, versión, norma, base, parámetros y redondeo; el usuario ve subtotal conocido y cuántas obligaciones siguen sin monto. El dashboard también oculta montos heredados o pendientes de revisión y muestra los que tienen estado estimado/cero comprobado. Los recordatorios limitan la antelación al tiempo disponible, se pueden cambiar/desactivar, se apagan al cumplir o retirar una obligación y el worker recupera ejecuciones omitidas sin duplicar; la cola procesa recordatorios internos sin depender de correo. El seeder reconoce y vacía la auditoría de cambios de perfil de obligaciones.

**SAFE-15 verificación (2026-12-04).** Solo se usó `safe_test`. Backend `python check.py`: Ruff, formato, mypy, compileall, pytest y Alembic 7/7; 869 pruebas aprobadas y dos avisos deprecados de dependencias existentes. Las migraciones/integridad pasaron 20/20; las pruebas del dashboard y reset demo pasaron 6/6, incluida la distinción de estimación validada y monto pendiente. Frontend: Vitest 643/643 (120 archivos), `npx tsc -b`, lint sin errores, `npm run api:check` y `npm run build`; Playwright `e2e/obligations.spec.ts` 10/10. Continúa pendiente en SAFE-20 verificar el destino de enlaces de alertas.

### SAFE-16. Corregir supuestos, resultados e historial del simulador

- [x] Mostrar resultados verificables, con unidades y parámetros vigentes.

**Hallazgos.** El caso USD 500 de ingreso adicional y USD 1.500 de costo muestra costo de 100 % y remanente 0 % en el gráfico. Contratación usa un salario básico histórico fijo de USD 460 y aplica fondos de reserva desde el primer mes proyectado. Un formulario puede capturar base cero mientras se carga el último cierre. El historial queda en los primeros diez, las unidades de periodo son inconsistentes y se publican fórmulas que fallan si falta una variable opcional.

**Puntos de entrada.** `backend/app/modules/simulations/execution.py` y `formulas.py`, `backend/app/modules/admin/simulation_catalog.py`, `frontend/src/portal/simulador/SimuladorScreen.tsx`, `ResultadosSimulacion.tsx` y `DetalleSimulacionScreen.tsx`.

1. Usa parámetros laborales por vigencia. En este escenario de nuevas contrataciones, la antigüedad inicial es cero: no pidas un dato de antigüedad que el usuario no puede conocer para una contratación futura y aplica fondos de reserva del 8,33 % solo desde el mes 13 proyectado. Prueba SBU 2026 de USD 482 y conserva los parámetros, su vigencia y los datos base usados en cada simulación. Si luego se modela personal existente, define para ese caso una antigüedad comprobable y su regla propia. [Ministerio del Trabajo, SBU 2026](https://www.trabajo.gob.ec/wp-content/uploads/downloads/2026/01/ACUERDO-MINISTERIAL-MDT-2025-195.pdf#page=3) · [IESS, fondos de reserva](https://www.iess.gob.ec/web/afiliado/fondos-de-reserva)
2. Verifica al publicar que las dependencias opcionales tienen valor por defecto o un tratamiento definido. En ejecución valida rango y unidad, identifica el periodo de la base y mantén el formulario en carga hasta conocer el último registro. Distingue cero ingresado y valor ausente. Si el usuario ya editó un campo, respeta su valor al recibir los datos.
3. Muestra ingreso, costo y neto en dólares con denominador claro. Cuando el ingreso sea positivo, representa 300 % y −200 % en el caso reproducido o usa una visualización con escala que comunique correctamente USD 500, USD 1.500 y −USD 1.000. Para ingreso cero, no dibujes porcentajes sin base. Aclara «por mes» frente a «total del periodo».
4. Pagina el historial y comprueba el detalle desde una simulación anterior a las primeras diez. Prueba resultado negativo, cero, positivo, falta de valores, fórmula inválida y modo Tour con datos de ejemplo de solo lectura. Commit sugerido `fix: corregir cálculos y gráficos del simulador`.

**Cierre de SAFE-16 (2026-12-06).** La implementación cubre la migración `0051_simulation_parameters`, snapshots de parámetros laborales y periodo/versión de la base usados, SBU vigente de USD 482, fondo de reserva del 8,33 % desde el mes 13 para nuevas contrataciones, validación de fórmulas y entradas, carga correcta de valores base cero, resultados con escala y unidades claras, exportación y paginación del historial. En `safe_test`, `backend/check.py` terminó con 899 pruebas aprobadas, 2 avisos y las 7 puertas verdes. La migración 0051 restaura fórmulas, variables y el parámetro semilla si no existen simulaciones con snapshot; si hay trazabilidad utilizada, protege el historial y detiene el downgrade. Las regresiones de baseline/reset, ruta pública de contacto y guardas de migración pasan. Frontend: 694 pruebas, TypeScript, lint, OpenAPI y build aprobados. `SAFE-16` queda verificado; iniciar SAFE-27.

## Fase 4. Colaborador, cuentas y comunicación

### SAFE-17. Validar y recuperar el borrador de postulación profesional

- [ ] Verificar los cuatro pasos, incluidas revisión y vuelta de documentos legales.

**Hallazgos.** La postulación puede llegar vacía a «lista para enviarse», el paso final no muestra los valores ingresados y el envío vacío solo menciona el CV. Visitar Privacidad descarta los campos y el PDF. La indisponibilidad del escáner detiene la carga.

**Puntos de entrada.** `frontend/src/components/PostulacionPage.tsx` y `PostulacionPage.test.tsx`, `frontend/src/routes/public.tsx`, `backend/app/modules/professional_applications/forms.py`, `files.py` y `service.py`.

1. Valida obligatorios, formatos y rangos por paso y repite en la API. Marca cada error en su campo, anuncia el resumen y permite continuar después de corregir. En revisión muestra los datos, modalidades, horarios, tarifas y nombres de archivo capturados y acciones para editar cada grupo.
2. Mantén el borrador en navegación hacia Privacidad y vuelta, con archivos de la sesión sin persistir copias personales en almacenamiento público. Explica límites de tamaño, tipos y disponibilidad del escáner. Conserva selección y datos al reintentar el envío cuando sea posible. Documenta el servicio de escaneo requerido para la prueba local, con un sustituto explícito solo en la suite de pruebas.
3. Prueba vacío, correo inválido, archivo incorrecto, caída temporal del escáner y postulación correcta. Abre Privacidad en móvil y vuelve con la misma información. Verifica que un reintento de la solicitud aceptada no crea postulaciones duplicadas. Commit sugerido `fix: validar y retomar la postulación profesional`.

### SAFE-18. Completar activación, recuperación y decisiones con correo local

- [ ] Completar acceso y seguimiento sin transportar correo externo en desarrollo.

**Hallazgos.** El registro de Empresa ya ofrece verificación en local. Colaborador aprobado y restablecimiento de contraseña requieren abrir manualmente el archivo del buzón. La postulación anuncia respuesta también tras un rechazo, pero falta un seguimiento operativo de esa decisión.

**Puntos de entrada.** `backend/app/modules/professional_applications/lifecycle.py`, `backend/app/modules/identity/`, `backend/app/modules/notifications/outbox.py`, `frontend/src/routes/public.tsx`, `frontend/src/components/ForgotPasswordPage.tsx` y `frontend/src/portal/admin/usuarios/AdminUsersScreen.tsx`.

1. Reutiliza los tokens de activación y recuperación con caducidad, consumo único y revocación de reenvíos anteriores. Provee una forma de completar el ciclo local con una herramienta de desarrollo de acceso restringido, sin publicar enlaces privados ni permitir descubrir quién tiene cuenta desde el formulario público. Mantén separadas las capacidades de desarrollo y despliegue.
2. Completa los estados de postulación y el aviso al aprobar o rechazar. Conserva la razón autorizada y el registro administrativo. En local, comprueba que la bandeja de pruebas refleja el resultado. En ausencia de entrega externa, muestra el mecanismo disponible para consultar el estado y evita afirmaciones de entrega.
3. Prueba alta de Empresa y Colaborador, aprobación, rechazo, reenvío, token vencido, token ya usado y recuperación seguida de ingreso con la nueva contraseña. Verifica que el aviso y la cuenta corresponden a la postulación y que el primer acceso llega al dashboard del rol correcto. La entrega externa se verifica en SAFE-28. Commit sugerido `fix: completar activación y recuperación en el entorno local`.

### SAFE-19. Conservar documentos y hacer útil la edición del perfil profesional

- [ ] Llevar al perfil los datos aprobados y habilitar las acciones de edición anunciadas.

**Hallazgos.** La aprobación conserva parte del perfil y pierde foto, archivo de credencial y horarios aportados. En el perfil hay botones para agregar foto, CV o credencial que no completan una operación. Editar cuenta muestra texto sobre elegir empresa a Colaborador.

**Puntos de entrada.** `backend/app/modules/professional_applications/lifecycle.py` y `files.py`, `backend/app/modules/collaborators/profile.py`, `frontend/src/portal/colaborador/perfil/EditarPerfilScreen.tsx` y `editar/FotoPerfilSeccion.tsx` de esa carpeta, `frontend/src/portal/configuracion/EditarCuentaScreen.tsx`.

1. Define qué campos se transfieren al aprobar y su estado de revisión. Reutiliza los archivos almacenados con sus permisos actuales y referencia al origen. Disponibilidad aportada puede quedar como borrador hasta que el profesional confirme modalidad y horario. Comprueba vista previa privada y vista pública con las reglas de privacidad propias de cada archivo.
2. Implementa reemplazo y revalidación de documentos que lo requieran o explica por qué una acción está temporalmente indisponible. Evita perder la versión aprobada durante una revisión. Ajusta los textos de cuenta y los enlaces al rol correcto.
3. Prueba postulante aprobado con PDF, credencial, foto y disponibilidad, recarga del perfil, edición autorizada, error de archivo y vista previa. Verifica que Empresa solo ve los datos del perfil destinados a publicación. Commit sugerido `fix: conservar la información aprobada del colaborador`.

### SAFE-20. Convertir avisos y preferencias de los tres perfiles en acciones reales

- [ ] Comprobar que cada aviso tiene destino y que cada preferencia se conecta a un evento. Resueltos en la rama de B: correo de cambios de cita, canales independientes, destinos multiempresa (con E2E) y contador sincronizado. Siguen abiertas dos decisiones de producto: la bandeja de avisos de Administración (postulaciones e incidencias) y un proceso programado para «Recordatorios de citas» y «Novedades» del colaborador.

**Hallazgos.** Al pulsar una nueva solicitud solo cambia a leída. Los enlaces profundos se pierden y el contador o la bandeja pueden quedar desactualizados. Los recordatorios tributarios apuntan a una URL distinta de la ruta de detalle. El listado se limita a 50 registros sin recorrido del histórico. Faltan avisos de cambios de citas y solicitudes para Empresa, y algunas preferencias de Colaborador y Administración prometen eventos sin entrega asociada.

**Puntos de entrada.** `frontend/src/portal/components/useTopbarItems.ts`, `AlertsNotificationsScreen.tsx` y `NotificationsPanel.tsx`, `backend/app/modules/notifications/`, `backend/app/modules/collaborators/notifications.py`, `frontend/src/portal/colaborador/configuracion/CollaboratorSettingsScreen.tsx` y `frontend/src/portal/admin/configuracion/AdminSettingsScreen.tsx`.

1. Mapea tipo de evento, destinatario, destino, canal y preferencia. Incluye solicitudes nuevas, aceptación, rechazo, cancelación, finalización, reseñas, recordatorios y eventos administrativos anunciados. Emite desde las transiciones guardadas y aplica preferencias de manera independiente por canal. Oculta o aclara las preferencias que todavía no correspondan a un canal operativo.
2. Conserva el destino y ofrece una acción accesible para abrirlo, incluso cuando el aviso ya esté leído. Sincroniza bandeja y contador, pagina los eventos antiguos y resuelve errores de carga o destinos retirados. Verifica la ruta correcta para una obligación, solicitud o incidencia.
3. Prueba los eventos desde ambos perfiles de una cita, una obligación y una postulación. Comprueba que reintentos no duplican, que leer y navegar son acciones distinguibles y que apagar avisos no impide consultar el historial cuando el contrato lo permite. Commit sugerido `feat: conectar avisos, destinos y preferencias por perfil`.

### SAFE-21. Unificar plan, suscripción, pago y permisos en Empresa

- [x] Mostrar acciones coherentes con el estado real de la cuenta y su plan.

**Hallazgos.** Una misma cuenta ve su plan simulado en Mi plan, «Sin suscripción activa» en Configuración y errores genéricos en suscripción e historial, mientras aparecen acciones de cambio y métodos de pago. Hay que mantener explícito el alcance de la compra simulada.

**Puntos de entrada.** `backend/app/modules/identity/company_onboarding.py`, `backend/app/modules/billing/entitlements.py` y `subscriptions.py`, `frontend/src/portal/plan/`, `frontend/src/portal/configuracion/SuscripcionResumen.tsx` y `frontend/src/portal/onboarding/planes-mock.ts`.

1. Define un contrato común para sin plan, plan de onboarding simulado, suscripción real o de prueba, vencida y cancelada. Separa permisos efectivos de la existencia de cobros. Usa el mismo estado en Configuración, Mi plan, historial, cambio de plan, renovación y métodos de pago.
2. Mantén explícito que los planes simulados habilitan todos los módulos durante el onboarding. Presenta subrutas sin operación como estados esperados, con acciones disponibles identificadas. Vincula el flujo público de SAFE-22 con el paso correcto de elección, sin perder la intención de la persona.
3. Verifica que una cuenta simulada conserva módulos, nunca ve un mensaje de fallo de red por carecer de suscripción real y entiende el estado de cada acción. Cubre una cuenta previa con suscripción, cancelación, renovación apagada y catálogo retirado de venta. Commit sugerido `fix: alinear el estado del plan y las acciones de suscripción`.

### SAFE-22. Hacer honestas y operativas las acciones públicas

- [ ] Verificar contacto, contratación, ingreso y regreso desde documentos legales.

**Hallazgos.** Contacto muestra éxito sin enviar ni guardar. Volver de Privacidad borra la consulta. Los botones de contratar plan y continuar con Google no avanzan.

**Puntos de entrada.** `frontend/src/components/ContactoPage.tsx`, `LoginPage.tsx` y `SignupPage.tsx`, `frontend/src/routes/public.tsx`, `frontend/src/lib/plans-data.ts` y `backend/app/api/v1/` para el contrato de contacto persistido.

1. Acepta el contacto en la API con validación y consentimiento. Persiste una solicitud con seguimiento operativo antes de mostrar confirmación. Distingue recepción registrada y entrega externa. Muestra error recuperable conservando los datos y evita duplicados si se reintenta.
2. Conserva un borrador en la navegación desde y hacia Privacidad. En la página de planes, dirige el CTA a registro o ingreso según sesión, conservando el plan y retomando el flujo de Empresa. Para Google, muestra la acción solamente si hay inicio federado configurado y probado. Con correo y contraseña disponibles, ese acceso debe quedar claro en la interfaz.
3. Prueba éxito y fallo de contacto, pérdida de red, vuelta desde legal, contratación con y sin sesión y acceso con todas las capacidades configuradas y sin servicios externos. Commit sugerido `fix: conectar contacto y contratación con acciones reales`.

## Fase 5. Operación y supervisión administrativa

### SAFE-23. Persistir los catálogos administrativos y distinguir acciones disponibles

- [x] Comprobar que los cambios confirmados sobreviven a recarga y son consumidos.

**Hallazgo.** Clusters de industria muestra un sector recién guardado sin ninguna escritura al servidor. Desaparece al recargar. Otros catálogos y acciones de contenido requieren la misma comprobación de persistencia.

**Puntos de entrada.** `frontend/src/portal/admin/parametros/AdminParametersScreen.tsx`, `AdminParameterFormDialog.tsx` y `frontend/src/portal/admin/`, `backend/app/modules/admin/normative.py`, `financial_catalog.py` y `backend/app/modules/companies/catalogs.py`.

1. Inventaría crear, editar, activar, desactivar y consultar historial por catálogo. Distingue catálogos operativos, referencias y pantallas informativas. Reutiliza contratos persistentes y devuelve el resultado del servidor antes de mostrar éxito.
2. Verifica autorizaciones, confirmación sensible cuando ya corresponda, referencias cruzadas y efectos en Empresa y Colaborador. Impide retirar entidades referenciadas si afectaría datos históricos. Si una acción carece de implementación, deja un estado explícito de consulta en esa vista.
3. Crea un sector ficticio, recarga y valida su presencia en el flujo consumidor. Repite con estructuras, contribuyentes, especialidades y los catálogos cuya edición se muestre. Comprueba edición simultánea y error de guardado sin éxito falso. Commit sugerido `fix: persistir los cambios de catálogos administrativos`.

### SAFE-24. Hacer medibles el dashboard y los planes de Administración

- [x] Asegurar que las cifras responden al periodo y a la pregunta indicada.

**Hallazgos.** Conversión a suscripción divide poblaciones distintas, incluye pruebas y recorta el porcentaje. El agregado de planes puede duplicar usuarios al contar suscripciones históricas o futuras. Se cuentan planes retirados como disponibles y la UI redondea precios con centavos. En el dashboard algunos errores producen resultados parciales o ceros.

**Puntos de entrada.** `backend/app/modules/admin/dashboard_metrics.py` y `plans.py`, `frontend/src/portal/admin/dashboard/AdminDashboardScreen.tsx` y `frontend/src/portal/admin/planes/AdminPlansScreen.tsx`.

1. Define cohorte y ventana para conversión, con alta que llega a suscripción válida entre las mismas cuentas del denominador. Distingue prueba, simulación y pago. Para uso por plan, cuenta usuarios únicos por estado en la fecha de corte, separando histórico y programado.
2. Define disponibilidad comercial a partir de los campos de publicación y venta efectivos. Conserva centavos y moneda. Presenta error parcial y periodo de referencia sin disfrazarlos de cero.
3. Prepara una cohorte de diez altas con dos pagos, una prueba y una cuenta que cambia de plan. Verifica el porcentaje, los totales antes y después de la vigencia, un plan retirado y USD 12,50. Añade fixture sin datos y fallo de carga. Commit sugerido `fix: corregir métricas, precios y disponibilidad de planes`.

### SAFE-25. Listar incidencias y auditoría sin perder resultados ni duplicarlos

- [ ] Hacer navegables las incidencias y la actividad más allá del primer lote. Implementado y probado en la rama de B (cursor, filtros y conteos en el servidor, redacción en detalle y exportación, alertas con hora de consulta, estados vacío, parcial y fallo completo distinguidos); solo falta la segunda revisión antes de marcar.

**Hallazgos.** Incidencias antiguas abiertas quedan fuera del contador si están lejos del último lote. Alertas de seguridad pueden quedar desactualizadas. Auditoría filtra sobre registros ya descargados, puede duplicar filas al reintentar y solo resume parte de los campos del cambio.

**Puntos de entrada.** `frontend/src/portal/admin/auditoria/AdminAuditScreen.tsx`, `AdminIncidentDrawer.tsx` y `AdminSecurityAlertsScreen.tsx`, `backend/tests/integration/api/test_admin_operations_audit.py` y el módulo de operaciones administrativas usado por estas pantallas.

1. Solicita al servidor conteos y filtros con alcance total del periodo, estado y permisos. Usa orden estable y cursor o paginación determinista. Al reintentar conserva el cursor anterior y evita duplicados por identidad. Añade actualización a alertas y marca la fecha de consulta.
2. Conserva los resúmenes para escaneo y agrega detalle de campos autorizados en el expediente. Respeta redacción de datos sensibles en UI y exportación. Distingue incidencia cerrada, error parcial, lista vacía y fallo completo.
3. Prueba una incidencia abierta anterior a los últimos 100 registros, filtro sobre elementos de una página no cargada y error al cargar una página intermedia seguido de reintento. Verifica igualdad entre contador, filas, detalle y exportación dentro del mismo alcance. Commit sugerido `fix: completar filtros, paginación y detalle de auditoría`.

### SAFE-26. Publicar comunicaciones y tutoriales que se puedan consumir

- [ ] Verificar publicación, persistencia y consumo de tutoriales. Implementado y probado en la rama de B: YouTube y Vimeo con su reproductor oficial; archivos con el reproductor nativo; enlace de salida si la reproducción embebida no está disponible o falla; controles alcanzables con teclado (`84ced86`); el admin ve cómo se reproducirá cada enlace y no puede guardar uno que el portal no abriría (`fa75bbb`); borrador, publicación, ocultamiento y audiencia persistidos y probados. Subtítulos: los dan los reproductores de YouTube y Vimeo; para archivos propios no hay campo de subtítulos en el modelo (fuera de alcance). Comunicaciones y plantillas siguen de solo lectura por D04; hay un backend listo en la rama local `codex/safe-b-comunicaciones`. Para marcar faltan la cabecera CSP en un despliegue real y la segunda revisión.

**Hallazgos.** Administración admite enlaces de página de YouTube o Vimeo y el portal intenta reproducirlos como archivos. El error no ofrece una salida clara. Hay acciones de catálogos editoriales y preferencias cuya conexión real debe quedar explícita.

**Puntos de entrada.** `backend/app/modules/admin/tutorials.py` y `backend/app/modules/tutorials/catalog.py`, `frontend/src/portal/admin/tutoriales/AdminTutorialDialog.tsx`, `frontend/src/portal/tutoriales/VideoModal.tsx`, `frontend/src/portal/colaborador/tutoriales/CollaboratorTutorialsScreen.tsx` y `frontend/src/portal/admin/contenido/AdminContentScreen.tsx`.

1. Valida el tipo de recurso. Reproduce archivos compatibles con el reproductor nativo y usa el mecanismo oficial de reproducción para plataformas permitidas. Ofrece un enlace de salida claro si la reproducción embebida no está disponible. Comprueba controles por teclado, subtítulos cuando estén disponibles y mensajes de error.
2. Verifica borrador, publicar, retirar, audiencia y persistencia para tutoriales y comunicaciones. Identifica qué plantillas son informativas, cuáles usa un evento de SAFE-20 y dónde se ven después de publicar. Evita rotular como enviado o publicado un contenido que todavía no llega al perfil destinatario.
3. Prueba un video válido de cada tipo admitido, URL inválida, bloqueo del proveedor, anuncio programado y contenido de Empresa o Colaborador que aparece solo para su audiencia. Commit sugerido `fix: publicar tutoriales reproducibles y contenido trazable`.

## Fase 6. Trabajo cotidiano de una MIPYME y cierre

### SAFE-27. Incorporar ingresos, egresos y proyección de caja

- [ ] Entregar un flujo mínimo de caja que funcione para una empresa con pocos datos. Implementación lista en `codex/safe-c-plan-admin-caja`; SAFE-27 queda pendiente de la puerta global de estilo porque Ruff incluye `backend/scripts/create_local_qa_admin.py`, archivo preexistente sin seguimiento que se conserva intacto.

**Evidencia de esta rama (2026-12-06).** La migración `0053_cash_flow`, API de empresa con CSRF/auditoría, ejecuciones y reversiones inmutables, proyección de 31 cierres diarios, deduplicación de obligaciones, CSV y pantalla Empresa `/app/caja` están implementados. Commits: `9bc33449` (persistencia), `29eafcbc` (API/proyección) y `2d023ba8` (interfaz). En `safe_test`, el backend integral ejecutó 901 pruebas aprobadas; mypy, compileall y Alembic heads/current pasaron. Ruff check/formato focalizados pasan en todos los archivos de SAFE-27. El chequeo global solo encontró cinco líneas largas/formato en el archivo local no seguido `backend/scripts/create_local_qa_admin.py`; no se modificó ni se agregó. Frontend: 697 pruebas, TypeScript, OpenAPI, lint (0 errores) y build aprobados. El ejemplo confirma USD 900 proyectados y USD 1.000 reales antes de ejecutar movimientos.

**Limitación.** Un cierre mensual muestra el desempeño pasado. La persona que debe decidir si puede pagar nómina, proveedores o impuestos necesita ingresos y egresos, fechas reales de cobro y pago y cuánto efectivo le queda proyectado. Obligar a empezar con estados financieros completos es una barrera para algunos negocios. [SRI, registro de ingresos y egresos](https://www.sri.gob.ec/web/intersri/voy-a-emprender-mi-negocio) · [IFRS para PYMES, flujo de efectivo](https://www.ifrs.org/content/dam/ifrs/supporting-implementation/2025-modules/module-7.pdf)

**Puntos de entrada.** `frontend/src/routes/empresa.tsx` y `frontend/src/portal/dashboard/`, `backend/app/api/v1/companies.py` y `backend/app/modules/finance/`. El módulo de caja puede vivir junto a Financiero, con entrada desde Dashboard y datos propios por empresa.

1. Define el flujo mínimo de registrar cobro o pago, programarlo como pendiente, marcarlo ejecutado y conciliarlo. Incluye fecha prevista, fecha efectiva, monto, moneda, concepto y estado. Conserva historial al corregir y separa los cierres financieros de una captura de caja. Define cómo evitar contar dos veces un egreso ya anotado que viene del calendario.
2. Expón saldo inicial, movimientos ejecutados y proyección de próximos 30 días. Usa el calendario verificado para obligaciones estimadas con su origen y grado de certeza. Deja visible el saldo proyectado por fecha y la falta de información. Para exportar, incluye la fecha de corte, los filtros y las columnas necesarias para usar el registro.
3. Ejecuta un ejemplo verificable con USD 1.000 iniciales, USD 500 por cobrar, USD 400 a proveedores y USD 200 de impuestos. Obtén USD 900 proyectados, con saldo real intacto hasta confirmar movimientos. Repite con cobro atrasado, corrección, monto tributario indeterminado, pago parcial y empresa sin cierres. Commit sugerido `feat: registrar movimientos y proyectar caja para mipymes`.

### SAFE-28. Validar correo y pagos en entornos propios de cada proveedor

- [x] Documentar y comprobar qué capacidades funcionan con las integraciones configuradas, y registrar que no hay proveedor externo habilitado.

**Limitación.** La auditoría verificó el buzón local y los cobros simulados. La configuración de despliegue carece del proveedor de pagos necesario para cobrar y no se comprobó entrega externa de correo.

**Puntos de entrada.** `backend/app/core/config.py`, `backend/app/modules/identity/`, `backend/app/modules/notifications/`, `backend/app/modules/billing/payment_gateway.py` y `payment_checkout.py`, `backend/app/modules/marketplace/payments.py`, `deploy/` y `README.md`.

1. Mantén modo demo, entorno de pruebas del proveedor y entorno operativo con estados distinguibles. Configura un destinatario controlado para correo de pruebas y credenciales de pruebas del proveedor de pago. Registra de forma separada decisiones de proveedor, requisitos y capacidades disponibles. Guarda secretos en la configuración prevista del entorno.
2. Verifica extremo a extremo verificación, activación, recuperación, entrega diferida y reintento. En pagos, verifica cita y suscripción con confirmación, rechazo, expiración, cancelación y reembolso, además de eventos repetidos y tardíos. Contrasta el estado del proveedor con el estado en SAFE.
3. Registra si quedó habilitada cada integración y qué evidencia existe. Si faltan accesos o configuración, deja el bloqueo explícito y conserva los estados de simulación o indisponibilidad. Para validar una operación real usa el procedimiento aprobado del entorno y registra el resultado sin publicar datos sensibles. Commit sugerido `chore: documentar y validar correo y pagos por entorno`.

### SAFE-29. Cerrar con una regresión de los tres perfiles y una verificación de release

- [ ] Confirmar las correcciones a través de rutas reales, estados, recargas y permisos.

**Puntos de entrada.** `frontend/e2e/`, `backend/tests/`, `README.md`, los inventarios de rutas en `frontend/src/routes/` y la matriz de cobertura de este plan.

1. En una base nueva, registra una Empresa desde el frontend, recorre Tour, selecciona plan, vuelve a ingresar y registra empresa. Completa dos cierres, una corrección, indicadores, obligaciones, recordatorios, simulación, caja, reserva y configuración. Ejecuta también cuenta sin empresa, empresa sin datos y cuenta ya poblada.
2. Postula un Colaborador con archivos ficticios, revísalo como Administrador, activa la cuenta, completa y publica el perfil, acepta y finaliza una cita, prueba rechazo y reembolso, y verifica reseñas, notificaciones, tutoriales y preferencias. Como Admin revisa usuarios y cierres de cuenta, catálogos, planes, contenido, incidencias, auditoría y seguridad con sus estados vacíos y poblados.
3. Por cada superficie de la matriz, comprueba carga, error recuperable, vacío, éxito real, persistencia y acceso por el rol correspondiente cuando aplique. Recorre formularios, filtros, tablas densas, gráficos, errores, modales y detalles. Verifica tema claro y oscuro, escritorio y móvil a 390 px, foco visible, teclado, etiquetas y contraste de textos relevantes. Revalida los criterios pendientes de Administración enumerados en SAFE-23–26 sin deshacer mejoras integradas. No reabre el rediseño completado. [W3C, WCAG 2.2](https://www.w3.org/TR/WCAG22/)
4. Ejecuta las puertas completas de ambos proyectos. Registra alcance y resultados por rol, limitaciones externas de SAFE-28, regresiones pendientes y responsable de cualquier bloqueo. Cierra los pasos únicamente con evidencia. Commit sugerido `test: verificar los flujos completos de los tres perfiles`.

## Matriz de trazabilidad

La matriz permite asignar cada hallazgo al paso que lo resuelve y seguir la cobertura de las vistas pequeñas. Los casos observados en navegador o API están descritos con valores en sus pasos. Las limitaciones detectadas por lectura se convierten en casos verificables al comenzar el paso.

| Superficie auditada | Hallazgo o límite que debe quedar cubierto | Pasos |
|---|---|---|
| Suite, seeder, versiones de base e inventario | Limpieza tras onboarding, cinco fallos persistentes, 17 dependientes de datos compartidos y excepción del buzón local | SAFE-01 |
| Empresa, carga y retoma | Conceptos personalizados y tipados, cero frente a ausencia, futuro, vacío, datos mínimos y cierre elegible | SAFE-02, SAFE-06 |
| Empresa, detalle financiero | Balance, resultados, flujo y complementarios, ratios, diagnóstico, comparación e historial de correcciones | SAFE-06–09 |
| Empresa, Dashboard e Indicadores | Salud, KPIs, evolución, alertas, recomendaciones, semáforos, principales, Todos, comparación y coherencia entre cálculos | SAFE-07–09, SAFE-14 |
| Empresa, Tour y plan inicial | Primera visita, siete módulos, repetición, omitir, tema, ayudas, teclado, guardado de avance y recuperación | SAFE-10, SAFE-21 |
| Empresa, registro y Mi Empresa | Datos generales, estructura, RUC, revisión, régimen, contacto y representante, provincia, edición sensible y tamaño | SAFE-11, SAFE-14 |
| Empresa, obligaciones | Reglas vigentes, periodicidades, feriados, perfil, calendario, próximos 30 días, detalle, base, monto, cumplimiento y recordatorios | SAFE-12–15, SAFE-20 |
| Empresa, simulador | Variables, contratación, ventas, gráficos, unidades, historial, detalle y parámetros de Administración | SAFE-16 |
| Empresa, Marketplace | Resultados, ficha, reseñas, filtros, pasos de reserva, cobro, solicitudes, seguimiento, conflictos y reembolso | SAFE-03–05, SAFE-20, SAFE-28 |
| Empresa, Plan | Uso y permisos, ciclo, cambios de plan, métodos, renovación, cancelación e historial | SAFE-21, SAFE-24, SAFE-28 |
| Empresa y Colaborador, cuenta | Notificaciones, alertas, preferencias, seguridad, datos, exportación, solicitud de cierre y tutoriales | SAFE-18–21, SAFE-26, SAFE-29 |
| Colaborador, alta y perfil | Datos personales, licencia, CV, foto, disponibilidad, consentimiento, vista previa, publicación y reseñas | SAFE-04, SAFE-05, SAFE-17–19 |
| Colaborador, operación | Dashboard de rendimiento, aceptación, agenda, zona, cita presencial/virtual, rechazo, expiración y avisos | SAFE-03–05, SAFE-20, SAFE-29 |
| Administración, Usuarios | Empresas, Colaboradores, postulaciones, usuarios sin empresa, solicitudes de eliminación y detalles | SAFE-18, SAFE-19, SAFE-20, SAFE-29 |
| Administración, Parámetros | Tributarios, indicadores, magnitudes, benchmarks, simulador, catálogos base y su historial | SAFE-02, SAFE-09, SAFE-12, SAFE-13, SAFE-16, SAFE-23 |
| Administración, Planes y Dashboard | Planes y límites, métricas, permisos por rol, conversión, periodos y errores parciales | SAFE-21, SAFE-24, SAFE-29 |
| Administración, Incidencias y seguridad | Incidencias, actividad, auditoría, alertas, filtros, detalle y exportación | SAFE-20, SAFE-25, SAFE-29 |
| Administración, contenido y configuración | Comunicaciones, plantillas, video, control de audiencia, preferencias y cuenta con MFA | SAFE-20, SAFE-26, SAFE-29 |
| Público | Inicio, cómo funciona, planes, acerca, trabaja con SAFE, contacto, términos, privacidad, alta, ingreso, activación y recuperación | SAFE-17, SAFE-18, SAFE-22, SAFE-29 |
| Uso cotidiano de una MIPYME | Captura ligera, cobros, pagos pendientes, proyección, registro y exportación | SAFE-27 |
| Verificación de servicios y diseño | Correo y cobro externo, estados cuando faltan servicios, regresión visual y funcional por rol | SAFE-28, SAFE-29 |
