# Observabilidad y performance

## Logging

JSON estructurado en producción con:
- timestamp;
- level;
- request_id/correlation_id;
- route/method/status/duration;
- actor_id cuando sea apropiado y no sensible;
- module/event;
- exception class.

No loggear passwords, session tokens, reset tokens, payment tokens, documentos completos ni payload financiero completo por defecto.

## Métricas

- latency p50/p95/p99 por endpoint;
- 4xx/5xx;
- DB pool usage;
- slow queries;
- job queue lag;
- email/payment failures;
- webhook duplicates/retries;
- auth failures/rate limits.

## Performance del SRS

Objetivos documentados: 95% de consultas ≤ 3 s; cálculo completo de indicadores ≤ 5 s bajo condiciones normales; pruebas hasta 100 concurrentes, 1.000 empresas y 24 meses históricos por empresa.

## Método

1. baseline;
2. EXPLAIN (ANALYZE, BUFFERS) en DB de test;
3. índice/consulta/cache justificado;
4. repetir medición;
5. registrar before/after.

Nunca “optimizar” añadiendo Redis sin demostrar necesidad.
