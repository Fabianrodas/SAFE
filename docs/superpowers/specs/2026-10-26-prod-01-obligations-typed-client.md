# PROD-01: cliente tipado para Obligaciones

## Hallazgo del inventario

El módulo Empresa ya dispone de operaciones FastAPI con contratos OpenAPI para listar obligaciones por empresa, generar obligaciones, marcar una como cumplida y actualizar recordatorios. `PortalDataContext` consume estas operaciones y conserva errores de carga por empresa; en modo Tour, las acciones permanecen locales. Sin embargo, las cuatro funciones de `frontend/src/api/public.ts` construyen rutas y declaran las respuestas manualmente mediante el helper genérico.

## Decisión

Migrar únicamente esas cuatro funciones a `apiClient` y derivar sus tipos de respuesta y cuerpos de `frontend/src/api/generated/schema.d.ts`. Mantener las firmas públicas, rutas HTTP, query params, cuerpos JSON, semántica de error, cookies, CSRF y comportamiento visible sin cambios. No agregar endpoints ni modificar backend, UI, catálogo del Tour ni las operaciones de aplicabilidad que hoy no consume la interfaz.

## Candidato elegido

Obligaciones es un corte adecuado para el siguiente piloto porque las cuatro operaciones tienen rutas y modelos explícitos en el esquema generado, tienen consumidores activos en `PortalDataContext`, y existe `frontend/e2e/obligations.spec.ts` para cubrir lectura, generación, cumplimiento y recordatorios. El modo Tour no ejecuta estas llamadas: la carga se reserva para empresas persistidas y las mutaciones permanecen locales. `frontend/e2e/company-tour.spec.ts` seguirá como regresión general del marcador/solo lectura, aunque no abre la pantalla de Obligaciones. El módulo financiero requiere una migración más amplia del estado contextual; varias áreas de administración mezclan colecciones persistidas con datos de referencia solo lectura.

## Criterios de aceptación

- El límite HTTP usa las operaciones y respuestas generadas para los cuatro métodos.
- Las llamadas conservan empresa e IDs, filtros de periodo/fecha, y cuerpos mutables.
- Las respuestas no exitosas siguen lanzando `ApiRequestError` con status y código legibles.
- El adaptador mantiene `credentials: include` y obtiene CSRF para mutaciones.
- El E2E de Obligaciones conserva los recorridos de empresa persistida; el E2E general de Tour sigue verificando el marcador/solo lectura sin afirmar que cubre esta pantalla.
- El diff de backend permanece vacío y el piloto PROD-01 sigue en curso.
