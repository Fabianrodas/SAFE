# Informe de verificación independiente de SAFE

- **Fecha:** 2026-12-07.
- **Base:** `main` en `3673d0cd` (después de `git pull`).
- **Equipo:** macOS. Un agente coordinador (Opus) y tres agentes de ejecución (Sonnet): pruebas automáticas, revisión estática de commits y pruebas, y revisión manual de navegador.
- **Fuente de verdad:** `VERIFICACION_SAFE.md`.

**Reglas de datos que se respetaron:**
- `check.py` y el E2E corrieron solo contra `safe_test`. Antes de cada corrida se comprobó el nombre de la base sin imprimir la URL.
- La revisión manual se hizo sobre `safe_dev`, migrada con `alembic upgrade head`. Aplicó `0054`, `0055` y `0056`; la base estaba en `0053`.
- No se ejecutó `seed_demo.py --reset-runtime`, porque borra los datos de operación de `safe_dev` (ver SAFE-01).
- Los datos de prueba creados en `safe_dev` se borraron y lo modificado se restauró (§6).

---

## 1. Resultados de la sección 2 (verificación automática)

| Paso | Comando usado | Referencia | Resultado real | Estado |
|---|---|---|---|---|
| Backend completo | `cd backend && .venv/bin/python check.py` (con `safe_test`) | 7/7 | **5/7**. Fallan `ruff check` (5 × E501) y `ruff format` (1 archivo). Las dos fallas vienen **solo** de `backend/scripts/create_local_qa_admin.py`, un archivo local **sin trackear** que no está en `main`. Sin ese archivo, el código del repo pasa las 7 puertas: mypy, compileall, pytest, alembic heads y alembic current dan verde | OK para el código de `main` (ver F2) |
| Tipos | `npx tsc -b` | Sin errores | Sin errores | OK |
| Lint | `npm run lint` | 0 errores y 79 avisos | 0 errores y 79 avisos | OK |
| Contrato OpenAPI | `npm run api:check` | «OpenAPI artifacts are up to date.» | Igual | OK |
| Unitarias | `npm run test:run -- --maxWorkers=3` | 139 archivos y 725 pruebas | 139 archivos y 725 pruebas aprobadas | OK |
| Build | `npm run build` (salida en un directorio aparte para no pisar el del E2E) | Sin aviso de 500 kB; `index` ≈ 365 kB y `react` ≈ 182 kB | Sin aviso; `index-*.js` de 365,47 kB y `react-*.js` de 182,32 kB | OK |
| E2E | `cd backend && .venv/bin/python -m tests.e2e.run_collaborator_browser --all` (con `safe_test`) | 88 aprobadas y 1 omitida; auditoría de 20 invariantes limpia; «fixtures cleaned» | **85 aprobadas, 3 fallidas y 1 omitida** (`local-account-email`, la esperada), en 10,9 min. Aparece «fixtures cleaned». **No se imprimió la línea «Integrity audit…»**, porque el runner solo la muestra si el navegador termina en verde | **Falla** (ver F3) |
| Vulnerabilidades npm | `npm audit` | 0 | `found 0 vulnerabilities` | OK |
| Vulnerabilidades Python | `uv lock --check`; `uv export --frozen --extra security --extra dev --no-hashes --no-emit-project > req.txt`; `uvx pip-audit -r req.txt` | Lock consistente y sin hallazgos | Lock consistente (114 paquetes) y «No known vulnerabilities found» | OK |

**Repeticiones de los specs E2E que fallaron:**
1. El agente de pruebas repitió los 3 specs con `--spec`:
   - `collaborator-requests`: pasó.
   - `collaborator-profile` y `collaborator-services`: volvieron a fallar.
2. El coordinador repitió `collaborator-profile` y `collaborator-services` sin carga paralela:
   - `collaborator-profile`: pasó (3 pruebas aprobadas).
   - `collaborator-services`: volvió a fallar en la misma línea.

---

## 2. Primer plan: SAFE-01 a SAFE-29

**Cómo leer la tabla.**
- **Commits y pruebas:** todos los hashes citados en la guía existen y son ancestros de `main`. Todos los archivos de prueba citados existen. Se comprobó con `git cat-file`, `git merge-base --is-ancestor` y búsquedas en el repo.
- **«Falla» y «No verificable»:** solo se refieren a la verificación manual.
- **No verificable:** casi siempre significa que la verificación exige escrituras en `safe_dev` que no se pueden revertir con exactitud, o que los datos demo no tienen el caso. En esos ítems la cobertura viene de las suites automáticas, que pasaron (pytest dentro de `check.py`, Vitest y el E2E salvo F3).

Evidencia manual: scripts y capturas en `/private/tmp/claude-501/s/420902796976/scratchpad/browser/` (capturas en `shots/`).

| Ítem | Resultado | Evidencia | Observaciones |
|---|---|---|---|
| SAFE-01 | No verificable (manual) | `test_demo_reset.py` en pytest (verde) | La verificación manual exige `--reset-runtime` sobre `safe_dev`, que borra sus datos de operación. No se ejecutó sin tu autorización |
| SAFE-02 | OK parcial | `s6.js`, `s6-draft-reload.png` | Tras recargar el borrador, se conservan Activo, Pasivo y Patrimonio. No se guardaron borradores nuevos |
| SAFE-03 | No verificable (manual) | `test_marketplace_reservations.py`, E2E `marketplace-search` | Reservar un turno consume capacidad y no es reversible limpiamente |
| SAFE-04 | No verificable (manual) | E2E `collaborator-requests`, `collaborator-responses` y `marketplace-request-lifecycle` | Aceptar, proponer otro horario y finalizar alteran el flujo demo |
| SAFE-05 | OK | `s2-05-empty.png` | Un filtro sin resultados muestra el estado vacío y, al limpiarlo, la lista vuelve |
| SAFE-06 | No verificable (manual) | `test_financial_confirmation.py` | Los datos demo no tienen ningún cierre incompleto |
| SAFE-07 | OK parcial | `s1-empresa_app_indicadores_comparar.png` | Solo se ofrecen cierres vigentes y el borrador de noviembre no aparece |
| SAFE-08 | OK | `s1-texts.json` | Ingresos de $52.200, utilidad de $15.500 y capital de trabajo de $19.200 coinciden en Dashboard y Financiero. «17 saludables, 5 en atención y 1 en riesgo» coincide en Dashboard e Indicadores |
| SAFE-09 | OK parcial | `s1-empresa_app_indicadores_todos.png` | Se listan 23 indicadores con «Regla usada · v1.0». El versionado por cambio del admin no se probó a mano |
| SAFE-10 | OK parcial | `s5.js` | Con `empresa-vacia`, recargar conserva el paso del recorrido |
| SAFE-11 | OK parcial | `s2-11-validation.png` | Con el nombre comercial vacío, «Guardar» marca los errores |
| SAFE-12 | No verificable (manual) | `test_normative_rule_publication.py`, E2E `admin-normative-workflow` | Publicar una regla modifica datos compartidos |
| SAFE-13 | No verificable (manual) | `test_obligation_calendar.py`, E2E `obligations` | Las 4 obligaciones demo son `LEGACY_SIN_VERSION`; regenerarlas modificaría datos |
| SAFE-14 | No verificable (manual) | `test_obligation_reconciliation.py` | Cambiar el régimen no es reversible con exactitud |
| SAFE-15 | OK | `s5-oblig-detail.png` | El detalle explica el origen del monto («Pendiente de revisión») y que no se programan avisos sin una fecha validada |
| SAFE-16 | OK parcial | `s5-sim-detail.png` | El historial pagina y el detalle muestra unidades. SBU 2026 no se probó en una simulación nueva |
| SAFE-17 | OK | `s2-17-retained.png` | Un envío vacío marca los campos obligatorios. Los datos y el archivo sobreviven a la visita a Privacidad. El escáner falla en modo cerrado (503) |
| SAFE-18 | OK | `s2-18-recuperar.png`; E2E con el build de producción | En dev, `/recuperar` muestra «Abrir enlace del buzón local». En producción, el spec `local-account-email` se omite tal como está previsto |
| SAFE-19 | OK | `s1-texts.json` | La foto y el CV explican por qué no se pueden reemplazar todavía. `/app/configuracion/cuenta` no habla de «empresas». La prueba citada `test_approval_transfers_…` está en `test_admin_applications.py:596`, no en `test_profile_transfer.py` |
| SAFE-20 | OK parcial · **ver F1** | Prioridades 2 y 3 | Comprobado: destino, contador que baja, deduplicación y canal interno. **La bandeja del colaborador demo da 500** por los datos semilla (F1) |
| SAFE-21 | No verificable (manual) | E2E `subscription` y `payment-methods` | La Empresa demo tiene un plan ACTIVO real, no simulado |
| SAFE-22 | OK | `s2d-contacto.png` | `/login` no muestra Google. El CTA de planes lleva a `/signup?plan=…`. `/contacto` conserva el borrador y confirma con un número de referencia |
| SAFE-23 | No verificable (manual) | `test_admin_master_catalog.py`, E2E `admin-normative-catalog` | Editar catálogos modifica datos compartidos |
| SAFE-24 | OK parcial | `s2b.js` | Los rangos de 3, 6 y 12 meses cambian. Con datos solo desde octubre, las lecturas son idénticas en los tres |
| SAFE-25 | OK · guía desactualizada | `s3-25-*.png` | Ya no hay «Cargar más», sino un paginador numérico. Las 9 páginas dan 64 filas, igual al total, sin repetidas ni perdidas. `?incidencia=` abre el detalle |
| SAFE-26 | OK | `s4-empresa-player.png` | Tutorial de YouTube publicado con MFA; Empresa lo reproduce con `youtube-nocookie` y «Abrir en YouTube». Luego se borró. La guía no cita `b07af596` (reproductor) ni `1dadee72` (CSP) |
| SAFE-27 | No verificable (manual) | `test_cash_flow.py` (ejemplo de 900, líneas 157, 180 y 247) | Registrar movimientos modifica datos. La pantalla muestra «Saldo real» y «Saldo proyectado a 30 días»; el cálculo usa 31 cierres diarios |
| SAFE-28 | OK | `README.md` y `docs/README.md` | El estado por entorno está documentado (`SAFE_MOCK`, buzón local) |
| SAFE-29 | Falla parcial | §1 | Regresión completa: 5/7 por un archivo local y E2E con 85/88 (F2 y F3) |

## 3. Segundo plan (§4 de la guía)

| Ítem | Resultado | Evidencia | Observaciones |
|---|---|---|---|
| §4.1 `fdb7b1fd` desborde móvil | OK | `p4.js`, `shots/p4-results.json` | `scrollWidth - innerWidth = 0` en 11 rutas de Empresa, Colaborador, Admin y páginas públicas |
| §4.1 `2ccdbb32` y `.gitattributes` | OK | `git show --stat` | Cambia 10 archivos de spec; la guía dice «16 specs», que probablemente cuenta pruebas y no archivos |
| §4.1 `e8f37463` E2E con el build de producción | OK | Log del E2E | El runner admite `--dev`, `--all` y `--spec` |
| §4.2 Avisos de Administración | **OK** | `p1a.js`–`p1d.js`, `p1*-*.png` | Detalle debajo de la tabla |
| §4.3 Recordatorio de cita 24 h | **OK** | `p2a.js`, `poll.out`, `p2-*.png`, consultas a la base | Detalle debajo de la tabla |
| §4.4 Comunicaciones | **OK** | `p3*.js`, `p3-*.png` | Detalle debajo de la tabla |
| §4.5 Verificaciones sin código | OK | Ver SAFE-17 a SAFE-27 | La carrera de postulaciones simultáneas sigue anotada como riesgo menor |
| §4.6 Dependencias `eb18b233` | OK | `npm audit` y `pip-audit` | 0 vulnerabilidades |
| §4.7 Bundle y LazyMotion `994d8375` | **OK** | `p5.js`, `p5b.js`, `p5*-*.png`; búsqueda estática | Detalle debajo de la tabla |

**§4.2 Avisos de Administración.**
- La campana del admin mostró «Nueva postulación profesional» y «Nueva incidencia operativa», con contador 2.
- La incidencia se generó de verdad: el 503 del escáner provocó `SAFEOPS…` con un aviso para cada uno de los 3 admins activos.
- El aviso de postulación se insertó con `notify_admins`, como indica la guía, porque el escáner local no está disponible.
- «Abrir» en la postulación lleva a Postulaciones con el expediente abierto, la URL queda limpia y el contador baja.
- `?incidencia=CÓDIGO` abre esa incidencia y limpia la URL.
- Cada aviso dejó su correo en la outbox.

**§4.3 Recordatorio de cita 24 h.**
- Una cita CONFIRMADA movida a ahora + 2 h generó, en menos de 60 s, 1 aviso para la Empresa y 1 para el Colaborador, cada uno con destino a su solicitud.
- Tres ciclos después no había duplicados.
- Tras reprogramarla a ahora + 3 h llegó un aviso nuevo a cada parte: 2 y 2 en total.
- La reprogramación se hizo por SQL, no con el flujo de proponer y aceptar. Ese flujo está cubierto por `test_appointment_reminders.py`.

**§4.4 Comunicaciones.**
- El flujo completo funciona en la UI, cada paso con MFA: borrador, edición, «Publicar y enviar» y «Archivar».
- Destinatarios guardados: 3.
- La Empresa lo recibió como `COMUNICADO` y los colaboradores como `PRODUCT_UPDATES`, una vez cada uno.
- Una segunda publicación por API responde **409** y la UI oculta los botones Publicar y Editar.
- La pestaña Plantillas dice «solo lectura».

**§4.7 Bundle y LazyMotion.**
- No hubo ningún error de LazyMotion en Dashboard, Financiero (6 meses, 12 meses y Todo), las 8 ayudas (i), Indicadores principales (reordenamiento) ni en el modo oscuro.
- No queda ningún `motion.*` en `frontend/src`.
- El anillo de salud no se dibuja con los datos demo, porque el puntaje está pendiente de validación.

## 4. Lista de la sección 5

- [ ] §2 completa con los mismos resultados. **No**: E2E con 85/88 (F3); `check.py` 5/7 solo por un archivo sin trackear (F2). El resto coincide: 725/725, 0 vulnerabilidades y sin aviso de bundle.
- [x] `alembic heads` = `0056_communications`, y `alembic upgrade head` sobre `safe_dev` no falla (pasó de `0053` a `0056`).
- [x] La campana del admin recibe postulaciones e incidencias, y los enlaces profundos abren el detalle.
- [x] El recordatorio de cita llega a ambas partes una vez y otra vez tras reprogramar.
- [x] Una comunicación publicada llega a Empresa y Colaborador una sola vez. Para verla en la campana del colaborador demo hubo que esquivar F1.
- [x] En móvil (390 px) no hay desborde en `/`, `/planes`, `/login`, `/app/dashboard`, `/app/financiero`, `/app/marketplace` ni `/app/configuracion`.
- [x] Las animaciones funcionan y la consola no tiene errores de `LazyMotion`.

## 5. Sección 6 (no verificada, solo confirmado que sigue documentada)

Siguen documentados como pendientes en `VERIFICACION_SAFE.md` §6, `README.md` y `docs/README.md`:
- La CSP en un despliegue real. `deploy/Caddyfile:25` incluye `youtube-nocookie` y `player.vimeo.com`.
- Los proveedores externos de correo y pago (`SAFE_MOCK` y `SAFE_PAYMENT_PROVIDER=NONE`).
- Los 79 avisos de lint.
- El índice único para postulaciones simultáneas.
- Dependabot.

---

## 6. Fallas

### F1. La bandeja del colaborador demo responde 500 (defecto real en los datos semilla, con fragilidad del producto)

**Reproducir:**
1. Sobre `safe_dev` sembrada con `seed_demo.py`, entra como `colaborador@safe.ec`.
2. Abre la campana. Aparece «Ocurrió un error inesperado» y `GET /api/v1/collaborators/me/notifications` responde 500 `INTERNAL_ERROR`.
3. Ya existía una incidencia abierta por esto desde el 25 de noviembre (`SAFEOPSD276C4533697`, «Error HTTP 500 en collaborators»).

**Causa:**
- `backend/scripts/seed_demo.py` (alrededor de la línea 1149) inserta las notificaciones del colaborador con `tipo='DEMO'`.
- `backend/app/modules/collaborators/notifications.py:183` construye `CollaboratorNotification(tipo=row["tipo"])`, cuyo tipo es el enum `CollaboratorNotificationCategory`. Ese enum solo admite NEW_REQUEST, APPOINTMENT_REMINDER, CANCELLATION_RESCHEDULE, NEW_REVIEW y PRODUCT_UPDATES.
- Una sola fila con un tipo desconocido rompe la bandeja completa.
- Las pruebas no lo detectan porque no usan el seeder demo.

**Corrección propuesta:**
1. Sembrar categorías válidas, por ejemplo NEW_REQUEST, APPOINTMENT_REMINDER y NEW_REVIEW.
2. Agregar una prueba que cargue el seeder y abra la bandeja.
3. Opcional: que la lectura tolere tipos desconocidos (omitirlos o registrarlos) en lugar de fallar entera.

**Efecto en la verificación:** para ver la campana del colaborador en §4.3 y §4.4, el agente cambió temporalmente el tipo de esos 3 avisos demo y después lo restauró.

### F2. `check.py` da 5/7 por un archivo local sin trackear (no es defecto de `main`)

**Reproducir:** `cd backend && .venv/bin/python -m ruff check .` da 5 errores E501 en `scripts/create_local_qa_admin.py` (líneas 22, 24, 40, 44 y 73), y `ruff format --check .` señala ese mismo archivo.

**Causa:** el archivo aparece como `??` en `git status`. Es un script local de QA que no forma parte de `3673d0cd`, y `check.py` analiza todo `backend/`.

**Corrección propuesta:**
- Si se va a versionar, pasarle `ruff format` y partir las líneas largas.
- Si no, sacarlo de `backend/` o ignorarlo.

### F3. E2E con 3 fallas sobre 88 (pruebas frágiles o desactualizadas, no defectos del producto)

Logs: `/private/tmp/claude-501/s/420902796976/scratchpad/e2e.log`, `e2e-rerun.log` y `e2e-rerun2.log`.

**F3a. `collaborator-requests.spec.ts:8` es intermitente.**
- En la corrida completa se agotó el tiempo de espera del botón «Ver detalles». Al repetirlo, pasó.
- Durante la corrida completa, Vitest y la revisión manual competían por la CPU.
- **Corrección propuesta:** ninguna por ahora. Vigilarlo en CI.

**F3b. `collaborator-profile.spec.ts:6` es intermitente** (falló 2 veces y pasó 1).
- La prueba espera «Tributario · Principal» después de abrir la vista previa. Ese texto también existe en `/app/perfil`, así que la espera se cumple **antes** de navegar.
- Luego `count()` no espera y encuentra la licencia privada de la pantalla anterior.
- `VistaPreviaPerfilScreen` no muestra la licencia, así que no hay fuga de datos.
- **Corrección propuesta:** antes de contar, `await expect(page).toHaveURL(/vista-previa/)`, y luego `await expect(page.getByText('PRIVATE-E2E-LICENSE')).toHaveCount(0)`.

**F3c. `collaborator-services.spec.ts:56` falla de forma consistente en este equipo** (3 de 3).
- La prueba exige el foco en el encabezado «Servicios» al cerrar el diálogo.
- `ServicioFormDialog.tsx:176-190` devuelve el foco al botón que abrió el diálogo si sigue conectado y habilitado. Solo si no, usa el encabezado como respaldo.
- El botón «Agregar servicio» (`ServiciosEditor.tsx:69`) está deshabilitado mientras `busy`. Por eso el resultado depende de si `setBusy(false)` ocurre antes del `requestAnimationFrame` del cierre.
- Los dos destinos del foco son accesibles. Es una prueba que depende del tiempo y no un defecto. En la referencia del 2026-12-07 pasó; aquí, en macOS, no.
- **Corrección propuesta:** aceptar el foco en el disparador o en el encabezado. Otra opción: fijar en el producto un único destino determinista (por ejemplo, el encabezado tras guardar) y ajustar la prueba.

### Discrepancias en la guía (sin impacto en el producto)

1. Usa rutas de Windows (`.venv/Scripts/python.exe`). En macOS son `backend/.venv/bin/python`.
2. `pip-audit -r <(uv export …)` supone que `pip-audit` está instalado. Funciona con `uvx pip-audit -r req.txt`.
3. SAFE-25 menciona «Cargar más», pero la pantalla ya usa un paginador numérico.
4. Commits no citados:
   - SAFE-20: `84b677e7`, `6276cec7`, `8ad5ee9b` y `038c909b`.
   - SAFE-25: `097168f2` y `04c7dc78`.
   - SAFE-26: `b07af596` y `1dadee72`.
   - §4.4: el E2E de comunicaciones vino en `54ac31cc`.
5. SAFE-19 ubica `test_approval_transfers_…` en `test_profile_transfer.py`; en realidad está en `test_admin_applications.py:596`.
6. §4.1 habla de «16 specs», pero `2ccdbb32` cambia 10 archivos.
7. SAFE-27 usa «31 días» y «30 días»: el cálculo usa 31 cierres diarios y la tarjeta dice «30 días».
8. La guía no aclara que la línea «Integrity audit…» solo se imprime cuando el E2E termina en verde.

## 7. Limpieza de `safe_dev`

**Creado y borrado** (confirmado con consultas):
- 1 incidencia.
- 13 avisos: 9 de Empresa y Admin, y 4 de Colaborador.
- 12 eventos de la outbox.
- 1 comunicado.
- 1 solicitud de contacto.
- 1 tutorial.
- 2 filas de `preferencia_usuario`.
- 39 sesiones.

No se creó ninguna postulación ni ningún archivo.

**Restaurado:**
- La cita `5cc33805…` volvió a su estado, inicio, fin y `recordatorio_para` originales.
- Los avisos demo volvieron a su tipo y a sin leer.

**Quedó, por diseño:**
- 6 filas en `auditoria_cambio`, que es de solo adición, con un trigger que impide modificarla.
- 40 filas en `log_sistema`.
- Los `updated_at` reescritos por triggers en esa cita y en la incidencia abierta `SAFEOPSD276C4533697`.

**Otros:**
- `.claude/launch.json` (sin trackear) recibió las configuraciones `safe-backend` y `safe-frontend` para levantar los servidores locales.
- No se modificó ningún archivo versionado.

---

## 8. Conclusión

**¿Quedó todo como se planeó? No del todo, aunque está muy cerca.** Todo lo que los dos planes prometían está implementado y funciona:
- Los 29 ítems y P1 a Q2 tienen sus commits y pruebas en `main`.
- Las cinco prioridades manuales dieron OK: avisos del admin con enlaces profundos, recordatorio de 24 h también tras reprogramar, comunicaciones de borrador a archivo con publicación única, móvil a 390 px sin desborde y animaciones sin errores de LazyMotion.
- Unitarias, tipos, lint, contrato OpenAPI, build y auditorías de dependencias coinciden con la referencia.

Falta:
1. **F1 (defecto real):** la bandeja del colaborador demo da 500 por `tipo='DEMO'` en el seeder.
2. **F3:** el E2E no reproduce 88/88. Hay dos specs frágiles por tiempo (`collaborator-profile` y `collaborator-services`; este último falla siempre en macOS) y uno intermitente. No son defectos del producto, pero la regresión de SAFE-29 no queda en verde, y por eso no se imprimió la auditoría de invariantes en esta corrida.
3. **F2 (local):** `create_local_qa_admin.py`, sin trackear, rompe ruff. Hay que formatearlo o dejarlo fuera de `backend/`.
4. **Ajustes menores a la guía** (sección «Discrepancias en la guía»).
5. **SAFE-01 manual** queda pendiente de tu autorización para ejecutar `--reset-runtime` sobre `safe_dev`.
