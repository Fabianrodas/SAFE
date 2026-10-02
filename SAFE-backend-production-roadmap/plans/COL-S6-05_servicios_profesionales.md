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
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(col-s6-05): servicios profesionales` (adaptar `fix/test/chore` si corresponde).
- [ ] **20. Marcar `WAITING_USER_QA` y STOP.** No iniciar la siguiente fase.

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
