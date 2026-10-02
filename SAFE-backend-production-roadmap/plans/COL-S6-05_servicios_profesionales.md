# COL-S6-05 — Servicios profesionales

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 47 de 86  
**Perfil:** Colaborador  
**Sprint de origen:** Sprint 6  
**Epic / requerimientos:** E7 / RF-21  
**Dependencias:** COL-S2-03

## Goal

CRUD propio de servicios, tarifa/duración/modalidad; prevenir edición ajena.

## Diseño de ejecución 2026-10-01

- Baseline inmediato: checkpoint COL-S2-04 en 8f6a04e, backend 364 pruebas/7 gates, frontend 139 pruebas, build/TypeScript/lint PASS y navegador 35/35; Git limpio. Se reutiliza esa regresión completa antes de cambios de esta fase.
- GET `/collaborators/me/services` paginado (1–100 elementos, filtro activos opcional), POST con Idempotency-Key UUID y PATCH por ID. Identidad siempre desde sesión aprobada/activa; CSRF en mutaciones; lookup de servicio incluye propietario y responde 404 a IDs ajenos/inexistentes.
- D53: nombre recortado 1–160, descripción opcional hasta 5000; duración entera estricta 1–1440 minutos; tarifa Decimal 0–9999999.99 con dos decimales y USD fijado por servidor; modalidad VIRTUAL/PRESENCIAL. El contrato coincide con las reservas actuales que excluyen AMBAS. Lectura conserva datos heredados; editar uno con AMBAS obliga a normalizar su modalidad en el editor.
- Máximo 100 registros creados por colaborador, incluidas bajas lógicas; permite reactivar/editar existentes. Crear con la misma clave/payload devuelve el mismo servicio; cambiar payload con la misma clave produce conflicto. Bloqueo por colaborador serializa límite y escrituras. PATCH activo=false conserva referencias, cotizaciones, pagos y citas históricas; no hay DELETE físico.
- Migración 0023: icono allowlist persistido (8 iconos existentes), clave/hash de creación y unicidad por colaborador; defaults no cambian datos monetarios ni históricos. Los servicios no alteran aprobación ni visibilidad del perfil; disponibilidad combina modalidad de servicio/perfil/horarios con reglas existentes.
- Frontend retira semilla solo de editor y lecturas propias de servicios. Modal asíncrono conserva borrador ante error, bloquea duplicados y mantiene clave de reintento; listado cargado desde API con estados vacío/carga/error/retry/paginación y desactivar/reactivar. Guardado de servicios independiente del borrador de perfil, explicado en pantalla.
- Tests RED/GREEN de CRUD, BOLA/roles/CSRF, datos hostiles/límites, Decimal, idempotencia/concurrencia, auditoría/no-op, historial y publicación por activos. Regresión completa, migración desechable/roundtrip, navegador real desktop/móvil y revisión independiente antes del cierre. QA humana diferida y múltiples commits descriptivos autorizados.

## Registro de ejecución

- Diseño: `3ce802f`. Backend y pruebas de servicios: `0d0bc94`.
- RED inicial: endpoints propios inexistentes (404). GREEN focal: 7 casos de integración, con PostgreSQL real, CRUD/auditoría, idempotencia concurrente, límite concurrente, ownership/CSRF/roles/payloads y conservación de cotización histórica. Suite backend inicial: 371 pruebas; inventario de constraints actualizado por las dos restricciones nuevas de 0023; formato corregido y regresión final en ejecución.
- Revisión independiente encontró tres bordes frontend: un error 403 después de una creación ambigua desbloqueaba el payload; el cierre del modal perdía foco durante recarga; el perfil/preview truncaba servicios heredados posteriores al registro 100. Se reprodujeron con tests RED y se corrigieron con bloqueo persistente del borrador, foco alternativo estable y carga de todas las páginas activas con error completo si falla una página. La modalidad heredada AMBAS exige elección explícita al editar; no se convierte silenciosamente.
- Un segundo test RED cubrió crear con el botón de origen conectado pero disabled durante recarga. El fallback ahora comprueba si el foco pudo restaurarse y si el botón está habilitado. Test GREEN; aislamiento de respuestas por usuario/logout cubierto.
- TypeScript y build pasan. Una ejecución global con tareas pesadas simultáneas sufrió 8 timeouts de 5 segundos; no se modificaron esos límites ni assertions. Repetir la suite aislada antes de cerrar la fase.
- La lectura de servicios paginados del editor sigue acotada a 100 por página; las dos lecturas propias completas recorren páginas. Datos legacy con AMBAS o duración nula quedan conservados y visibles para corregirlos.
- Backend final `check.py`: 7/7, pytest 371/371. La revisión independiente confirmó en `40fe7c6` que los cuatro bordes corregidos no dejan hallazgos materiales abiertos. Lint final 0 errores/77 advertencias preexistentes.
- Frontend final: 150/150 en 24 archivos, usando un worker y sin otras tareas pesadas. Los fixtures del wizard de postulación y la edición de credenciales combinan teclado/pegado: mismas assertions, mismo timeout de 5 segundos y sin cambios de producto. Commit `10826ce`. TypeScript/build pasan; el bundle grande continúa como advertencia existente.
- Browser dev: 33/37; dos recorridos largos alcanzaron 30 s al llegar a reload (sus mutaciones previas pasaron), y Tour y un recorrido financiero agotaron la espera de sesión/pantalla. Trazas muestran muchas respuestas locales de módulos dev ~0.8 s; se conserva la evidencia y no se amplían límites. Ruling: agregar `--production` al runner para compilar assets frescos antes de probar `preview`, manteniendo dev disponible y todas las assertions. Preview conserva el proxy de server conforme a la [documentación oficial de Vite](https://vite.dev/config/preview-options#preview-proxy). La selección de comandos tiene 3 tests RED/GREEN; aún requiere ejecutar la suite completa contra el build.

### Verificación de cierre

- Cierre adicional: backend completo **374/374** y `check.py` **7/7**; frontend **152/152** en 24 archivos; TypeScript, build de producción y lint PASS (**0 errores/77 advertencias existentes**). Navegador completo contra build fresco de producción **38/38 sin skips**; fixtures eliminados. Confirmados `safe_dev`/`safe_test` en 0023 y cero usuarios/postulaciones sintéticos. Log de lint: `frontend/.col-s605-close-lint.log`; log Playwright: `backend/.col-s605-close-browser.log` (ignorados). Commits locales hasta `782fb06` y cierre documental `586d49f`. Push solicitado previamente quedó rechazado por la revisión automática porque el destino remoto no fue verificado; no se reintentó.
- Dos tests RED adicionales reprodujeron lista obsoleta al cancelar una creación cuyo servidor había guardado pero cuya respuesta se perdió, incluido Escape entre el rechazo de la Promise y el render del error. GREEN: el editor registra el fallo síncronamente en un ref y recarga al cerrar; respeta el bloqueo mientras guarda. Servicios focales 10/10. El caso cubrió POST real 201, respuesta simulada perdida 503, cancelación, recuperación del registro y persistencia tras refresh.
- GitHub mantiene aviso de 14 dependencias vulnerables (1 crítica/4 altas/9 moderadas); revisar/corregir en PROD-05 antes del cierre productivo. No se declara producción lista por completar este CRUD.

### Cierre de fase y continuidad autorizada

- COL-S6-05 termina en commit `782fb06`, con implementación, pruebas y cierre documentado. QA manual acumulada permanece diferida al cierre del goal y no se registra como ejecutada.
- El usuario autorizó explícitamente continuar el roadmap sin esperar intervención. Por ello el gate de STOP/`WAITING_USER_QA` de esta plantilla se reemplaza por el QA pendiente acumulado del board; no suspende la fase siguiente.
- **Siguiente fase:** COL-S6-06 — disponibilidad persistente y exclusión de solapamientos.

### QA manual acumulada para el cierre global

1. Entrar como colaborador activo y agregar un servicio con descripción, precio USD de dos decimales, duración e icono; recargar y revisar perfil/vista previa.
2. Editar, desactivar y reactivar el mismo servicio; comprobar que las solicitudes anteriores conservan tarifa/duración originales y que inactivos no admiten nuevas reservas.
3. Simular respuesta perdida después de crear: el modal conserva y bloquea el borrador; reintentar recupera un solo registro. Un error posterior de sesión no debe permitir cambiar esos datos bajo la misma clave.
4. Probar duración fraccionaria/fuera de rango, precios negativos o con tres decimales y campos extra; comprobar mensajes y ausencia de guardado.
5. Comprobar teclado/móvil, foco al cerrar, selección de icono y que guardar un servicio no guarde ni pierda el borrador del perfil.
6. Si hay datos heredados: revisar duración nula/AMBAS, selección explícita al editar y registros posteriores a la página 100. Probar otra sesión/rol/servicio ajeno para confirmar rechazo.

## Superficies conocidas

**Frontend a inspeccionar:** `ServiciosEditor; ServicioFormDialog`  
**DB/modelo relacionado:** `servicio_profesional`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## DECISION GATE

No hay gate de producto anticipado. Si durante inspección aparece una contradicción SRS/front/DB que cambie contrato, detenerse y preguntar.

No continuar más allá del punto que dependa de una decisión abierta.

## Procedimiento paso a paso

- [x] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados.
- [x] **2. Baseline antes de cambiar código.** Suite completa backend/frontend, Ruff/formato/mypy/compileall/Alembic, build/lint.
- [x] **3. Capturar comportamiento actual.** Servicios locales/ficticios y contrato de reservas existentes revisados.
- [x] **4. Definir contrato mínimo.** D53 y los contratos API propios documentados.
- [x] **5. Escribir tests que demuestren el comportamiento.** Unit, integración, concurrencia, migración y Playwright.
- [x] **6. Ejecutar tests nuevos y comprobar RED.** Endpoints inexistentes, regresiones de retry/cancel y comando de producción reproducidos.
- [x] **7. Implementar dominio/application primero.** CRUD e idempotencia implementados.
- [x] **8. Implementar persistencia/migración.** Migración 0023 y round-trip verificados.
- [x] **9. Implementar endpoint/adapters.** Ownership, permisos, límites e idempotencia probados.
- [x] **10. Integrar frontend con backend verde.** Edición propia, paginación, estados y recuperación implementados.
- [x] **11. Tests focalizados por consola.** Backend 7 tests de integración; editor 10/10.
- [x] **12. Regresión backend completa.** 374/374, gates 7/7.
- [x] **13. Regresión frontend completa.** 152/152, build/TypeScript/lint PASS.
- [x] **14. DB disposable check.** Migración downgrade/upgrade, head y fixtures comprobados.
- [x] **15. Revisar seguridad.** Anónimo/rol/CSRF/BOLA/payloads hostiles/idempotencia probados.
- [x] **16. Browser QA del agente.** Build de producción y Playwright 38/38 sin skips.
- [x] **17. Revisar `git diff` y `git diff --check`.** Sin cambios ajenos; E2E y docs registrados.
- [x] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Resultados y siguiente fase anotados.
- [x] **19. Commits enfocados.** Ocho commits de fase publicados hasta `782fb06`.
- [x] **20. QA manual pendiente y continuidad.** QA manual se acumula para el cierre global según autorización explícita; no se declara realizada ni aprobada. COL-S6-06 queda como siguiente fase.

## Tests específicos esperados

- `negative price`
- `invalid duration`
- `foreign service`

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
