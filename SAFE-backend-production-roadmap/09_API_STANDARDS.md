# Estándares API

## Versionado
`/api/v1`

## Convenciones

- JSON en `snake_case` en backend/OpenAPI; si el frontend requiere camelCase, decidir una estrategia única de alias/generación.
- IDs UUID como strings.
- fechas `YYYY-MM-DD`; timestamps ISO-8601 con zona/UTC.
- dinero serializado de manera que preserve precisión; no depender de JS float para recomputar montos oficiales.

## Error envelope
```json
{
  "error": {
    "code": "COMPANY_NOT_OWNED",
    "message": "No tienes acceso a esta empresa.",
    "field_errors": {},
    "request_id": "uuid"
  }
}
```

Códigos estables; el frontend no compara mensajes humanos.

## HTTP

- 400: request semánticamente inválido no cubierto por schema.
- 401: no autenticado/sesión inválida.
- 403: autenticado pero no autorizado.
- 404: recurso inexistente o ocultado cuando convenga evitar enumeration.
- 409: conflicto de estado/concurrencia/unique.
- 422: validación estructural.
- 429: rate limit.

## Listados

Paginación bounded desde el primer endpoint no trivial. No permitir `page_size` ilimitado.

## Idempotencia

Obligatoria en operaciones de pago/webhook y recomendable en comandos que pueden reintentarse desde UI/red.

## OpenAPI

Cuando el contrato se estabilice:
FastAPI/Pydantic → `/openapi.json` → cliente TypeScript generado → adapters/hooks del front.

No generar tipos desde mocks manualmente para siempre.
