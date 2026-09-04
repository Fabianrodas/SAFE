# Baseline de fuentes

> **Actualización BOOT-03 (2026-09-04):** el dump original `SAFE_dump(3).sql` sigue ausente del
> repositorio, pero el esquema que describía **sí existe** en el PostgreSQL local del usuario, en la
> base `safe_db`. Desde ahí se capturó el baseline versionado
> `backend/alembic/baseline/safe_baseline_schema.sql`, que ahora es la referencia reproducible del
> esquema heredado. El ERD y el SRS en PDF siguen sin estar en el repositorio.

## Frontend

Snapshot inspeccionado: `SAFE-main.zip`.

- React 18.3.x
- TypeScript 5.6.x
- Vite 5.4.x
- React Router 6.30.x
- No hay suite automatizada de tests configurada en `package.json`; existe `npm run build`.
- Autenticación actual: mock en `src/auth/AuthContext.tsx`, persistida en `localStorage` bajo `safe.auth.user`.
- Datos empresa/colaborador: `src/portal/PortalDataContext.tsx` + seeds.
- Datos admin: `src/portal/admin/data/AdminDataContext.tsx` + `semilla.json`.
- Lógica autoritativa actualmente en frontend: finanzas, indicadores, obligaciones, simulaciones, disponibilidad/marketplace, métricas de colaborador y reglas de plan.

### Rutas detectadas

- `/`
- `/como-funciona`
- `/planes`
- `/acerca`
- `/trabaja-con-safe`
- `/postulacion`
- `/contacto`
- `/terminos`
- `/privacidad`
- `/login`
- `/recuperar`
- `/signup`
- `*`
- `/app`
- `dashboard`
- `admin/usuarios`
- `admin/parametros`
- `admin/planes-permisos`
- `admin/alertas-contenido`
- `admin/incidencias-auditoria`
- `admin/alertas-seguridad`
- `perfil`
- `perfil/editar`
- `perfil/vista-previa`
- `perfil/resenas`
- `solicitudes`
- `solicitudes/:solicitudId`
- `notificaciones`
- `alertas`
- `empresa`
- `empresa/registrar`
- `empresa/editar`
- `financiero`
- `financiero/nuevo`
- `financiero/comparar`
- `financiero/:id/editar`
- `financiero/:id`
- `indicadores`
- `indicadores/principales`
- `indicadores/todos`
- `indicadores/comparar`
- `obligaciones`
- `obligaciones/:id`
- `simulador`
- `simulador/:id`
- `marketplace`
- `marketplace/:id`
- `plan`
- `plan/suscripcion`
- `plan/cambiar`
- `plan/metodos-pago`
- `plan/historial-pagos`
- `configuracion`
- `configuracion/cuenta`
- `tutoriales`
- `*`
- `/*`

### Archivos relevantes

- `src/auth/AuthContext.tsx`
- `src/portal/PortalDataContext.tsx`
- `src/portal/data/semilla-portal.ts`
- `src/portal/types.ts`
- `src/portal/financiero/calculo.ts`
- `src/portal/obligaciones/calculo.ts`
- `src/portal/simulador/calculo.ts`
- `src/portal/marketplace/calculo.ts`
- `src/portal/plan/calculo.ts`
- `src/portal/colaborador/calculo.ts`
- `src/portal/admin/data/AdminDataContext.tsx`
- `src/portal/admin/data/semilla.json`

## Base de datos

`SAFE_dump(3).sql` contiene actualmente:

- 58 tablas: rol, permiso, rol_permiso, usuario, sesion_usuario, token_usuario, preferencia_usuario, documento_legal, aceptacion_legal, cluster_industria, actividad_economica, estructura_societaria, tipo_contribuyente, empresa, plan, modulo, plan_modulo, plan_limite, metodo_pago, suscripcion, pago, registro_financiero, concepto_financiero, cluster_concepto_financiero, valor_financiero, magnitud_derivada, indicador, cluster_indicador, benchmark_indicador, resultado_indicador, diagnostico_empresarial, detalle_diagnostico, norma_legal, obligacion, regla_obligacion, parametro_normativo, obligacion_empresa, escenario_simulacion, variable_escenario, resultado_escenario, simulacion, entrada_simulacion, resultado_simulacion, postulacion_profesional, colaborador, especialidad_profesional, colaborador_especialidad, servicio_profesional, horario_disponibilidad, solicitud_contacto, cita, resena_colaborador, notificacion_empresa, notificacion_colaborador, video_tutorial, log_sistema, incidencia, auditoria_cambio
- 23 ENUMs detectados por CREATE TYPE.
- 5 vistas detectadas.
- 8 funciones detectadas.
- 55 triggers detectados por CREATE TRIGGER.

La documentación del ERD declara 58 tablas, 112 claves foráneas, 5 vistas, 23 ENUMs, 8 funciones y 55 triggers. El roadmap exige verificar estas cifras contra el dump real antes de crear la primera migración.

## SRS

El SRS define 30 requerimientos funcionales y 17 no funcionales. Arquitectura objetivo del documento: cliente-servidor, API REST/JSON, Python, PostgreSQL, monolito modular, capas Presentación → Aplicación → Dominio → Infraestructura.

## Sprints del SRS

- Sprint 1 / E1: autenticación, sesiones, cuenta.
- Sprint 2 / E2: empresas/perfiles y parte administrativa.
- Sprint 3 / E3 + E8 parcial: suscripción y tutoriales.
- Sprint 4 / E4 + E5: finanzas, indicadores, dashboard, obligaciones, notificaciones.
- Sprint 5 / E6: diagnóstico y simulaciones.
- Sprint 6 / E7 + E8 parcial: marketplace, colaborador y administración.
