# Informe final de QA — SAFE

- **Fecha:** 24 de noviembre de 2026
- **Base revisada:** `706f0cc` (`origin/main` después del pull)
- **Rama:** `codex/qa-final-safe`
- **Fuente de hallazgos:** `QA_FINAL_SAFE.md` (601 líneas, leído completo)

## Resultado

Se confirmaron y corrigieron los defectos reproducibles del reporte en Marketplace, colaborador, administración y operaciones. La revalidación final cubrió Firefox, WebKit, Chrome y Edge; no queda abierto ningún bug confirmado de esos flujos dentro del alcance probado. Se detallan al final las limitaciones de restauración de PostgreSQL, la validación de fórmulas y la exportación de horarios para que no se confundan con arreglos verificados.

El informe adjunto se usó como evidencia de QA, no como instrucciones para cambiar datos. Todas las pruebas con escritura se limitaron a `safe_test` local y sus fixtures sintéticos. No se alteró `safe_dev`, producción ni las cuentas QA anteriores.

## Capturas de evidencia

Capturas del acceso y de los portales después de ejecutar los flujos de prueba con datos sintéticos.

![Formulario de acceso de SAFE](screenshots/01-login.png)

![Dashboard de colaborador en Firefox](screenshots/collaborator-firefox.jpeg)

![Dashboard de empresa tras el registro QA](screenshots/email-firefox.jpeg)

## Incidencias de esta revalidación y causa

| Hallazgo | Causa confirmada | Corrección y verificación |
|---|---|---|
| Nombre de CV descargado como genérico en WebKit | El `Content-Disposition` solo incluía `filename*`; WebKit no lo usaba como nombre sugerido en esa descarga. | Se añadió un `filename` ASCII seguro junto al nombre UTF-8 extendido. La revisión de postulación verifica el nombre descargado; pasó en los cuatro motores. |
| El foco quedaba en `body` al cerrar el diálogo de servicio con mouse | En ese recorrido `document.activeElement` era `body`; la limpieza lo trataba como foco anterior válido y no aplicaba el encabezado alternativo. | Se restaura el foco en el siguiente frame, se descarta `body`/`documentElement` y se enfoca el encabezado si no hay otro diálogo modal. Regresión de unidad incluida; frontend completo pasó. |
| Solicitudes API canceladas en el barrido de rutas | `networkidle` podía ocurrir antes de que React disparara las llamadas del dashboard; el propio test navegaba enseguida a otra ruta y cancelaba las llamadas pendientes. | El runner espera las respuestas del dashboard según el perfil al iniciar sesión, entrar al dashboard o volver a él después de una redirección. El barrido completo pasó en los cuatro motores. |
| Error de interfaz intermitente al abrir auditoría en Firefox | La prueba navegaba a auditoría inmediatamente al recibir HTTP 200 del login, antes de que la ruta de aterrizaje cargara su pantalla diferida. El error estaba en el stack `Lazy`, sin `pageerror`; no se reprodujo como defecto de negocio al aislar el flujo. | Se espera URL del portal, encabezado visible y ausencia de la pantalla de error antes de seguir; el logger de consola conserva el objeto y el stack completos. El caso aislado de Firefox pasó después del ajuste y las suites WebKit, Chrome y Edge pasaron completas. |
| Puertas estáticas de backend en rojo | Quedaban 13 archivos sin el formato Ruff actual, una consulta SQL superaba el límite de línea y Mypy no podía inferir que `proposed_windows` era lista en la rama que guarda disponibilidad. | Se aplicó Ruff, se partió el literal SQL y se condicionó el guardado sobre `proposed_windows is not None`. Las 7 puertas de `backend/check.py` pasaron. |

## Persona 2 y Marketplace

| Hallazgo | Veredicto y causa | Corrección / evidencia |
|---|---|---|
| **P2-1 — disponibilidad del perfil** | Confirmado: el perfil podía seguir visible al perder su último horario o servicio activo. | `761b20e`, `b7cba54`. Se oculta del Marketplace cuando ya no cumple las condiciones; pruebas de perfil, horarios y servicios. |
| **P2-2 — finalizar cita y habilitar reseña** | Confirmado: una solicitud sin estado apto no seguía el conflicto de estado esperado. | `000614a`. La API valida titularidad, rol, cita confirmada, hora de fin, concurrencia y reseña; suites de solicitudes y respuestas. |
| **Cuenta eliminada con perfil profesional visible** | Confirmado como riesgo de visibilidad residual. | `8475801`. La baja desactiva el perfil y su disponibilidad; el integrity audit cubre el vínculo entre cuenta y perfil. |
| **Experiencia nula** | Confirmado: `null` podía mostrarse como `0 años`. | `ff2f82b`, `697f2d5`. Ahora aparece “No indicada”; pruebas de perfil y tarjeta pública. |
| **Perfil público y datos sensibles** | No se reproduce filtración en perfil público: correo, teléfono, licencia e ID de usuario quedan fuera; el CV depende de su autorización. | Pruebas de API y perfil público. La postulación requiere ClamAV: es un requisito de inspección de archivos y Compose ya incorpora el scanner; no se agregó un bypass. |
| **Horarios retenidos / pago vencido (P1-M6)** | La retención vence y bloquea el checkout tardío; el estado histórico `PENDIENTE_PAGO` permanece para conservar la solicitud. No se trata de una reserva vigente. | `9c7fcbe`. UI identifica “Retención vencida”; API responde conflicto al intentar pagar y permite volver a escoger horario. No se muta el historial automáticamente. |
| **Enlace de activación / recuperación** | Los tokens se verifican con expiración y uso único; los recorridos de activación y contraseña tienen cobertura backend y navegador. | Tests de activación, recuperación y aprobación administrativa; no se reutilizaron tokens de cuentas existentes. |

Otros resultados revisados: los horarios contiguos no se tratan como solapados y la API rechaza cruces; los datos de postulación son referenciales y la persona colaboradora confirma disponibilidad después de activar su cuenta. La exportación de datos aún no incluye horarios configurados: se deja como posible mejora de portabilidad, no se cambió porque no hay contrato de exportación que la exija.

## Persona 1, empresa y simulador

| Hallazgo | Veredicto y causa | Corrección / evidencia |
|---|---|---|
| **P1-M1 — retomar pago pendiente** | Confirmado: el seguimiento no permitía continuar una solicitud pendiente de pago. | `6a21f94`. El seguimiento recupera la ruta de pago y conserva los estados de pago. |
| **P1-M2 — coordinar reunión** | Confirmado: no había forma de registrar el enlace virtual tras aceptar. | `4b3bf65`. El colaborador puede añadir `enlace_reunion`; la API lo valida y el seguimiento de empresa lo muestra. |
| **P1-M3 — signo del simulador** | Confirmado: el signo negativo aparecía después del símbolo de moneda. | `d03e478`. Ahora se representa `-$…`. |
| **P1-M4 — escenario QA visible** | Comportamiento esperado: un escenario publicado aparece para empresas; la limpieza consiste en despublicarlo al terminar. | No se cambió la regla de publicación. El escenario de la prueba automatizada es desechable y se elimina al finalizar. No se tocó el escenario previo de `safe_dev`. |
| **P1-M5 — texto de reseña y experiencia** | Confirmado: singular incorrecto y nulo presentado como cero. | `ff2f82b`, `697f2d5`. Pruebas cubren `1 reseña` y experiencia no indicada. |
| **Estado de solicitud y datos públicos** | No se encontró exposición de contacto antes de liberarlo; el contacto aparece al cumplir el estado de negocio. El pago rechazado y los holds expirados bloquean el siguiente paso. | Pruebas de API y E2E de marketplace, pagos, citas y reseñas. |

## Persona 3 — Administración

| Hallazgo | Veredicto y causa | Corrección / evidencia |
|---|---|---|
| **P3-1 — relaciones de reglas con catálogos demo** | Confirmado: el formulario usaba IDs de `semilla.json`, incompatibles con los UUID reales. | `d724f79`. Los selectores se alimentan desde catálogos vivos y usan IDs del backend; pruebas de catálogo y reglas normativas. |
| **P3-2 — historial demo, autor, detalle y fecha** | Confirmado: el autor era fijo, había una fila demostrativa y una fecha sin hora podía retroceder por zona horaria. | `19cceaf`. Se muestran auditorías persistidas, autor real, detalle y fecha local correcta; la suite de parámetros comprueba que no aparezca Emilio Pino. |
| **P3-3 — no se generaban incidencias** | Confirmado en la versión anterior: no había productor en backend. La ausencia de incidencias para errores esperados 4xx no es un bug. | `109766d`. Fallos 5xx elegibles generan incidentes redactados, correlacionados y deduplicados; los 4xx previsibles se excluyen. Pruebas cubren ambos casos. Si la base está caída, no puede persistirse el incidente en esa misma base. |
| **Tarjetas Empresas/Colaboradores en “Solicitudes”, “Eliminación” y “Usuarios sin empresa”** | Confirmado adicionalmente: cada total dependía de haber abierto antes su lista; el acceso directo dejaba `—` porque no se consultaban esos endpoints. | `7717fba`. Se consultan totales con páginas de una fila cuando la pestaña activa no aporta el total. La regresión primero falló por cero llamadas y luego pasó con los dos valores. |
| **Especialidad repetida** | No se reproduce con el caso del reporte: el área no se duplica cuando ya es la especialidad principal. | Test `does not repeat the area when it is already the primary specialty` en `AdminUsersScreen.test.tsx`. |
| **Plan programado / estado de empresa vs. cuenta** | Confirmado que la pantalla debía distinguir ambas cosas y mostrar el cambio de plan futuro. | `dbdd001`. La tabla separa estado de empresa y estado de cuenta, y muestra el plan programado. |
| **Tildes TOTP, aviso de contraseña y reintento MFA** | Confirmados y corregidos: mensajes localizados, aviso post-cambio y reintento de step-up que no obliga a esperar un código cuando la autorización sigue vigente. | `b1cfdad`, `39d382e`, `815f52f`; tests de login y MFA. |
| **Tamaño, publicación de escenario y demás textos** | Errores de presentación confirmados y corregidos. | `0a706b3` localiza tamaños de empresa; `4b6fce8` aclara que publicar equivale a activar el escenario y sus requisitos. |

La fecha futura de una regla evita cambios retroactivos. Una fórmula tributaria que no haya sido validada se conserva inactiva para la aplicación de obligaciones; es una barrera de seguridad, aunque aún falta un flujo administrativo de validación de fórmulas. Los benchmarks vacíos procedían de una tabla sin filas en la base usada y no prueban un defecto de renderizado. El reporte no llegó a probar con teclado el selector de frecuencia, así que no se afirma un fallo de accesibilidad.

## Operaciones

- **OPS-1:** el runbook explica confiar la CA local de Caddy antes de abrir HTTPS (`141a8d0`).
- **OPS-2:** los estados 503 de indicadores y finanzas muestran error recuperable/reintento (`aa8107e`).
- **OPS-3:** el rollback documenta también el worker (`141a8d0`).
- **OPS-4:** el worker registra actividad y las preferencias reactivadas vuelven a participar en el barrido (`b9e6c3e`, `44081f7`).
- **OPS-5:** el integrity audit verifica 19 invariantes; la última corrida dio 0 errores y 0 avisos (`8475801` y E2E).
- **OPS-6:** el backup fija una locale estable (`20f64f1`). La restauración completa no pudo verificarse de nuevo en este sandbox Windows; ver limitación abajo.

### Límite del ensayo de restauración

El informe fuente registró una restauración previa de 66 tablas y 189 filas en otro entorno. En esta corrida se validó `safe_test` local, se creó el dump, se comprobó su lista y checksum, y `initdb` funcionó con un directorio creado por PowerShell. `initdb` falla con directorios creados por Python bajo la ACL aislada del sandbox, y el intento con directorio temporal apto llega a `pg_ctl` pero Windows responde “Acceso denegado” al iniciar el servidor temporal. Por eso aquí **no se declara `restore_verified`**. La evidencia apunta a permisos del sandbox/servicio PostgreSQL en Windows, no a un fallo reproducido de backup; se debe repetir en Linux/CI o Windows fuera de este sandbox.

## Verificación ejecutada

| Verificación | Resultado |
|---|---|
| Backend | 710/710 pasaron en `safe_test`. `backend/check.py`: 7/7 puertas en verde (Ruff, formato, Mypy, compileall, pytest y Alembic heads/current). |
| Frontend unitario | Vitest: 87 archivos, 467/467 tests pasaron. |
| Contrato API | `npm run api:check`: artefactos OpenAPI actualizados. |
| Lint frontend | `npm run lint`: 0 errores, 56 advertencias preexistentes en el repositorio. |
| Build de producción | `npm run build:ci` pasó; 2.435 módulos transformados. |
| Playwright — Firefox | 65/65, build de producción, 12,9 min. |
| Playwright — WebKit | 65/65, build de producción, 10,7 min. |
| Playwright — Chrome | 65/65, build de producción, 10,0 min. |
| Playwright — Edge | 65/65, build de producción, 9,8 min. |
| Revalidaciones enfocadas | Multi-perfil Firefox: 5/5; auditoría operativa MFA Firefox tras el último ajuste: 1/1. |
| Integridad tras E2E | Cada corrida completa: 19 invariantes, 0 errores, 0 advertencias; los fixtures descartables se limpiaron. |

Las corridas Playwright usaron `--all --production`; suman 260 pasos de navegador aprobados. Los únicos estados 401/403 esperados fueron desafíos MFA, sesiones anónimas y controles de acceso entre perfiles. Las cancelaciones de solicitudes iniciales se corrigieron en la sincronización del runner y ya no aparecen en los barridos finales.

## Commits de puntos de retorno

Cada cambio de código quedó en un commit enfocado, en orden desde `706f0cc`:

`761b20e`, `b7cba54`, `000614a`, `d724f79`, `19cceaf`, `d03e478`, `109766d`, `8475801`, `9c7fcbe`, `4b3bf65`, `0840470`, `116e6fb`, `23903a4`, `6a21f94`, `b1cfdad`, `dbdd001`, `39d382e`, `4b6fce8`, `0a706b3`, `ff2f82b`, `aa8107e`, `20f64f1`, `815f52f`, `44081f7`, `b9e6c3e`, `141a8d0`, `9cb0a7d`, `1705ae2`, `c87b87e`, `697f2d5`, `7717fba`, `9a395dc`, `b141c38`, `5f13fba`, `d63e1d2`, `4aa206a`, `254f533`.

Las capturas quedan en `docs/qa-final-safe/screenshots/`: acceso, dashboard de colaborador y dashboard de empresa posterior al registro QA. No se guardó una captura defectuosa de la portada estática: sin API conectada mostraba un error de catálogo que no representaba el build en ejecución.
