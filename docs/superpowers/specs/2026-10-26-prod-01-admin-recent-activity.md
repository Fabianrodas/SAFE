# PROD-01: actividad reciente Admin con datos de API

## Problema

El dashboard del administrador ya obtiene sus métricas agregadas desde FastAPI, pero `AdminRecentActivity` todavía presenta empresas y postulaciones de `AdminDataContext`, cuyo estado se inicializa con datos seed en memoria. Esto hace que el panel combine cifras reales con actividad de demostración.

## Objetivo

Conectar las listas “Empresas recientes” y “Solicitudes recientes” del dashboard Admin a las lecturas existentes de empresas administradas y postulaciones, usando los tipos generados desde OpenAPI. Mantener navegación, formato, badges y demás pantallas sin cambios.

## Contratos existentes

- `GET /api/v1/admin/management/companies?page=1&page_size=4` devuelve `AdminManagedCompaniesPage`; la consulta ordena por `empresa.created_at DESC, empresa_id`.
- `GET /api/v1/admin/applications?page=1&page_size=4` devuelve `AdminApplicationsPage`; por defecto la consulta prioriza pendientes/en revisión y ordena por fecha ascendente. Se añadirá la opción aditiva `orden=recientes` para devolver `created_at DESC`, con ID como desempate.
- Ambas operaciones ya tienen `response_model` FastAPI, esquemas explícitos, autorización Admin y están presentes en el contrato generado.
- Las propiedades de la UI salen de esos DTO: empresa (`nombre_comercial`, `ciudad`, `plan`, `subscription_state`, `created_at`) y postulación (`nombres`, `apellidos`, `area_especializacion`, `estado`, `created_at`).

## Alcance

1. Agregar a la lectura de postulaciones el query param opcional `orden=prioridad|recientes`; mantener `prioridad` como valor predeterminado para que la pantalla de gestión conserve su comportamiento. Documentar el parámetro en OpenAPI.
2. Migrar solo los dos wrappers de lectura del dashboard a `apiClient.GET` y tipos `paths` generados. La tarjeta de postulaciones pide `orden=recientes`.
3. Hacer que cada tarjeta solicite los cuatro registros más recientes desde API, con estado de carga, vacío, error y reintento, sin fallback a seed.
4. Añadir cobertura backend de ambos órdenes, contrato HTTP y estados de interfaz. Usar Playwright focal existente o añadir una prueba pequeña solo si el harness actual permite configurar respuestas sin un backend real.
5. Actualizar el estado del roadmap con evidencia; PROD-01 sigue abierto y la QA manual acumulada sigue pendiente.

## Fuera de alcance

- No retirar ni rediseñar `AdminDataContext` ni migrar otras pantallas Admin.
- No agregar endpoints, cambiar la base de datos o los permisos. El único cambio de consulta es una ordenación opcional de postulaciones, con el orden actual conservado por defecto.
- No cambiar acciones de revisión de postulaciones ni administración de empresas.
- No marcar QA manual del usuario como aprobada.

## Comportamiento de interfaz

- Las listas se cargan en paralelo y cada tarjeta mantiene su propio estado para que un fallo no oculte la otra.
- Mientras carga, cada tarjeta muestra una señal de carga accesible.
- Si no hay resultados, muestra un mensaje vacío claro.
- Si falla una llamada, la tarjeta muestra un mensaje breve y un botón Reintentar que repite solo esa llamada.
- No se muestran filas seed cuando la API falla.
- La lista muestra cuatro filas como máximo y respeta el orden reciente del backend; `orden=recientes` no altera el orden prioritario predeterminado de las pantallas de gestión.

## Aceptación

- El cliente envía las rutas y parámetros OpenAPI correctos con cookies incluidas y normaliza errores mediante el adaptador existente.
- Sin `orden`, la API mantiene prioridad de pendientes/en revisión y fecha ascendente; con `orden=recientes`, devuelve fecha descendente con desempate estable.
- TypeScript ya no usa tipos de respuesta manuales en esos dos wrappers.
- El dashboard muestra datos de backend, estados de carga/vacío/error/reintento y no expone filas seed como fallback.
- Los otros consumidores de `getAdminManagedCompanies` y `getAdminApplications` conservan sus firmas públicas.
- El corte pasa pruebas focales, `api:check`, lint focal y build de producción.
