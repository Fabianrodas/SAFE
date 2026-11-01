# Evolución del schema — propuestas y cambios aplicados

Este documento separa **candidatos de producción** de cambios confirmados. La fuente sigue siendo `SAFE_dump(3).sql` hasta que Alembic establezca el baseline.

## Preferencia: reutilizar antes de añadir

- Campos financieros complementarios → `concepto_financiero`/`valor_financiero`.
- Ratings agregados → vista/cálculo existente, no duplicar columna salvo medición.
- Estado visual de simulación → resolver D15 antes de columna nueva.

## Aplicado

### `outbox_event` — PROD-09 / migración `0033_transactional_outbox`

Tabla PostgreSQL para efectos laterales durables. Guarda tipo de evento, clave de idempotencia,
payload JSONB mínimo con UUIDs, fechas de disponibilidad/proceso, lease, intentos, estado y un
código de error estable. El índice parcial cubre eventos pendientes. No almacenar correo,
credenciales, tokens ni contenido del mensaje; el worker vuelve a leer la notificación y dirección
vigentes al entregar. `SKIP LOCKED` permite varios workers; el lease recupera reclamos abandonados.

La entrega local al sink aplica la clave de idempotencia también al archivo generado, para que una
caída entre escribirlo y marcar el evento no duplique ese efecto local. Un proveedor externo deberá
aceptar claves de idempotencia antes de habilitar email en producción (D07).

## Candidatos con alta justificación

### `outbox_event`
Para side effects confiables después del commit: notificación, email, webhook interno/job. Campos conceptuales: id UUID, aggregate type/id, event type, payload JSONB mínimo/no sensible, occurred_at, available_at, processed_at, attempts, last_error_code. Índices por pending/available. No almacenar secretos.

### `webhook_event` o equivalente de deduplicación
Provider + provider_event_id UNIQUE, type, received_at, processed_at, status, payload hash/reference. El payload bruto completo solo si política de privacidad/seguridad lo permite.

### `file_asset`
Propietario/contexto, storage key opaco, original name sanitized metadata, declared/detected MIME, size, sha256, scan status, lifecycle status, created_at. URLs públicas no son fuente primaria de ownership.

### preferencias de notificación por categoría
Si D03 se confirma: entidad normalizada usuario/colaborador + category + channel/frequency/enabled con UNIQUE adecuada.

## Candidatos dependientes de decisión

- Representante legal: D01 cerrado en UE-S2-02; tabla normalizada empresa_representante_legal.
- `obligacion.formulario` o tabla/config normativa: D02.
- comunicaciones/templates: D04.
- security alerts: D05.
- publication state simulación: D15.

## Índices: política

No añadir índices por intuición. Antes de cada índice:
1. query representativa + dataset;
2. EXPLAIN (ANALYZE, BUFFERS) en entorno seguro;
3. seleccionar índice de mínimo costo;
4. medir after;
5. documentar write/storage trade-off.

Candidatos previsibles a medir: `(empresa_id, periodo, estado)` financieros/obligaciones; recipient + unread/time notificaciones; collaborator + state/time solicitudes/citas; payment provider reference/event; audit created_at/module/actor.

## RLS

No se activa globalmente en el baseline. Evaluar en D10 después de estabilizar ownership/application authorization y estrategia de conexión. Si se adopta, probar explícitamente que jobs/admin/migrations no eluden ni quedan bloqueados accidentalmente.
