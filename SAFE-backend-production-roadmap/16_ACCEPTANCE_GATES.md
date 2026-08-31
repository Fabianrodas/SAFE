# Gates de aceptación por fase

Ninguna fase se marca `DONE` solo por implementar código. Existen dos gates: **Agent Verification** y **User Acceptance**.

## Gate A — Agent Verification

Debe existir evidencia en `CURRENT_STATE.md` de:

1. baseline previo registrado;
2. tests nuevos que fallaron por la razón esperada antes de implementación, cuando TDD aplica;
3. tests focalizados verdes;
4. suite backend completa verde;
5. frontend build y suite disponible verdes;
6. migración en DB desechable comprobada si aplica;
7. negativos de auth/ownership/state/payload;
8. browser QA con Chrome DevTools MCP si la fase cambia un flujo integrado;
9. consola del browser y network inspeccionados;
10. `git diff --check` limpio;
11. un único commit enfocado.

Si un gate no aplica, registrar **por qué**. No dejar huecos silenciosos.

## Gate B — User Acceptance

El agente entrega 3–10 pasos manuales ajustados a esa fase y **se detiene**. Estado: `WAITING_USER_QA`.

- Si el usuario reporta fallo: volver a `IN_PROGRESS`, reproducir, usar systematic-debugging, crear test de regresión, corregir, repetir Gate A y volver a User QA.
- Si el usuario confirma: marcar `QA_APPROVED`/`DONE` y solo entonces abrir siguiente fase.
- Si el usuario escribe `Continúa` mientras la fase está `WAITING_USER_QA` sin reportar problema, el prompt maestro permite interpretarlo como aprobación de ese gate; documentarlo explícitamente.

## Regresión acumulativa

Una fase N no solo prueba lo nuevo. Debe probar al menos:
- flujo de la fase anterior;
- auth/session si el cambio es privado;
- selector de empresa si el cambio es Empresa;
- una ruta de otro perfil para detectar leaks de routing/role;
- build completo del frontend.

En hitos de fin de Sprint ejecutar smoke acumulado de **todas** las historias completadas hasta ese Sprint.

## Gates de fin de perfil

### Usuario Empresa
Antes de iniciar Colaborador: recorrido de alta → empresa → plan → finanzas → obligaciones → diagnóstico/simulación → marketplace → reseña con datos reales/controlados.

### Colaborador
Antes de iniciar Admin: postulación → aprobación preconfigurada para test → perfil → servicio → disponibilidad → solicitud → aceptar/rechazar → cita → métricas/tutoriales.

### Admin
Antes de production hardening: administración de identidad, planes, catálogos/reglas, postulaciones, contenido, auditoría e incidencias sin bypass de permisos.
