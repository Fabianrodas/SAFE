# PROD-08 — Guía local de carga y resultados

## Cómo repetir la medición

Desde `backend/`, con el entorno local configurado para que
`SAFE_TEST_DATABASE_URL` apunte exactamente a `safe_test`:

```bash
.venv/bin/python -m scripts.load_capacity
```

El runner rechaza cualquier otra base. No necesita paquetes adicionales. Para
validar solo el flujo con el mínimo de 100 empresas:

```bash
.venv/bin/python -m scripts.load_capacity --companies 100
```

## Qué mide

- Crea datos sintéticos para una cuenta Empresa: 1.000 empresas propias y 24
  periodos financieros por empresa (24.000 registros).
- Usa `asyncio.gather` y el cliente HTTP de `httpx` sobre la aplicación FastAPI
  real mediante ASGI: 100 lecturas autenticadas del dashboard y 100
  confirmaciones financieras autenticadas concurrentes.
- La confirmación ejecuta y persiste los indicadores por el flujo de producto.
- Calcula p50/p95/p99, errores, solicitudes por segundo y máximo de conexiones
  del pool usadas.
- Elimina en `finally` la cuenta, sesiones, empresas, historiales y resultados
  sintéticos. La limpieza verificada dejó 0 usuarios, 0 empresas y 0 registros
  `PROD-08`; los triggers de aplicación quedaron habilitados.

## Resultado del 2026-11-01

| Superficie | Solicitudes | p50 | p95 | p99 | Errores | Meta p95 | Pico de conexiones |
|---|---:|---:|---:|---:|---:|---:|---:|
| Dashboard Empresa | 100 | 41,55 ms | 46,85 ms | 48,09 ms | 0 | ≤ 3.000 ms | 10/10 |
| Confirmación + cálculo de indicadores | 100 | 175,22 ms | 292,97 ms | 304,86 ms | 0 | ≤ 5.000 ms | 10/10 |

El pool local está configurado con 5 conexiones base y hasta 5 adicionales. La
carga llegó al límite de 10 durante ambas mediciones; eso identifica el pool
como un límite de capacidad observable y conviene medirlo de nuevo bajo el
despliegue previsto. En esta ejecución no causó incumplimiento de latencia.
Estas cifras no son un SLA ni una afirmación de capacidad de producción.

## Límites de la medición

El runner usa ASGI en un solo proceso y una sesión sintética compartida por las
100 solicitudes; no incluye TCP, proxy, balanceador, múltiples workers ni
100 cuentas independientes. Sirve para medir concurrencia asíncrona de rutas y
acceso a PostgreSQL local con el tamaño de datos fijado por RNF-01/02. Antes de
usar estas cifras para dimensionar producción hay que repetir contra la
topología y el hardware de despliegue, con cuentas y sesiones representativas.

No se configura CI; la automatización queda como herramienta local manual por
decisión D62.
