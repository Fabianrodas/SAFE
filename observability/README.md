# Observabilidad operativa (PROD-06)

Los logs JSON existentes conservan redacción y `X-Request-ID`. `path` y `route`
ahora contienen la plantilla registrada; rutas desconocidas usan `unmatched`.
Los métodos HTTP fuera de la lista estándar usan `OTHER`. El stack de errores
conserva archivo, línea y función, sin texto de excepción, líneas de código ni
variables locales. No registrar cuerpos, cabeceras, cookies, query strings,
identificadores de personas/empresas ni valores financieros en logs de aplicación.
Los logs no son el registro de auditoría de negocio.

## Métricas y scrape local

Todo está deshabilitado por omisión, en cualquier entorno. Desde `backend/`:

```sh
uv sync --locked --extra dev
export SAFE_METRICS_ENABLED=true
export SAFE_METRICS_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Conserva el token solo en el entorno o un gestor de secretos. En otra terminal
con el mismo token exportado, realiza tráfico normal y consulta:

```sh
curl -i http://127.0.0.1:8000/metrics
curl -fsS -H "Authorization: Bearer $SAFE_METRICS_TOKEN" http://127.0.0.1:8000/metrics
```

Sin credencial: 401, sin datos. Con credencial: formato Prometheus 0.0.4,
`Cache-Control: no-store`. Las cookies y sesiones Admin no autorizan el scrape.
`/metrics` no aparece en OpenAPI ni se mide a sí mismo. Deshabilitado: 404.
Habilitarlo sin token ASCII imprimible de al menos 32 caracteres impide iniciar.
No pasar el token por URL/query. No guardar valores reales en estos ejemplos.

| Serie | Etiquetas de aplicación | Uso |
|---|---|---|
| `safe_http_requests_total` | `method`, `route`, `status` | Volumen y fracción de errores 4xx/5xx |
| `safe_http_request_duration_seconds` | `method`, `route`, `status` | Histograma de latencia en segundos |

Buckets: .005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5, 10 e infinito.
Se mide el procesamiento ASGI completo hasta terminar la respuesta, incluidos
los errores controlados y los 500; un fallo tras iniciar una respuesta se cuenta
como 500. Se excluyen el scrape y los preflight atendidos directamente por CORS
para conservar el orden actual del middleware. No hay labels por ID, IP, host,
cliente, cuerpo, query o cabecera. Los IDs de request/traza nunca son labels.

El registro es **por proceso**, sin collectors globales de procesos, plataforma
o runtime. Ejecutar un worker por target/container; Prometheus debe descubrir y
scrapear cada réplica. Varios workers detrás de un único puerto producirían
contadores incompletos y resets engañosos; esa topología requiere configurar y
validar agregación multiproceso antes de habilitarla. No activar
`PROMETHEUS_MULTIPROC_DIR` con esta configuración. Los contadores se reinician
al reiniciar el proceso; usar `rate`/`increase`, no diferencias manuales.

## Despliegue protegido

Usar un token dedicado por entorno y rotarlo coordinando API y scraper. Montarlo
en el scraper como archivo secreto (ejemplo `prometheus.example.yml`), con acceso
mínimo. El endpoint exige autenticación también en local/test. En despliegue,
además debe quedar restringido a la red de operaciones mediante firewall o
reverse proxy; exponerlo solo sobre TLS. El hostname, certificado y topología
finales siguen en PROD-15. El ejemplo HTTP solo corresponde a loopback local;
no acredita que exista infraestructura desplegada.

## Trazas OpenTelemetry / OTLP HTTP protobuf

No se inicia un exporter ni se envía telemetría mientras
`SAFE_TRACING_ENABLED=false`, aunque existan variables `OTEL_*` de otro proceso.
Habilitar exige un endpoint explícito; no hay destino externo predeterminado:

```sh
export SAFE_TRACING_ENABLED=true
export SAFE_OTLP_TRACES_ENDPOINT=http://127.0.0.1:4318/v1/traces
export SAFE_TRACING_SAMPLE_RATIO=1
```

Este ejemplo requiere un collector OTLP local administrado por el operador;
para staging/production la URL debe usar HTTPS. Se rechazan credenciales
embebidas, queries, fragments, caracteres de control y puertos inválidos.
El valor normal de sampling es 0.1 (10%; rango 0–1); el 100% del ejemplo es para
verificación local. Para cada padre remoto, la decisión usa entropía local e
ignora tanto el `trace_id` como el flag de muestreo enviados por el cliente; los
spans hijos heredan la decisión del span local. Así, un caller no puede forzar
exportaciones ilimitadas eligiendo un `traceparent`.

Se crea un span SERVER por request con cuatro atributos permitidos:
`http.request.method`, `http.route`, `http.response.status_code` y `request.id`.
El nombre usa método y plantilla; 5xx marca ERROR sin mensaje ni evento de
excepción. Se acepta únicamente `traceparent` W3C válido; no se ingiere
`baggage` ni `tracestate`. `request.id` es el UUID validado/generado existente.
Los logs capturan `trace_id` y `span_id` en el momento de crear el registro, por
lo que mantienen correlación incluso si se formatean después. El recurso OTel
contiene únicamente el nombre fijo `safe-backend` y el entorno enumerado; no se
usan detectores de host/proceso ni atributos ambientales de recursos.

La exportación usa una cola acotada de 2048 spans, lotes de 256, intervalo de
5 s y timeout de transporte de 3 s. La caída del collector no cambia la respuesta
HTTP; se puede perder telemetría al saturarse la cola. El lifespan cierra el
provider y descarga su cola al detener la aplicación. No hay almacenamiento
durable de trazas, instrumentación SQL, auto-instrumentación de payloads ni
servicio comercial elegido. Configurar acceso/certificados del collector y
restricciones de salida según la infraestructura operativa.

## Alertas portables

`alerts.yml` contiene reglas Prometheus para caída del target (5 min), 5xx >5%
y p95 >1 s sostenidos 10 min. Las reglas de error/latencia requieren al menos
30 requests en una ventana de 5 min y agregan por `job`; el nombre del job del
ejemplo es `safe-backend`. Son umbrales iniciales revisables, no SLO aprobados.

```sh
promtool check rules observability/alerts.yml
promtool check config observability/prometheus.example.yml
```

Para comprobar el config completo, monta antes los paths de `rule_files` y del
archivo secreto del ejemplo; adapta targets/TLS al entorno. El ejemplo no
configura Alertmanager ni receptor. La operación debe decidir propietario,
SLO/umbrales, retención y acceso a logs/trazas, collector/backend y receptor de
alertas, y verificar la entrega real antes de producción (D63). PROD-06 no crea
CI ni añade una dependencia SaaS.

## QA manual pendiente

1. Iniciar con defaults: health funciona y `/metrics` devuelve 404.
2. Habilitar métricas y token: comprobar 401 sin token y 200 con él; revisar
   contadores tras dos requests a una misma ruta parametrizada con IDs distintos.
3. Enviar ruta desconocida con query ficticia: comprobar `unmatched` y ausencia
   de query/ID en métricas y access log; health debe continuar respondiendo.
4. Con collector local, habilitar trazas y enviar un `X-Request-ID` UUID;
   comprobar que request ID y trace/span IDs permiten correlacionar el log con
   el span sin payloads/cabeceras. Detener el collector: health debe seguir 200.
5. Confirmar el funcionamiento anterior de cuenta/roles y que la interfaz/copy
   existente se conserva. La regresión automatizada no sustituye esta QA manual.

Referencias primarias: [Prometheus client Python](https://prometheus.github.io/client_python/instrumenting/histogram/),
[instrumentación OTel Python](https://opentelemetry.io/docs/languages/python/instrumentation/),
[exporter OTLP](https://opentelemetry-python.readthedocs.io/en/latest/exporter/otlp/otlp.html).
