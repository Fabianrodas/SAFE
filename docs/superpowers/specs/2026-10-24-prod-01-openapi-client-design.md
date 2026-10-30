# PROD-01 — Cliente OpenAPI tipado y retiro progresivo de seeds

**Estado:** diseño aprobado por el usuario; implementación migrable completada (2026-10-30)
**Roadmap:** fase 67/86, `PROD-01`  
**Aprobación de enfoque:** cliente tipado gradual desde FastAPI, migrado por dominios con pruebas.

## Objetivo

Usar el contrato OpenAPI generado por FastAPI como fuente de tipos para las llamadas del frontend y retirar progresivamente los datos semilla de las pantallas autenticadas que ya tienen una API autoritativa. Mantener la interfaz, la sesión, los estados de carga/error y los flujos de demostración que estén aprobados como Tour de solo lectura.

## Hallazgos del repositorio

- FastAPI genera OpenAPI 3.1.0 con 136 rutas en su configuración local/de prueba; en producción `/openapi.json` está desactivado.
- `frontend/src/api/public.ts` contiene alrededor de 241 exportaciones y una función `request<T>` que centraliza cookies y normalización de errores, pero los tipos de respuesta se mantienen manualmente.
- `PortalDataContext` combina llamadas existentes al backend con datos de `semilla-portal`; 31 pantallas/archivos frontend usan su contexto.
- `AdminDataContext` carga `semilla.json`; varias pantallas Admin ya consultan endpoints y otras superficies conservan datos de referencia sin API.
- No hay dependencias ni scripts de generación OpenAPI configurados en el frontend.
- La pantalla Empresa de dashboard/diagnóstico ya consume endpoints reales, no presenta seeds cuando el contexto real falla y reserva las semillas del dashboard para el Tour que el servidor marca explícitamente como demo y solo lectura. Es un piloto acotado para el cliente tipado y la verificación de fallback.

## Diseño aprobado

### Fuente y generación del contrato

1. FastAPI y sus modelos/schema de rutas son la única fuente de verdad.
2. Un comando de desarrollo exporta el esquema usando configuración local/de prueba sin abrir conexiones a base de datos.
3. Se guardan los artefactos generados necesarios para que el frontend compile sin exponer una ruta OpenAPI en staging/producción.
4. Un comando de verificación regenera el esquema y los tipos y falla si el resultado versionado difiere. La generación debe ser determinista.

### Cliente y compatibilidad HTTP

1. El frontend incorpora un cliente HTTP tipado por rutas y operaciones OpenAPI.
2. `public.ts` permanece como fachada de funciones de dominio mientras se migran llamadas por grupos pequeños; sus consumidores no cambian en bloque.
3. El cliente conserva `credentials: 'include'`, la obtención y envío de CSRF, el tratamiento de respuestas vacías y el tipo `ApiRequestError` con mensaje, código y status.
4. Subidas multipart, descargas `Blob` y otros transportes no JSON mantienen adaptadores explícitos y probados; no se fuerzan a pasar por una ruta JSON genérica.
5. No se cambia el contrato de backend para facilitar la generación. Si la inspección detecta deriva real o un endpoint faltante, se detiene esa migración y se registra el bloqueo para una decisión separada.

### Migración gradual de pantallas y datos

1. La primera adopción del cliente generado será el dashboard y diagnóstico de Empresa, dos operaciones GET ya respaldadas por el backend y con cobertura frontend existente.
2. El piloto mantiene el comportamiento visual actual. Los datos reales siguen viniendo del backend; un fallo de red o servidor mantiene el estado de error/reintento y nunca muestra datos semilla.
3. Las semillas del Tour permanecen disponibles solo cuando el backend confirma el marcador `is_demo` y `read_only`; no se habilita fallback basado en fallo de red, ausencia de sesión o `company_id` de ejemplo.
4. Las siguientes migraciones se hacen por dominio y consumen solo contratos existentes. Cada entrega elimina la dependencia de mock/contexto correspondiente y añade regresión de carga, éxito, error, refresh y permisos donde aplique.
5. `PortalDataContext` y `AdminDataContext` no se eliminan hasta que sus consumidores reales hayan migrado y solo permanezcan valores de estado visual o fixtures explícitamente excluidos.

## Exclusiones explícitas

- Datos de Tour o demo que el servidor marque como solo lectura.
- Copy, catálogos de presentación, iconos y constantes visuales que no sean datos persistentes del usuario.
- Fixtures de pruebas y `vi.mock`/`jest.mock` en tests.
- El proveedor de pagos `SAFE_MOCK`, limitado a entornos local/test por el backend.
- Las plantillas y comunicaciones Admin mantenidas como referencia de solo lectura por D04.
- Nuevas tablas, endpoints genéricos, cambio del backend de pago o rediseño de pantallas sin necesidad del contrato.

## Verificación y aceptación

- El esquema OpenAPI y los tipos generados se reproducen sin diferencias al ejecutar el comando de chequeo.
- Las solicitudes mutables conservan CSRF; las solicitudes autenticadas conservan cookies; los errores mantienen código/status/mensaje; los archivos siguen usando el transporte correcto.
- El piloto de dashboard/diagnóstico pasa sus pruebas focales, build de producción y Browser QA con backend real: empresa normal, error recuperable sin fallback semilla y Tour explícito de solo lectura.
- Las migraciones posteriores agregan su propia cobertura y no muestran mocks en una sesión real ni tras un error de API.
- Cada tarea recibe revisión independiente y commits limitados a la entrega; la QA manual del usuario se mantiene pendiente conforme a su autorización previa para continuar el roadmap.

## Riesgos y límites

- Cambios de versión de FastAPI pueden alterar el JSON generado; el chequeo de deriva detectará ese cambio para revisión.
- La generación automática tipará el contrato publicado, pero no valida que la lógica de negocio coincida con el SRS ni reemplaza pruebas de autorización.
- Esta fase es transversal y se cerrará solo cuando las superficies migrables del inventario estén completadas o documentadas como exclusiones por falta de API/decisión; el piloto por sí solo no elimina todos los mocks.

## Resultado de ejecución y exclusiones verificadas

- Se migraron 30 cortes verticales con commits enfocados a `main`; los contratos generados se validaron en cada corte.
- Permanecen excluidos los endpoints de suscripción/pagos, drafts/records/indicadores financieros, proceso de recordatorios y varias respuestas Admin que OpenAPI genera como `Record<string, unknown>` o arrays equivalentes. Para tiparlos hace falta un contrato backend explícito, fuera del diseño aprobado.
- Postulación multipart y exportaciones `Blob` conservan adapters dedicados. Los datos del Tour siguen condicionados al marcador server-side `is_demo` y `read_only`; ajustes globales Admin continúan en modo de referencia por D60.
- La regresión final disponible para el cierre fue Vitest 386/386, build y chequeo de OpenAPI correctos, ESLint con cero errores y 57 warnings preexistentes. La QA manual del usuario continúa pendiente para el cierre final del roadmap.

## Próximo paso

Revisar este diseño y corregir cualquier alcance o exclusión antes de crear el plan por tareas de PROD-01. No iniciar implementación productiva hasta que el documento esté aprobado.
