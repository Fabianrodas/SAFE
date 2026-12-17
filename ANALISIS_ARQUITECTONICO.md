# SAFE — Análisis técnico y arquitectónico completo

Documento de referencia final para el equipo. Reúne en un solo lugar qué es SAFE, cómo está construido, cómo fluyen los datos, cómo está organizada la base de datos, cómo se prueba, cómo se llevaría a producción y cuánto costaría mantenerlo. Está pensado para armar la presentación sin tener que volver a analizar el código.

- **Base del análisis:** rama `main` en el commit `096619c8` (10 de diciembre de 2026), con todas las pruebas en verde.
- **Método:** lectura del código, introspección de PostgreSQL (`safe_dev`, solo lectura), ejecución de todas las suites y recorrido manual del plan de pruebas en el navegador.
- **Precios:** consultados en diciembre de 2026 en fuentes públicas (sección 16). Son estimaciones y cambian; hay que confirmarlos antes de presupuestar.

---

## Índice

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Qué es SAFE y para quién](#2-qué-es-safe-y-para-quién)
3. [Stack tecnológico](#3-stack-tecnológico)
4. [Arquitectura general](#4-arquitectura-general)
5. [Estructura del repositorio](#5-estructura-del-repositorio)
6. [Backend](#6-backend)
7. [Base de datos](#7-base-de-datos)
8. [Frontend](#8-frontend)
9. [Flujos de datos de punta a punta](#9-flujos-de-datos-de-punta-a-punta)
10. [Seguridad](#10-seguridad)
11. [Calidad y pruebas](#11-calidad-y-pruebas)
12. [Operación local](#12-operación-local)
13. [Observabilidad](#13-observabilidad)
14. [Plan para subir a producción](#14-plan-para-subir-a-producción)
15. [Escalabilidad: qué hacer si SAFE crece mucho](#15-escalabilidad-qué-hacer-si-safe-crece-mucho)
16. [Costos de mantener el sistema](#16-costos-de-mantener-el-sistema)
17. [Estado actual y limitaciones conocidas](#17-estado-actual-y-limitaciones-conocidas)
18. [Decisiones de diseño (para preguntas del público)](#18-decisiones-de-diseño-para-preguntas-del-público)
19. [Glosario](#19-glosario)
20. [Mapa de archivos clave](#20-mapa-de-archivos-clave)
21. [Sugerencia de estructura para la presentación](#21-sugerencia-de-estructura-para-la-presentación)

---

## 1. Resumen ejecutivo

**SAFE** es una plataforma web para pequeñas y medianas empresas ecuatorianas. Reúne en un solo lugar:

- la salud financiera de la empresa (cierres mensuales, indicadores y diagnóstico);
- el calendario de obligaciones tributarias según el noveno dígito del RUC;
- simulaciones de decisiones (subir ventas, contratar personal);
- el flujo de caja de los próximos 30 días;
- un marketplace para contratar profesionales (contadores, abogados, asesores) verificados por SAFE.

**Arquitectura en una frase:** un **monolito modular cliente-servidor**. Un frontend React (SPA) habla por HTTP/JSON con una API FastAPI, que guarda todo en **una sola base PostgreSQL**. Un **worker** aparte procesa el trabajo en segundo plano (correos, recordatorios, vencimientos).

**Cifras clave**

| Métrica | Valor |
|---|---|
| Perfiles de usuario | 3: Empresa, Colaborador (profesional) y Administrador |
| Archivos versionados | 1.104 |
| Commits | 1.011 (desde el 5 de agosto de 2026) |
| Backend | ~37.000 líneas de aplicación + ~36.000 de pruebas (Python 3.13) |
| Frontend | ~53.500 líneas de aplicación + ~16.000 de pruebas (TypeScript), sin contar ~46.500 generadas desde OpenAPI |
| Endpoints de la API | ~199 en local (190 en producción; 9 solo existen en local o pruebas) en 26 routers |
| Módulos de dominio en el backend | 16 |
| Tablas en PostgreSQL | 76 (74 de negocio, más `alembic_version` y una tabla de respaldo de una migración) |
| Índices / triggers / llaves foráneas / CHECK | 217 / 57 / 152 / 166 |
| Migraciones | 1 esquema base + 57 migraciones (cabeza: `0058_collab_notification_dedupe`) |
| Pruebas | 977 de backend, 789 unitarias de frontend, 91 de navegador (Playwright) |
| Pantallas | 14 rutas públicas; 28 propias del portal Empresa, 6 del Colaborador y 6 del Admin, más 5 compartidas (dashboard, notificaciones, configuración, cuenta, tutoriales) |

**Escalabilidad:** medido en un solo proceso, SAFE atiende 100 peticiones simultáneas sin errores (dashboard con p95 de 416 ms; cierre con indicadores, 2,85 s). La sección 15 explica cómo crecer por etapas si llegan muchos usuarios.

**Estado:** el plan de pruebas del curso pasa en 7 de 8 casos. El caso 7 (postulación con archivos) necesita ClamAV instalado; el resto del flujo funciona. Detalle en la sección 17.

---

## 2. Qué es SAFE y para quién

### 2.1 El problema

Una pyme ecuatoriana suele llevar sus números en hojas de cálculo, se entera tarde de las fechas del SRI y no tiene a mano un profesional de confianza. SAFE busca:

1. **Ordenar la información financiera** con cierres mensuales validados (el balance tiene que cuadrar).
2. **Traducir esos números en indicadores** de liquidez, solvencia, gestión y rentabilidad, con semáforo y comparación con el sector.
3. **No perder fechas tributarias:** genera el calendario según el tipo de contribuyente y el noveno dígito del RUC, con días hábiles y feriados.
4. **Probar decisiones antes de tomarlas** con un simulador de fórmulas aprobadas.
5. **Conectar con profesionales verificados** mediante reservas pagadas, respuesta del profesional y citas.

### 2.2 Perfiles

| Perfil | Código | Cómo entra | Qué hace |
|---|---|---|---|
| **Empresa** | `EMPRESA` | Registro público + verificación de correo | Registra una o varias empresas (según su plan), carga cierres financieros, ve indicadores y diagnóstico, gestiona obligaciones, simula escenarios, lleva el flujo de caja, contrata profesionales y administra su suscripción |
| **Colaborador** | `COLABORADOR` | Postulación pública → aprobación del Admin → enlace de activación | Administra su perfil público, especialidades, servicios y horarios; responde solicitudes pagadas; gestiona citas y reprogramaciones; recibe reseñas |
| **Administrador** | `ADMIN` | Cuenta creada por el sistema; **MFA obligatorio** | Revisa postulaciones; gestiona usuarios, planes, catálogos financieros y normativos, escenarios del simulador, tutoriales y comunicados; consulta auditoría, incidencias y alertas de seguridad |

### 2.3 Modelo de negocio (planes en la base demo)

| Plan | Precio mensual | Días de prueba | Módulos | Límites |
|---|---|---|---|---|
| Esencial | USD 9 | 7 | Empresas, Finanzas, Obligaciones, Notificaciones, Suscripciones, Tutoriales | 1 empresa, 5 simulaciones/mes, 2 informes/mes, 0 contactos |
| Crecimiento | USD 19 | 14 | Todo lo anterior + Simulador + Marketplace | 3 empresas, 20 simulaciones, 10 informes, 5 contactos |
| Corporativo | USD 39 | 14 | Todos | 10 empresas, simulaciones e informes prácticamente ilimitados (999), 20 contactos |

Precios aprobados por el equipo el 17/12/2026 (migración `0061_approved_plan_prices`); se anuncian más IVA. Los planes anuales (USD 90 / 190 / 390) y el plan fundador para las primeras 100 empresas (USD 59 / 149 / 299 al año, precio fijo por 2 años) están planificados: hoy el cobro es solo mensual.

La primera vez que una cuenta Empresa verificada inicia sesión recibe una **prueba del plan Esencial**. El acceso a cada módulo y los límites se resuelven en el servidor (`billing/entitlements.py`), no en la pantalla. Los pagos hoy son **simulados** (`SAFE_MOCK`); en producción no hay cobro real (ver 14 y 17).

---

## 3. Stack tecnológico

| Capa | Tecnología | Para qué |
|---|---|---|
| **Frontend** | React 18 + TypeScript 5 + Vite 6 | SPA con carga diferida por ruta |
| | React Router 7 | Rutas públicas y tres portales por rol |
| | Tailwind CSS 4 + Radix UI + `class-variance-authority` | Estilos y componentes accesibles (select, checkbox, accordion) |
| | `openapi-fetch` + `openapi-typescript` | Cliente HTTP tipado, generado del contrato OpenAPI de la API |
| | d3-scale / d3-shape | Gráficos propios (sin librería de charts pesada) |
| | `motion` (LazyMotion) | Animaciones cargadas bajo demanda |
| | Fuentes Inter y Plus Jakarta Sans autoalojadas (`@fontsource`) | Sin dependencia de Google Fonts |
| **Backend** | Python 3.13 + FastAPI | API REST versionada en `/api/v1` |
| | Pydantic 2 + pydantic-settings | Validación de entrada/salida y configuración por variables `SAFE_*` |
| | SQLAlchemy 2 (async) + asyncpg | Conexión y transacciones; **SQL explícito con `text()`**, sin modelos ORM |
| | Alembic | Migraciones del esquema |
| | argon2-cffi | Hash de contraseñas (Argon2id) |
| | Pillow | Validación y re-codificación de imágenes subidas |
| | boto3 | Almacenamiento privado compatible con S3 (en producción) |
| | prometheus-client, OpenTelemetry | Métricas y trazas (opcionales, apagadas por defecto) |
| **Base de datos** | PostgreSQL 17/18 | Única fuente de verdad. Extensiones `pgcrypto`, `pg_trgm`, `btree_gist` |
| **Servicios externos** | ClamAV (clamd) | Antivirus de los archivos de postulación |
| | SMTP | Correo en producción (en local se escribe en `backend/.email-sink/`) |
| **Infraestructura** | Docker + Docker Compose | Caddy, API, worker, migración, ClamAV y PostgreSQL opcional |
| | Caddy 2 | HTTPS automático (Let's Encrypt), cabeceras de seguridad, sirve el SPA y reenvía `/api/v1` |
| **Calidad** | pytest, ruff, mypy, Vitest, Testing Library, Playwright, ESLint | Pruebas y análisis estático |
| | GitHub Actions | CI, E2E semanal, auditoría de dependencias, secretos y SBOM |
| **Herramientas** | uv (Python), npm (Node 24) | Dependencias bloqueadas (`uv.lock`, `package-lock.json`) |

---

## 4. Arquitectura general

### 4.1 Diagrama de componentes

```mermaid
flowchart LR
    subgraph Cliente
        B[Navegador<br/>SPA React]
    end
    subgraph Servidor
        C[Caddy<br/>HTTPS + archivos estáticos]
        A[API FastAPI<br/>26 routers, 16 módulos]
        W[Worker<br/>python -m app.worker]
        V[ClamAV]
    end
    subgraph Datos
        P[(PostgreSQL<br/>76 tablas)]
        S[Almacenamiento privado<br/>disco local o S3]
    end
    M[SMTP / buzón local]

    B -->|HTTPS, JSON, cookies| C
    C -->|/api/v1| A
    C -->|/ y /assets| B
    A -->|SQL, 1 transacción por petición| P
    A -->|escanea adjuntos| V
    A -->|guarda adjuntos| S
    A -->|outbox en la misma transacción| P
    W -->|lee outbox con SKIP LOCKED| P
    W -->|envía correos| M
    A -->|verificación y recuperación directas| M
```

En local no hay Caddy: **Vite** (puerto 5173) sirve el frontend y reenvía `/api/v1` a la API (puerto 8000).

### 4.2 Estilo arquitectónico

- **Cliente-servidor con SPA:** el navegador recibe una sola página y pide datos JSON. Toda regla de negocio y toda autorización viven en el servidor; ocultar un botón en la pantalla no sustituye la verificación de la API.
- **Monolito modular:** un solo proceso de API con módulos de dominio separados (`app/modules/<dominio>`). Comparten la base, pero cada módulo es dueño de sus casos de uso.
- **Capas dentro del backend:** router HTTP → dependencias (sesión, CSRF, permisos, unidad de trabajo) → servicio de dominio → SQL explícito.
- **Una base transaccional:** PostgreSQL guarda los datos y además impone reglas con CHECK, llaves únicas parciales, restricciones de exclusión y triggers de inmutabilidad.
- **Efectos secundarios con outbox:** los correos y avisos que deben ocurrir después del commit se encolan en la tabla `outbox_event` **dentro de la misma transacción** y los procesa el worker. Si la transacción falla, no queda ningún correo huérfano.
- **Contrato tipado:** la API publica OpenAPI. El frontend genera de ahí sus tipos y CI falla si el contrato se desfasa (`npm run api:check`).

### 4.3 Procesos

| Proceso | Arranque | Responsabilidad |
|---|---|---|
| **API** | `uvicorn app.main:app` (en local, `python dev.py`) | Atiende HTTP. No ejecuta trabajo periódico |
| **Worker** | `python -m app.worker` | Ciclo cada **30 s**: procesa la outbox, vence reservas impagas o sin respuesta (con reembolso simulado), envía recordatorios de cita 24 h antes. Una vez al día: barrido de recordatorios tributarios, resúmenes por correo y purga de datos vencidos |
| **Frontend** | Vite en desarrollo; archivos estáticos servidos por Caddy en producción | Interfaz |
| **PostgreSQL** | Servicio del sistema o contenedor `postgres` (perfil `bundled-db`) | `safe_dev` (desarrollo/demo) y `safe_test` (desechable para pruebas) |
| **ClamAV** | Servicio `clamd` (puerto 3310) | Escaneo de adjuntos; sin él la postulación responde 503 y no guarda nada |
| **Migración** | `alembic upgrade head` (contenedor `migrate` en producción) | Lleva el esquema a la última versión antes de que arranquen API y worker |

---

## 5. Estructura del repositorio

```text
SAFE/
├── backend/
│   ├── app/
│   │   ├── main.py              # Fábrica de la app: middlewares, routers, adaptadores
│   │   ├── worker.py            # Entrada del worker (outbox + mantenimiento Marketplace)
│   │   ├── api/
│   │   │   ├── middleware.py    # Request ID, logs, incidencias, cabeceras, límite de cuerpo
│   │   │   ├── rate_limit.py    # IP real tras proxy y límite global por IP
│   │   │   ├── metrics.py       # /metrics (opcional, con token)
│   │   │   └── v1/              # 26 routers HTTP (controladores delgados)
│   │   ├── core/                # Configuración, errores, CSRF, auditoría, correo, logs, telemetría, RUC
│   │   ├── db/                  # Engine, sesiones, unidad de trabajo, guardas de migración
│   │   └── modules/             # 16 dominios con la lógica de negocio
│   ├── alembic/                 # baseline/safe_baseline_schema.sql + versions/0001…0058
│   ├── scripts/                 # seed_demo, codigo_admin, integridad, backup, capacidad, OpenAPI
│   ├── tests/                   # unit, contract, integration, security, e2e (runner de Playwright)
│   ├── check.py                 # 7 puertas de calidad en un comando
│   ├── Dockerfile               # Imagen de API/worker (usuario sin privilegios)
│   └── pyproject.toml, uv.lock
├── frontend/
│   ├── src/
│   │   ├── App.tsx, main.tsx    # Árbol de rutas y arranque
│   │   ├── routes/              # public, empresa, colaborador, admin, resolvers por rol
│   │   ├── auth/                # AuthContext, RequireAuth, guardia MFA de Admin
│   │   ├── api/                 # Clientes por dominio + generated/ (OpenAPI y tipos)
│   │   ├── components/          # Páginas públicas y componentes UI base (ui/)
│   │   ├── portal/              # Portales: dashboard, financiero, indicadores, obligaciones,
│   │   │                        # simulador, caja, marketplace, plan, configuración, admin/, colaborador/
│   │   │   ├── viz/             # Gráficos propios (d3) y formato de cifras
│   │   │   └── tour/            # Datos de ejemplo del modo Tour
│   │   ├── hooks/, lib/         # Utilidades (fechas de Ecuador, animación, planes)
│   │   └── test/                # Configuración de Vitest
│   ├── e2e/                     # 44 specs de Playwright
│   ├── public/                  # Imágenes (auth, roles, equipo)
│   ├── Dockerfile               # Compila el SPA y lo sirve con Caddy
│   └── vite.config.ts, vite.chunks.mjs, playwright.config.ts
├── deploy/                      # compose.yaml, Caddyfile, smoke/, trivyignore
├── observability/               # alerts.yml y prometheus.example.yml
├── scripts/                     # security-check.sh, smoke-stack.sh, escaneo de secretos
├── docs/README.md               # Documentación funcional corta
├── .github/workflows/           # ci.yml, e2e.yml, security.yml
├── dev.py                       # Arranca API y Vite en terminales separadas
└── README.md                    # Puesta en marcha, cuentas demo, comandos
```

---

## 6. Backend

### 6.1 Recorrido de una petición

```mermaid
sequenceDiagram
    participant N as Navegador
    participant MW as Middlewares
    participant R as Router /api/v1
    participant D as Dependencias
    participant S as Servicio de dominio
    participant DB as PostgreSQL
    N->>MW: POST /api/v1/... (cookies + X-CSRF-Token + X-Empresa-Id)
    MW->>MW: CORS, IP real, Request-ID, cabeceras, límite por IP
    MW->>R: petición
    R->>D: unidad de trabajo, sesión, CSRF, permisos
    D->>DB: valida sesión (hash SHA-256 del token)
    R->>S: caso de uso con datos validados (Pydantic)
    S->>DB: SQL explícito (bloqueos FOR UPDATE si hace falta)
    S->>DB: auditoría + outbox en la misma transacción
    R->>DB: commit explícito
    R-->>N: JSON (o error genérico con request_id)
```

**Middlewares**, del más externo al más interno (`app/main.py`):

1. **CORS:** solo orígenes configurados, con credenciales. Cabeceras permitidas: `X-CSRF-Token`, `Idempotency-Key`, `X-Request-ID`, `X-Empresa-Id`, `X-SAFE-Mock-Signature`.
2. **Proxy de confianza:** obtiene la IP real solo si la petición viene del proxy configurado (Caddy).
3. **Contexto de petición:** asigna `X-Request-ID`, escribe el log de acceso y registra una **incidencia** en cada error 5xx.
4. **Cabeceras de seguridad:** CSP, `X-Frame-Options`, `nosniff`, HSTS fuera de local.
5. **Límite global por IP:** 600 peticiones/min en staging y producción (apagado en local). Exime `/health` y `/metrics`.
6. **Límite de tamaño de cuerpo:** solo para postulaciones (28 MB).

**Dependencias de ruta:**

- **Unidad de trabajo** (`db/unit_of_work.py`): una transacción por petición. Si el caso de uso no hace commit explícito, todo se deshace.
- **Sesión:** cookie `HttpOnly` `safe_session`; el servidor guarda solo el SHA-256 del token.
- **CSRF de doble envío:** cookie `safe_csrf` más cabecera `X-CSRF-Token`, comparadas en tiempo constante.
- **Empresa de la pestaña:** si `X-Empresa-Id` no coincide con la empresa activa de la sesión, responde **409 `ACTIVE_COMPANY_CHANGED`**. Así nunca se escribe en una empresa distinta de la que el usuario ve en esa pestaña.
- **Permisos de Admin:** rol `ADMIN` + MFA activo + permiso `ADMIN_ACCESS`; en escrituras sensibles, además **step-up** (un código TOTP fresco, válido 5 minutos).

**Errores** (`core/errors.py`): respuestas uniformes `{"error": {"code", "message", "field_errors", "request_id"}}` con mensajes en español, sin trazas internas. Los códigos (`EMAIL_ALREADY_REGISTERED`, `MARKETPLACE_HOLD_EXPIRED`, …) permiten que el frontend reaccione sin interpretar textos.

### 6.2 Módulos de dominio (`backend/app/modules/`)

| Módulo | Líneas | Responsabilidad | Archivos clave |
|---|---|---|---|
| `identity` | 2.321 | Registro de Empresa, verificación de correo, login y sesiones opacas, freno de fuerza bruta, recuperación de contraseña, perfil y preferencias, MFA (TOTP RFC 6238), activación de colaboradores, step-up de Admin, solicitudes de eliminación de cuenta | `sessions.py`, `registration.py`, `recovery.py`, `account.py`, `admin_authorization.py`, `login_throttle.py` |
| `companies` | 1.207 | Catálogos de onboarding, validación estructural del RUC, registro atómico de la empresa (asistente de 4 pasos), clasificación de tamaño, modo Tour | `registration.py`, `catalogs.py`, `tour.py` |
| `finance` | 2.936 | Borradores y cierres mensuales con decimales exactos, versionado, evaluador seguro de fórmulas de indicadores, indicadores principales, comparación histórica y sectorial, diagnóstico y puntaje de salud | `drafts.py`, `indicators.py`, `diagnostics.py`, `comparisons.py` |
| `cash_flow` | 1.050 | Libro de caja: saldo inicial, cobros y pagos programados, ejecuciones inmutables, proyección de 30 días | `service.py` |
| `obligations` | 1.787 | Catálogo normativo aplicable por empresa, calendario fiscal con días hábiles y feriados, generación idempotente de vencimientos, estimación de montos con traza | `catalog.py`, `calendar.py`, `instances.py`, `amounts.py`, `rules.py` |
| `simulations` | 990 | Escenarios publicados, evaluador aritmético sobre AST (no ejecuta Python), parámetros con vigencia, simulación inmutable | `execution.py`, `formulas.py`, `parameters.py` |
| `marketplace` | 3.926 | Búsqueda de profesionales, perfiles públicos, disponibilidad con zona horaria, reserva temporal de horario, pago simulado, reembolsos, seguimiento de solicitudes, reprogramación bilateral, reseñas, recordatorios, vencimientos | `search.py`, `reservations.py`, `payments.py`, `lifecycle.py`, `rescheduling.py` |
| `collaborators` | 2.511 | Autoservicio del profesional: perfil, especialidades, servicios, disponibilidad, dashboard, respuestas a solicitudes pagadas | `profile.py`, `responses.py`, `requests.py`, `services.py` |
| `professional_applications` | 970 | Postulación pública con archivos: validación, antivirus, almacenamiento privado, transiciones de revisión, alta de la cuenta del colaborador | `files.py`, `service.py`, `lifecycle.py` |
| `billing` | 1.099 | Planes y entitlements, prueba inicial, suscripción, métodos de pago tokenizados, checkout con precio del servidor e idempotencia, frontera de pasarela (solo mock) | `entitlements.py`, `subscriptions.py`, `payment_checkout.py`, `payment_gateway.py` |
| `notifications` | 1.730 | Bandejas internas, preferencias, outbox, worker, resúmenes, recordatorios tributarios, retención de datos | `outbox.py`, `worker.py`, `service.py`, `digests.py`, `retention.py` |
| `admin` | 7.253 | Portal administrativo: postulaciones, gestión de cuentas, catálogos maestros, catálogo financiero, catálogo normativo con revisión y publicación, catálogo del simulador, planes, tutoriales, comunicados, métricas, auditoría, alertas, integridad | `normative.py`, `financial_catalog.py`, `simulation_catalog.py`, `operations.py`, `management.py` |
| `exports` | 803 | Exportación JSON de los datos propios de la cuenta y de la empresa | `account.py`, `service.py` |
| `legal` | 81 | Términos y política de privacidad vigentes | `documents.py` |
| `public_contact` | 207 | Formulario público de contacto | `requests.py` |
| `tutorials` | 116 | Catálogo de video tutoriales por audiencia | `catalog.py` |

**Núcleo (`backend/app/core/`):** `config.py` (todas las variables `SAFE_*`), `errors.py`, `csrf.py`, `authorization.py` (política pura de permisos de Admin), `audit.py` (auditoría de solo adición), `email.py` (adaptadores `sink` y `smtp`), `logging.py` y `redaction.py` (logs sin datos personales), `telemetry.py`, `ruc.py` (provincias y validación del RUC), `request_context.py`, `cursor.py` (paginación por cursor).

### 6.3 API por áreas (`/api/v1`)

| Router | Prefijo | Rutas | Contenido |
|---|---|---|---|
| `admin.py` | `/admin` | 68 | Todo el portal Admin (ver 9.11) |
| `collaborators.py` | `/collaborators` | 20 | Perfil, servicios, disponibilidad, solicitudes y respuestas del colaborador |
| `marketplace.py` | `/marketplace` | 14 | Búsqueda, perfiles, reservas, pagos, solicitudes de la empresa, reseñas, reprogramación |
| `financial_drafts.py` | `/companies/...` | 14 | Borradores, cierres, historial e indicadores |
| `account.py` | `/account` | 12 | Perfil, contraseña, MFA, preferencias, sesiones, eliminación, exportación |
| `companies.py` | `/companies` | 12 | Empresas propias, activación, obligaciones, diagnóstico |
| `auth.py` | `/auth` | 11 | Registro, verificación, login, logout, recuperación, activación |
| `cash_flow.py` | `/companies/...` | 8 | Libro de caja y proyección |
| `payment_methods.py` | `/me/payment-methods` | 5 | Tarjetas tokenizadas (**solo local/test**) |
| `subscriptions.py` | `/me/subscription` | 5 | Suscripción actual, cambio de plan, cancelación |
| `payments.py` | — | 4 | Checkout de suscripción, eventos de pago simulados firmados |
| `dev_email.py` | `/dev` | 4 | Buzón local (**solo local**, con bandera y desde el mismo equipo) |
| `simulations.py` | `/companies/...` | 3 | Ejecutar y consultar simulaciones |
| `notifications.py` | `/notifications` | 3 | Bandeja interna |
| `health.py`, `catalogs.py`, `plans.py`, `simulation_scenarios.py` | varios | 2 c/u | Salud del servicio (`/health`, `/health/ready`), catálogos, planes públicos, escenarios |
| `contact.py`, `legal.py`, `security.py`, `tour.py`, `tutorials.py`, `exports.py`, `financial_schema.py`, `professional_applications.py` | varios | 1 c/u | Contacto público, documentos legales, token CSRF, datos del Tour, tutoriales, exportación, esquema de captura financiera, postulación |

La documentación interactiva está en `http://localhost:8000/docs` (solo fuera de producción).

### 6.4 Configuración (variables `SAFE_*`)

Se leen de `backend/.env` (ejemplo en `backend/.env.example`) con prefijo `SAFE_`.

| Grupo | Variables principales | Valores por defecto relevantes |
|---|---|---|
| Entorno | `ENVIRONMENT` (`local`, `test`, `staging`, `production`) | `local` |
| Base | `DATABASE_URL`, `TEST_DATABASE_URL`, `DATABASE_POOL_SIZE` | pool 5 + 5 |
| Sesión | `SESSION_MAX_AGE_HOURS`, `REMEMBER_SESSION_DAYS`, `COOKIE_SAMESITE` | 12 h; 14 días con "Recuérdame"; `lax` |
| Tokens | `EMAIL_VERIFICATION_TTL_MINUTES`, `PASSWORD_RESET_TTL_MINUTES`, `COLLABORATOR_ACTIVATION_TTL_MINUTES` | 30 min, 30 min, 24 h |
| Login | `LOGIN_MAX_FAILURES_PER_ACCOUNT` / `_PER_IP`, `LOGIN_FAILURE_WINDOW_SECONDS` | 10 / 50 en 15 min |
| MFA | `MFA_ENCRYPTION_KEY` | Obligatoria; cifra el secreto TOTP en la base |
| Correo | `EMAIL_BACKEND` (`sink`/`smtp`), `SMTP_*`, `EMAIL_FROM`, `EMAIL_SINK_DIR`, `DEV_MAILBOX_ENABLED` | `sink` en local |
| Pagos | `PAYMENT_PROVIDER` (`SAFE_MOCK`/`NONE`) | `NONE` en producción |
| Archivos | `UPLOAD_STORAGE_BACKEND` (`local`/`s3`), `UPLOAD_S3_*`, `CLAMD_HOST/PORT` | Disco local en desarrollo |
| Red | `CORS_ORIGINS`, `TRUSTED_PROXIES`, `GLOBAL_RATE_LIMIT_PER_MINUTE`, `FRONTEND_BASE_URL` | 600/min en staging y producción |
| Observabilidad | `METRICS_ENABLED`, `METRICS_TOKEN`, `TRACING_ENABLED`, `OTLP_TRACES_ENDPOINT`, `LOG_LEVEL` | Apagadas |

### 6.5 Trabajo en segundo plano (worker y outbox)

- **Outbox** (`notifications/outbox.py`): `enqueue` inserta en `outbox_event` dentro de la transacción del caso de uso, con `idempotency_key` única (los duplicados no hacen nada). El worker toma eventos pendientes con `FOR UPDATE SKIP LOCKED` y un *lease* recuperable si el proceso muere. Reintenta con espera creciente; al agotar los intentos marca el evento como `DEAD` para revisión manual.
- **Tipos de evento:** `notification.email_requested`, `collaborator.notification_email_requested`, `notification.reminders_requested` y el de resúmenes (digest).
- **Mantenimiento de Marketplace** (en cada ciclo de 30 s):
  - vence reservas `PENDIENTE_PAGO` cuya retención de 10 minutos pasó;
  - vence solicitudes `ENVIADA` sin respuesta en 48 h, con reembolso simulado si el pago fue aprobado;
  - envía recordatorios de cita 24 h antes.
- **Tareas diarias** (al cambiar el día en hora de Ecuador):
  - encola el barrido de recordatorios tributarios;
  - genera los resúmenes de correo;
  - purga datos vencidos: outbox procesada (30 días), sesiones (30), tokens (30), `log_sistema` (90) y el buzón local de correos (7).
- **Sin SMTP configurado,** el worker sigue procesando avisos internos y recordatorios, pero no los correos.

---

## 7. Base de datos

### 7.1 Cifras (PostgreSQL 18.4, `safe_dev`)

| Elemento | Cantidad |
|---|---|
| Tablas | 76 (74 de negocio) |
| Índices | 217 |
| Triggers | 57: 40 de `updated_at`, 13 de inmutabilidad, 4 de reglas financieras y de citas |
| Llaves foráneas / CHECK | 152 / 166 |
| Tipos ENUM | 23 |
| Restricciones de exclusión | 3 (citas, horarios y vigencia de parámetros sin solaparse) |
| Vistas | 5: `vw_calificacion_colaborador`, `vw_empresa_con_noveno_digito`, `vw_suscripcion_activa`, `vw_ultimo_registro_financiero`, `vw_informe_mensual` |
| Funciones propias | 8 (además de las de las extensiones) |
| Extensiones | `pgcrypto` (cifrado del secreto MFA), `pg_trgm` (búsqueda por nombre), `btree_gist` (restricciones de exclusión) |
| Tamaño de la base demo | ~15 MB |

### 7.2 Tablas por dominio

| Dominio | Tablas |
|---|---|
| **Identidad y acceso** | `usuario`, `rol`, `permiso`, `rol_permiso`, `sesion_usuario`, `token_usuario`, `preferencia_usuario`, `solicitud_eliminacion_cuenta`, `aceptacion_legal`, `documento_legal` |
| **Empresa** | `empresa`, `empresa_representante_legal`, `onboarding_empresa`, `tipo_contribuyente`, `estructura_societaria`, `actividad_economica`, `cluster_industria` |
| **Finanzas** | `registro_financiero` (cierre mensual versionado), `valor_financiero` (un valor por concepto), `concepto_financiero`, `cluster_concepto_financiero`, `magnitud_derivada`, `indicador`, `cluster_indicador`, `benchmark_indicador`, `resultado_indicador`, `indicador_principal_empresa`, `diagnostico_empresarial`, `detalle_diagnostico`, `metodologia_salud` |
| **Flujo de caja** | `saldo_inicial_caja`, `movimiento_caja`, `ejecucion_movimiento_caja` |
| **Normativa y obligaciones** | `norma_legal`, `parametro_normativo`, `obligacion`, `regla_obligacion`, `obligacion_empresa`, `obligacion_empresa_revision` |
| **Simulador** | `escenario_simulacion`, `variable_escenario`, `resultado_escenario`, `simulacion`, `entrada_simulacion`, `resultado_simulacion` |
| **Marketplace** | `colaborador`, `especialidad_profesional`, `colaborador_especialidad`, `servicio_profesional`, `horario_disponibilidad`, `solicitud_contacto`, `cita`, `cita_reprogramacion`, `resena_colaborador` |
| **Postulaciones** | `postulacion_profesional`, `postulacion_archivo` |
| **Planes y pagos** | `plan`, `modulo`, `plan_modulo`, `plan_limite`, `suscripcion`, `metodo_pago`, `pago`, `evento_pago_mock` |
| **Notificaciones** | `notificacion_empresa`, `notificacion_colaborador`, `preferencia_notificacion_colaborador`, `outbox_event` |
| **Contenido** | `video_tutorial`, `comunicado`, `solicitud_contacto_publica` |
| **Auditoría y operación** | `auditoria_cambio`, `log_sistema`, `incidencia` |
| **Técnicas** | `alembic_version`, `simulation_parameters_migration_backup` |

### 7.3 Relaciones principales

```mermaid
erDiagram
    ROL ||--o{ USUARIO : clasifica
    USUARIO ||--o{ SESION_USUARIO : abre
    USUARIO ||--o{ EMPRESA : posee
    USUARIO ||--o| COLABORADOR : "es (perfil)"
    USUARIO ||--o{ SUSCRIPCION : contrata
    PLAN ||--o{ SUSCRIPCION : define
    EMPRESA ||--o{ REGISTRO_FINANCIERO : cierra
    REGISTRO_FINANCIERO ||--o{ VALOR_FINANCIERO : contiene
    REGISTRO_FINANCIERO ||--o{ RESULTADO_INDICADOR : produce
    INDICADOR ||--o{ RESULTADO_INDICADOR : mide
    REGISTRO_FINANCIERO ||--o{ DIAGNOSTICO_EMPRESARIAL : evalua
    EMPRESA ||--o{ OBLIGACION_EMPRESA : debe
    OBLIGACION ||--o{ REGLA_OBLIGACION : "se calcula con"
    REGLA_OBLIGACION ||--o{ OBLIGACION_EMPRESA : genera
    EMPRESA ||--o{ SIMULACION : ejecuta
    ESCENARIO_SIMULACION ||--o{ SIMULACION : instancia
    EMPRESA ||--o{ MOVIMIENTO_CAJA : programa
    EMPRESA ||--o{ SOLICITUD_CONTACTO : solicita
    COLABORADOR ||--o{ SERVICIO_PROFESIONAL : ofrece
    SERVICIO_PROFESIONAL ||--o{ SOLICITUD_CONTACTO : "se reserva en"
    SOLICITUD_CONTACTO ||--o{ PAGO : cobra
    SOLICITUD_CONTACTO ||--o| CITA : agenda
    SOLICITUD_CONTACTO ||--o| RESENA_COLABORADOR : recibe
    POSTULACION_PROFESIONAL ||--o| COLABORADOR : origina
```

### 7.4 Máquinas de estado (impuestas con CHECK en la base)

| Entidad | Estados |
|---|---|
| `usuario` | `ACTIVO`, `BLOQUEADO`, `SUSPENDIDO`, `INACTIVO` |
| `empresa` | `ACTIVA`, `INCOMPLETA`, `SUSPENDIDA`, `INACTIVA` |
| `registro_financiero` | `BORRADOR` → `VIGENTE` → `REEMPLAZADO` (una corrección crea una nueva versión) |
| `obligacion_empresa` | `PENDIENTE`, `PROXIMA`, `VENCIDA`, `CUMPLIDA`, `NO_APLICA` |
| `regla_obligacion` (publicación) | `BORRADOR` → `EN_REVISION` → `PUBLICADA` |
| `solicitud_contacto` | `PENDIENTE_PAGO` → `PAGADA` → `ENVIADA` → `ACEPTADA`/`RECHAZADA` → `CONTACTO_LIBERADO` → `FINALIZADA`; además `CANCELADA` y `CADUCADA` |
| `cita` | `PROGRAMADA`, `CONFIRMADA`, `COMPLETADA`, `CANCELADA` |
| `pago` | `PENDIENTE`, `APROBADO`, `RECHAZADO`, `REEMBOLSADO` |
| `suscripcion` | `PENDIENTE`, `PRUEBA`, `ACTIVA`, `SUSPENDIDA`, `CANCELADA`, `VENCIDA` |
| `postulacion_profesional` | `PENDIENTE` → `EN_REVISION` → `APROBADA`/`RECHAZADA` |
| `colaborador` | `ACTIVO`, `SUSPENDIDO`, `INACTIVO` |
| `movimiento_caja` | `PROGRAMADO`, `CANCELADO` (las ejecuciones parciales van en otra tabla) |
| `comunicado`, `documento_legal`, `video_tutorial` | `BORRADOR` → `PUBLICADO/A` → `ARCHIVADO`/`OCULTO` |
| `incidencia` | `ABIERTA`, `REVISADA`, `RESUELTA` |
| `outbox_event` | `PENDING` → `PROCESSED` o `DEAD` |

### 7.5 Garantías que pone la base (no solo el código)

- **Inmutabilidad por trigger:** `auditoria_cambio`, `log_sistema`, `simulacion`, `entrada_simulacion`, `resultado_simulacion`, `resultado_indicador`, `diagnostico_empresarial` y `ejecucion_movimiento_caja` no admiten UPDATE ni DELETE. Lo calculado queda como evidencia.
- **Un cierre vigente y un borrador por mes:** índices únicos parciales `uq_rf_empresa_periodo_vigente` y `uq_registro_financiero_un_borrador_periodo`.
- **Sin solapamientos:**
  - dos citas del mismo profesional no pueden cruzarse (`EXCLUDE USING gist` sobre `tstzrange`);
  - los horarios activos de un profesional tampoco;
  - un parámetro normativo no puede tener dos vigencias activas superpuestas.
- **Versionado y snapshots:** los indicadores guardan la versión de la fórmula y el benchmark usado; los cierres guardan el clúster y el tamaño de la empresa al momento del cierre. Un cambio posterior en el catálogo no reescribe el pasado.
- **Dinero exacto:** `NUMERIC` en PostgreSQL y `Decimal` en Python; nunca `float`.
- **Secretos:** el secreto MFA se guarda cifrado con `pgp_sym_encrypt` (pgcrypto); las contraseñas con Argon2id; los tokens de sesión como hash SHA-256.

### 7.6 Migraciones

- **Esquema base:** `alembic/baseline/safe_baseline_schema.sql` (4.443 líneas, 58 tablas iniciales).
- **57 migraciones escritas a mano**, desde `0002_identity_catalog_seed` hasta `0058_collab_notification_dedupe`. La evolución, por etapas:
  - **0002–0010:** identidad, MFA, onboarding de empresa, empresa activa en la sesión, planes, suscripciones y pagos simulados.
  - **0011–0016:** conceptos financieros, borradores, indicadores persistidos, catálogo de obligaciones, notificaciones durables, procedencia de simulaciones.
  - **0017–0026:** marketplace (especialidades, retención de horario, pagos), postulaciones con archivos, activación, servicios, disponibilidad, reembolsos, preferencias del colaborador.
  - **0027–0037:** step-up de Admin, versiones normativas y del simulador, índices de auditoría, outbox transaccional, eliminación de cuenta, indicadores principales, metodología de salud.
  - **0038–0058:** onboarding inicial, valores tipados, ciclo de vida del marketplace, calidad del cierre, estado de cálculo, revisión de reglas tributarias, calendario fiscal, montos con traza, parámetros del simulador, contacto público, flujo de caja, avisos de Admin, recordatorios de cita, comunicados, avisos del colaborador.
- **Regla del proyecto:** Alembic es la única fuente del esquema. Cada migración se prueba desde una base limpia; `downgrade` solo si es seguro.

### 7.7 Datos demo (`backend/scripts/seed_demo.py`)

- Crea 5 cuentas: `empresa@`, `empresa-vacia@`, `colaborador@`, `colaborador-vacio@` y `admin@safe.ec`. Las contraseñas están en el README.
- La empresa demo es "Café Sierra Norte", con 7 cierres, 138 resultados de indicadores, 4 obligaciones, una simulación, solicitudes, citas, reseñas, una suscripción y pagos simulados.
- Incluye una **regla demo de IVA mensual** (no oficial): día de vencimiento por noveno dígito (1→10, 2→12 … 9→26, 0→28) y feriados nacionales aproximados 2026–2027. Solo cubre las 24 capitales provinciales.
- Solo acepta `safe_dev` o `safe_test`. `--reset-runtime` (solo `safe_dev`) borra los datos de operación y conserva los catálogos.

**Catálogos cargados por migración:** 3 roles, 3 planes, 8 módulos, 6 obligaciones tributarias, 23 indicadores (2 de liquidez, 7 de solvencia, 6 de gestión, 8 de rentabilidad), 31 conceptos financieros, 6 clústeres de industria, 8 actividades económicas (CIIU), 17 especialidades, 5 tipos de contribuyente, 2 escenarios de simulación y los documentos legales v1.0.

---

## 8. Frontend

### 8.1 Organización

- **`App.tsx`:** define `/app/*` protegido por `RequireAuth`. Un proveedor de datos por rol (`PortalProviderByRole`) monta el `PortalLayout` (barra lateral, barra superior y notificaciones). Las rutas públicas cuelgan de `PublicLayout`.
- **Carga diferida:** cada pantalla es un *chunk* aparte (`LazyBoundary`). El build falla si un chunk supera 500 kB (`vite.chunks.mjs`). React y React Router van en su propio chunk para aprovechar la caché.
- **Error boundary global** y título del documento por ruta (`titulos.ts`).

### 8.2 Rutas y pantallas

| Área | Rutas |
|---|---|
| **Públicas** | `/`, `/como-funciona`, `/planes`, `/acerca`, `/trabaja-con-safe`, `/postulacion`, `/contacto`, `/terminos`, `/privacidad`, `/login`, `/signup`, `/recuperar`, `/reset-password`, `/activate-account` |
| **Compartidas en `/app`** | `dashboard` (según rol), `notificaciones`, `configuracion`, `configuracion/cuenta`, `tutoriales` |
| **Empresa** | `onboarding/plan`, `alertas`, `empresa` (+ `registrar`, `editar`), `financiero` (+ `nuevo`, `comparar`, `:id`, `:id/editar`), `caja`, `indicadores` (+ `principales`, `todos`, `comparar`), `obligaciones` (+ `:id`), `simulador` (+ `:id`), `marketplace` (+ `:id`, `solicitudes`, `solicitudes/:id`), `plan` (+ `suscripcion`, `cambiar`, `metodos-pago`, `historial-pagos`) |
| **Colaborador** | `perfil` (+ `editar`, `vista-previa`, `resenas`), `solicitudes` (+ `:solicitudId`) |
| **Admin** | `admin/usuarios`, `admin/parametros`, `admin/planes-permisos`, `admin/alertas-contenido`, `admin/incidencias-auditoria`, `admin/alertas-seguridad` |

`RoleRoute` impide entrar a rutas de otro rol. `AdminMfaRouteGuard` obliga al Admin a configurar MFA antes de usar el portal.

### 8.3 Estado

| Contexto | Archivo | Qué guarda |
|---|---|---|
| `AuthContext` | `auth/AuthContext.tsx` | Usuario actual, rol, login/logout, revalidación de sesión |
| `PortalDataContext` | `portal/PortalDataContext.tsx` | Empresas propias, empresa activa de la pestaña, obligaciones, modo Tour |
| `AdminDataContext` | `portal/admin/data/AdminDataContext.tsx` | Datos del portal Admin |
| `AdminSecurityAlertsContext` | `portal/admin/security/...` | Alertas de seguridad |
| Borradores de formularios | `postulacionDraftStore.ts`, `contactoDraftStore.tsx` | Conservan lo escrito al navegar entre pasos o a la política de privacidad |

No hay Redux ni librería de caché: cada pantalla pide sus datos con los clientes de `src/api/` y los contextos comparten solo lo transversal.

### 8.4 Cliente de la API y contrato

- `src/api/client.ts` crea el cliente `openapi-fetch` con un middleware que, en cada petición:
  - agrega `credentials: 'include'` para enviar las cookies;
  - en mutaciones, pide y adjunta el token CSRF (`X-CSRF-Token`);
  - agrega `X-Empresa-Id` con la empresa que muestra la pestaña;
  - convierte fallos de red en un `ApiRequestError` con mensaje en español.
- Hay clientes por dominio (`companies.ts`, `finance.ts`, `obligations.ts`, `marketplace.ts`, `admin.ts`, …).
- `src/api/generated/openapi.json` y `schema.d.ts` se generan desde la API (`npm run api:generate`). `npm run api:check` falla en CI si el contrato cambió sin regenerarlos.

### 8.5 Visualización, accesibilidad y experiencia

- **Gráficos propios** en `portal/viz/` (barras, líneas, medidores, semáforos) sobre d3-scale/d3-shape, con formato de cifras en `es-EC`.
- **Modo claro/oscuro** (`BotonTema`), diseño responsive con menú móvil (`MobileNavigationDrawer`).
- **Accesibilidad:** componentes Radix (teclado y ARIA), etiquetas en todos los campos, nombres accesibles completos en casillas de consentimiento, foco gestionado al bloquear un guardado y textos de ayuda (`AyudaInfo`).
- **Fechas en hora de Ecuador** (`lib/fecha-ecuador.ts`), para que "hoy" y los vencimientos coincidan con el servidor.

### 8.6 Modo Tour

Una cuenta Empresa **sin empresa registrada** ve un recorrido guiado con datos de ejemplo de solo lectura ("Textiles Andina S.A."), servidos por `/api/v1/tour` y `portal/tour/`. Sirve para conocer el producto antes de cargar datos reales. Al registrar la primera empresa, el Tour se apaga y la API rechaza sus datos.

---

## 9. Flujos de datos de punta a punta

### 9.1 Registro y verificación de una Empresa

1. `/signup` → `POST /auth/register`. La API valida los datos, crea el `usuario` con rol `EMPRESA` y contraseña Argon2id, registra la aceptación de términos y privacidad, y emite un token de verificación (30 min).
2. El correo de verificación se escribe en `backend/.email-sink/` (local) o sale por SMTP (producción). En local, la pantalla ofrece "Abrir enlace del buzón local".
3. `POST /auth/verify-email` consume el token (un solo uso). La recuperación usa `/auth/password/forgot` y `/auth/password/reset`. En el primer login se crea la **prueba del plan Esencial** y la cuenta entra al Tour.

### 9.2 Login, sesión y CSRF

```mermaid
sequenceDiagram
    participant U as Usuario
    participant F as Frontend
    participant A as API
    participant DB as PostgreSQL
    F->>A: GET /security/csrf-token
    A-->>F: cookie safe_csrf (legible por JS)
    U->>F: correo + contraseña
    F->>A: POST /auth/login (X-CSRF-Token)
    A->>A: freno de fuerza bruta (cuenta e IP)
    A->>DB: verifica Argon2id, crea sesion_usuario (hash del token)
    A-->>F: cookie safe_session (HttpOnly, SameSite=Lax)
    F->>A: peticiones con cookies + X-CSRF-Token + X-Empresa-Id
```

- La sesión dura 12 horas (14 días con "Recuérdame"). Logout y cambio de contraseña la revocan.
- Si la cuenta es Admin sin MFA, solo puede usar las rutas para configurarlo.

### 9.3 Registro de empresa (RUC)

1. Asistente de 4 pasos (`portal/empresa/registrar`): datos generales, datos fiscales, contacto y revisión. El borrador se conserva si el usuario sale y vuelve.
2. La API valida la estructura del RUC: 13 dígitos, provincia válida (24) y sufijo `001`. Luego crea `empresa` y su representante legal en **una transacción**, clasifica el tamaño (micro/pequeña/mediana/grande) y la activa en la sesión.
3. El **noveno dígito del RUC** queda disponible (vista `vw_empresa_con_noveno_digito`) para el calendario tributario.
4. El número de empresas está limitado por el plan (1 / 3 / 10).

### 9.4 Cierre financiero → indicadores → diagnóstico

```mermaid
flowchart LR
    A[Borrador del mes<br/>valores por concepto] -->|guardar| B{Validación}
    B -->|balance cuadra ±USD 1| C[Confirmar cierre<br/>BORRADOR → VIGENTE]
    C --> D[Calcular indicadores<br/>evaluador seguro]
    D --> E[resultado_indicador<br/>valor + semáforo + benchmark]
    E --> F[Diagnóstico<br/>fortalezas, riesgos]
    F --> G[Puntaje de salud<br/>solo si la metodología está validada]
    C -->|corrección| H[Nueva versión<br/>la anterior pasa a REEMPLAZADO]
```

- **Captura:** el esquema del formulario sale de los conceptos activos según el clúster de la empresa (`/financial-schema`). Los valores se guardan como `Decimal` exacto.
- **Confirmación** (`finance/drafts.py::confirm_financial_record`):
  - toma un bloqueo consultivo por empresa y periodo, y `FOR UPDATE` sobre el borrador;
  - exige que el balance cuadre (Activo = Pasivo + Patrimonio) con tolerancia de **USD 1,00**;
  - si el mes se declara "sin actividad", exige todos los saldos del balance y ceros en ingresos, costos, gastos y flujos.
- **Indicadores** (`finance/indicators.py`): las fórmulas del catálogo se interpretan con un **analizador propio** (tokens y árbol), nunca con `eval`. Cada resultado guarda:
  - el valor y el semáforo (`VERDE`, `AMARILLO`, `ROJO`, `NO_DISPONIBLE`);
  - el estado del cálculo (`CALCULADO`, `SIN_DATO`, `NO_INTERPRETABLE`);
  - la versión de la fórmula y el benchmark sectorial aplicado.
- **Diagnóstico** (`finance/diagnostics.py`): usa el último cierre vigente de un mes ya terminado. El puntaje es Σ(peso × puntos) / Σ peso. **Solo se muestra si la última versión de la metodología está validada** por un Admin; hoy no lo está, por eso el dashboard dice "No se generó un puntaje de salud".
- **Comparaciones:** por periodos propios y contra el benchmark del clúster (`finance/comparisons.py`). Cada empresa elige sus 4 indicadores principales.

### 9.5 Obligaciones tributarias

1. **Aplicabilidad** (`obligations/catalog.py`): para cada obligación activa busca la regla publicada que corresponda por tipo de contribuyente, régimen, estructura, actividad, clúster, rango de noveno dígito, agente de retención y vigencia. Si no hay regla, explica el motivo (`NO_PUBLISHED_RULE`, `RULE_PENDING_REVIEW`, …).
2. **Fecha** (`obligations/calendar.py`): la fórmula `FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)` usa el parámetro `DIA_VENCIMIENTO_RUC`. Si ese día no es hábil, la fecha pasa al siguiente día hábil según `CALENDARIO_FERIADOS_EC` (feriados nacionales y locales de la provincia y ciudad).
3. **Generación** (`obligations/instances.py`, botón "Generar calendario"): crea de forma idempotente las obligaciones de hasta 12 meses desde el periodo actual. Guarda qué regla y qué calendario de feriados se usó.
4. **Montos estimados** (`obligations/amounts.py`): solo cuando la regla tiene una fórmula de monto validada. Cada estimación guarda su traza (de qué cifras sale).
5. **Seguimiento:** el usuario marca como cumplida, adjunta notas y activa recordatorios. El worker envía avisos antes del vencimiento.

**Ciclo de una regla en el portal Admin:** se crea en `BORRADOR`, se envía a revisión (`submit-review`), otro paso la aprueba (`review`) y se publica (`publish`). Solo una regla `PUBLICADA`, activa y con fórmula validada genera fechas.

### 9.6 Simulador

1. El Admin publica escenarios (hoy `AUMENTO_VENTAS` y `CONTRATACION_PERSONAL`) con variables, resultados y fórmulas.
2. La empresa elige un escenario. Los valores iniciales se sugieren desde su último cierre ("cierre de noviembre de 2026").
3. `POST /companies/{id}/simulations`: el servidor valida las entradas y evalúa las fórmulas con un **evaluador aritmético sobre AST** (`simulations/formulas.py`): solo números, variables y `+ - * /`, máximo 256 nodos, con división por cero controlada. También aplica los parámetros legales vigentes (por ejemplo, tasas laborales). La simulación, sus entradas y sus resultados quedan **inmutables**.
4. Cuenta contra el límite mensual del plan (5 / 20 / 999).

### 9.7 Flujo de caja

- Saldo inicial, cobros y pagos programados (manuales o vinculados a una obligación tributaria) y ejecuciones totales o parciales, que quedan inmutables.
- Proyección día a día de los próximos **30 días** con el saldo esperado (`cash_flow/service.py`).

### 9.8 Marketplace (empresa ↔ profesional)

```mermaid
sequenceDiagram
    participant E as Empresa
    participant A as API
    participant W as Worker
    participant C as Colaborador
    E->>A: buscar profesionales (filtros, especialidad, modalidad)
    E->>A: reservar horario (Idempotency-Key)
    A-->>E: solicitud PENDIENTE_PAGO, horario retenido 10 min
    E->>A: pagar (precio fijado por el servidor)
    A-->>E: pago APROBADO (simulado), solicitud ENVIADA
    C->>A: aceptar o rechazar (plazo 48 h)
    A-->>E: ACEPTADA → CONTACTO_LIBERADO (se ven los datos de contacto) y cita agendada
    W-->>E: recordatorio 24 h antes
    W-->>C: recordatorio 24 h antes
    E->>A: reseña tras la cita (FINALIZADA)
    Note over W: Sin pago en 10 min → CADUCADA.<br/>Sin respuesta en 48 h → CADUCADA + reembolso.<br/>Rechazo → reembolso.
```

- **Disponibilidad:** se calcula desde los horarios del profesional y la duración del servicio, con zona horaria, para los próximos 30 días a partir de mañana.
- **Privacidad:** los datos de contacto de cada parte solo aparecen cuando la solicitud llega a `CONTACTO_LIBERADO`; antes, la proyección los oculta.
- **Reprogramación bilateral:** una parte propone y la otra acepta (`cita_reprogramacion`).
- **Límite por plan:** contactos mensuales (0 / 5 / 20).

### 9.9 Suscripciones y planes

- **Prueba inicial:** plan Esencial, en el primer login de una Empresa verificada.
- **Checkout** (`billing/payment_checkout.py`): el precio lo fija el servidor (nunca el navegador), con `Idempotency-Key`. Los eventos del pago simulado van firmados con HMAC (`X-SAFE-Mock-Signature`).
- **Métodos de pago:** tarjetas tokenizadas; en local, el mock genera el token.
- La frontera `PaymentGateway` (`billing/payment_gateway.py`) es una interfaz con una sola implementación (mock). En producción `PAYMENT_PROVIDER=NONE`, así que **no hay cobros reales** hasta integrar una pasarela.

### 9.10 Postulación y activación de un profesional

1. `/postulacion`: formulario de 4 pasos con CV (PDF, 10 MB), credenciales (PDF/JPG/PNG, 10 MB) y foto (JPG/PNG, 5 MB).
2. La API valida la extensión y los bytes reales. Exige un PDF bien formado y **re-codifica las imágenes** (lo que elimina metadatos como el GPS), con un tope de 20 megapíxeles.
3. Escanea cada archivo con **ClamAV** y lo guarda en almacenamiento privado. Si el escáner no responde, devuelve 503 y no guarda nada: falla cerrado.
4. El Admin revisa la postulación (`EN_REVISION`) y la aprueba (con evidencia de 10 a 1.000 caracteres) o la rechaza. Al aprobar se crean el usuario `COLABORADOR`, su perfil y un **enlace de activación de un solo uso** (24 h).
5. El profesional define su contraseña y completa perfil, especialidades, servicios y horarios. Su perfil aparece en la búsqueda.

### 9.11 Administración

- **Acceso:** rol `ADMIN` + MFA TOTP. Las escrituras sensibles exigen un código nuevo (step-up de 5 minutos). Los códigos inválidos repetidos bloquean el step-up.
- **Áreas del API Admin** (68 rutas):
  - postulaciones (revisión y reenvío de activación);
  - gestión de cuentas (suspender/reactivar, con revocación de sesiones);
  - solicitudes de eliminación de cuenta;
  - catálogo maestro (actividades, estructuras, especialidades, …);
  - catálogo financiero (conceptos, magnitudes, indicadores, benchmarks, metodología de salud);
  - catálogo normativo (normas, obligaciones, parámetros, reglas con revisión y publicación);
  - catálogo del simulador (escenarios, variables, resultados);
  - planes y permisos; tutoriales; comunicados (borrador → publicado → archivado);
  - métricas del dashboard (agregadas, sin datos personales);
  - auditoría de operaciones e incidencias, alertas de seguridad derivadas de los logs.
- **Auditoría:** cada cambio administrativo escribe `auditoria_cambio` en la misma transacción. Esa tabla no se puede modificar ni borrar.

### 9.12 Notificaciones y correo

- **Bandejas internas** por perfil (`notificacion_empresa`, `notificacion_colaborador`) y campana en la barra superior.
- **Preferencias:** correo inmediato o resumen periódico; recordatorios por obligación.
- **Correos transaccionales** (verificación, recuperación, activación): se envían en la misma petición porque el usuario los espera en ese momento. Los tokens no se guardan en la outbox.
- **Avisos y resúmenes:** pasan por la outbox y el worker.

### 9.13 Datos personales: exportación y eliminación

- **Exportación** (`exports/`): JSON con los datos de la cuenta, y JSON con los datos financieros de cada empresa propia, ambos con límites de tamaño.
- **Eliminación:** la solicitud no borra datos. Un Admin la atiende: la cuenta pasa a `INACTIVO` y se revocan sus sesiones, o la rechaza (por ejemplo, por retención legal). Todo queda auditado.
- **Retención:** purga diaria de sesiones, tokens, logs y outbox vencidos (sección 6.5).

---

## 10. Seguridad

| Amenaza | Control en SAFE | Dónde |
|---|---|---|
| Robo de contraseñas | Argon2id (64 MiB, t=3, p=4); contraseñas de 12 a 128 caracteres; los enlaces de recuperación anulan los anteriores y son de un solo uso | `identity/sessions.py`, `recovery.py` |
| Fuerza bruta | 10 fallos por cuenta y 50 por IP en 15 min; límite global de 600 peticiones/min por IP en producción | `login_throttle.py`, `api/rate_limit.py` |
| Robo de sesión | Token opaco de 32 bytes, solo su hash en la base, cookie `HttpOnly`, `Secure` fuera de local, `SameSite=Lax`, expiración y revocación | `identity/sessions.py` |
| CSRF | Doble envío cookie/cabecera con comparación en tiempo constante, en toda mutación con sesión (también en login) | `core/csrf.py` |
| Acceso a datos ajenos | Autorización por propiedad en cada consulta (empresa del usuario); verificación de la empresa de la pestaña (`X-Empresa-Id`) | servicios + `api/v1/auth.py` |
| Abuso de privilegios de Admin | MFA obligatorio, secreto TOTP cifrado en la base, step-up de 5 min, auditoría inmutable | `core/authorization.py`, `identity/admin_authorization.py` |
| Archivos maliciosos | Lista blanca de extensiones, verificación de bytes, re-codificación de imágenes, tope de tamaño y píxeles, antivirus, almacenamiento privado, falla cerrada | `professional_applications/files.py` |
| Inyección SQL | Todo el SQL usa parámetros enlazados (`:param`); las fórmulas de usuario se evalúan con intérpretes propios, nunca `eval` | módulos, `formulas.py`, `indicators.py` |
| XSS y clickjacking | CSP estricta (`script-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | `api/middleware.py`, `deploy/Caddyfile` |
| Fuga de información en errores | Mensajes genéricos con `request_id`; logs con datos personales redactados; 5xx registrados como incidencias | `core/errors.py`, `core/redaction.py` |
| Pagos manipulados | Precio calculado en el servidor, idempotencia, eventos firmados (HMAC); el mock solo existe en local y pruebas | `billing/` |
| Rutas de depuración expuestas | El buzón local solo se monta en `local`, con bandera y desde el mismo equipo; OpenAPI y `/metrics` cerrados en producción | `app/main.py` |
| Contenedores | Usuario sin privilegios (uid 10001), sistema de archivos de solo lectura, `cap_drop: ALL`, `no-new-privileges` | `Dockerfile`, `deploy/compose.yaml` |
| Dependencias y secretos | `npm audit`, `pip-audit`, `uv lock --check`, escaneo de secretos en el diff y SBOM CycloneDX en CI; hook local de secretos | `.github/workflows/security.yml`, `scripts/` |

Las pruebas de seguridad (`backend/tests/security/`) recorren **todas las rutas** con peticiones adversarias (sin sesión, sin CSRF, con otro rol) y verifican CORS, cabeceras, proxy de confianza y límites.

---

## 11. Calidad y pruebas

### 11.1 Capas de prueba

| Capa | Herramienta | Cantidad | Qué cubre |
|---|---|---|---|
| Unitarias backend | pytest | 242 funciones | Reglas puras: RUC, calendario, fórmulas, entitlements, validaciones |
| Contrato | pytest | 22 | Forma de las respuestas de la API |
| Integración | pytest + PostgreSQL `safe_test` | 431 | Casos de uso reales contra la base: transacciones, bloqueos, migraciones |
| Seguridad | pytest | 42 | Barrido adversario de todas las rutas, CSRF, CORS, cabeceras |
| **Total backend** | | **977 casos** (con parametrizaciones) | |
| Unitarias frontend | Vitest + Testing Library | **789** en 152 archivos | Pantallas, formularios, clientes de API, formato |
| Navegador (E2E) | Playwright | **91** en 44 specs | Flujos completos por perfil sobre el build de producción, contra la API real y `safe_test` |

### 11.2 Puertas automáticas

- **`backend/check.py`** (7 puertas): `ruff check`, `ruff format --check`, `mypy`, `compileall`, `pytest`, base de pruebas configurada y Alembic en la cabeza.
- **Frontend:** `npm run lint`, `npm run build` (tipos + build con límite de chunks), `npm run test:run`, `npm run api:check`.
- **GitHub Actions:**
  - `ci.yml`: backend y frontend en cada push y PR.
  - `e2e.yml`: suite Playwright completa y auditoría de integridad, los lunes y a demanda.
  - `security.yml`: dependencias, secretos y SBOM en push, PR y los lunes.

**Resultado de la última corrida completa (10/12/2026):** 7/7 puertas del backend, 977 pruebas; frontend 789/789, lint sin errores y build correcto; E2E 90 aprobadas + 1 omitida a propósito (el buzón local no existe en el build de producción).

### 11.3 Herramientas operativas

- `scripts/integrity_audit.py`: auditor de integridad de datos (solo lectura).
- `scripts/postgres_backup_drill.py`: simulacro de copia y restauración (solo `safe_test` local).
- `scripts/load_capacity.py`: prueba de capacidad con 1.000 empresas × 24 periodos (solo `safe_test`).
- `scripts/smoke-stack.sh`: levanta el stack de producción con Docker (Caddy, API, worker, PostgreSQL y Mailpit como SMTP) y verifica HTTPS, redirección, `/metrics` cerrado, envío real de un correo de verificación y que el worker siga en pie.

---

## 12. Operación local

Requisitos: Python 3.13, PostgreSQL 17 o superior, Node.js 24, `uv` y npm.

```powershell
# Una sola vez
Set-Location backend
uv sync --locked --extra dev --python 3.13
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python scripts\seed_demo.py --target dev
Set-Location ..\frontend
npm ci
Set-Location ..

# Cada día
python dev.py                                   # API :8000 + Vite :5173
backend\.venv\Scripts\python -m app.worker      # worker, en otra terminal
```

- **Cuentas demo:** en el README (empresa, empresa vacía, colaborador, colaborador vacío y admin). El código MFA del admin se obtiene con `python backend/scripts/codigo_admin.py`.
- **Correos locales:** en `backend/.email-sink/` y desde los botones "Abrir enlace del buzón local".
- **ClamAV:** solo hace falta para postulaciones (instrucciones en el README).
- **Bases:** `safe_dev` para trabajar; `safe_test` solo para pruebas, porque la suite puede borrar su esquema.

---

## 13. Observabilidad

- **Logs estructurados en JSON**, con `request_id` y sin datos personales (redacción automática).
- **Incidencias:** cada 5xx crea o agrupa una fila en `incidencia` y avisa a los administradores. Se gestionan en el portal Admin.
- **Salud:** `/api/v1/health` (vivo) y `/api/v1/health/ready` (listo, comprueba la base). Lo usan Docker y Caddy.
- **Métricas Prometheus** (opcional): `/metrics` con token secreto de al menos 32 caracteres; alertas de ejemplo en `observability/alerts.yml`.
- **Trazas OpenTelemetry** (opcional): exportación OTLP por HTTPS.
- **Auditoría funcional:** `auditoria_cambio` (quién cambió qué), `log_sistema` (accesos y acciones) y alertas de seguridad derivadas.

---

## 14. Plan para subir a producción

### 14.1 Lo que ya está listo

- **Imágenes Docker:**
  - API/worker: Python 3.13 slim, usuario sin privilegios y healthcheck.
  - Web: el SPA compilado servido por Caddy.
- **`deploy/compose.yaml`:**
  - servicios: `caddy` (único con puertos 80/443 publicados), `migrate` (corre `alembic upgrade head` antes de todo), `api`, `worker`, `clamav` y `postgres` opcional (perfil `bundled-db`);
  - red interna con IP fija para el proxy de confianza;
  - contenedores de solo lectura y sin capacidades.
- **`deploy/Caddyfile`:** HTTPS automático con Let's Encrypt, HTTP/3, compresión, cabeceras de seguridad, `/metrics` cerrado, límite de 12 MB en la API, caché inmutable para `/assets` y fallback del SPA a `index.html`.
- **Configuración de producción forzada por el Compose:**
  - correo por SMTP con STARTTLS;
  - archivos en S3;
  - pagos `NONE`;
  - límite de 600 peticiones/min por IP;
  - las variables obligatorias hacen fallar el arranque si faltan.
- **Smoke test del stack** (`scripts/smoke-stack.sh`) y auditoría de imágenes (`deploy/trivyignore`).

### 14.2 Brechas antes de abrir a usuarios reales

| Prioridad | Brecha | Qué hacer |
|---|---|---|
| **Bloqueante** | **No hay cobro real**: solo existe el pago simulado | Integrar una pasarela ecuatoriana (PayPhone, Kushki o Datafast) implementando la interfaz `PaymentGateway`, con webhooks firmados. Mientras tanto, lanzar con planes gratuitos o cobro manual |
| **Bloqueante** | **Reglas tributarias**: solo hay una regla demo de IVA; las otras 5 obligaciones no tienen regla | Un contador debe cargar y validar en el portal Admin las reglas, la tabla oficial de días por noveno dígito del SRI y el calendario de feriados (nacionales y locales) vigente |
| **Bloqueante** | **Metodología de salud sin validar**: no se muestra puntaje | Validar pesos y umbrales con un profesional y aprobarla en el Admin |
| **Bloqueante** | **Cumplimiento legal**: términos y privacidad v1.0 sin revisión legal | Revisión conforme a la Ley Orgánica de Protección de Datos Personales (LOPDP) de Ecuador: responsable de datos, consentimiento, transferencias a proveedores extranjeros (hosting, correo), plazos de retención |
| **Bloqueante** | **Facturación electrónica** de las suscripciones | Si SAFE cobra, debe emitir comprobantes electrónicos autorizados por el SRI (firma electrónica `.p12` + facturador del SRI o software de terceros) |
| Alta | **Copias de seguridad**: el perfil `bundled-db` no archiva WAL ni ofrece PITR | Usar PostgreSQL administrado con backups y PITR, o programar `pg_dump` diario cifrado hacia almacenamiento externo y probar la restauración |
| Alta | **Proveedor SMTP** con dominio verificado (SPF, DKIM, DMARC) | Configurar SES, Resend o Brevo y probar la entregabilidad |
| Alta | **Almacenamiento S3 privado** para adjuntos | Bucket privado (Cloudflare R2, AWS S3 o el de DigitalOcean) con credenciales de mínimo privilegio |
| Media | Límite de peticiones y métricas **en memoria por proceso** | Mantener una sola réplica de la API (suficiente al inicio). Para escalar horizontalmente, mover el contador a un almacén compartido (sección 15.3) |
| Media | Catálogo de tutoriales vacío (0 videos) | Grabar y cargar los videos desde el Admin |
| Media | Un solo permiso administrativo (`ADMIN_ACCESS`) | Si habrá varios administradores con funciones distintas, separar permisos por área |
| Media | Monitoreo externo | Uptime check sobre `/api/v1/health/ready` y alertas por correo |

### 14.3 Arquitectura objetivo recomendada

```mermaid
flowchart LR
    U[Usuarios] -->|HTTPS| DNS[Dominio + DNS]
    DNS --> VPS
    subgraph VPS[Servidor virtual: Docker Compose]
        CA[Caddy] --> API[API]
        CA --> SPA[SPA estática]
        WK[Worker]
        AV[ClamAV]
        API --> AV
    end
    API --> PG[(PostgreSQL administrado<br/>con backups y PITR)]
    WK --> PG
    API --> R2[(Almacenamiento S3 privado)]
    WK --> SMTP[Proveedor de correo]
    API --> PAY[Pasarela de pagos]
    MON[Monitoreo uptime] --> CA
```

- **Fase piloto (barata):** todo en un VPS con el perfil `bundled-db` y `pg_dump` diario hacia almacenamiento externo.
- **Producción:** VPS para la aplicación + PostgreSQL administrado (backups automáticos, PITR y actualizaciones gestionadas).
- **Tamaño mínimo del servidor:** **8 GB de RAM** recomendados. ClamAV carga sus firmas en memoria (del orden de 1–2 GB) y además corren PostgreSQL (si va en el mismo equipo), la API, el worker y Caddy. Con 4 GB funciona sin holgura.

### 14.4 Fases del despliegue

| Fase | Actividades | Resultado verificable |
|---|---|---|
| **0. Preparación** (1–2 semanas) | Cerrar las brechas bloqueantes de 14.2 que apliquen al alcance del lanzamiento; congelar una versión (`SAFE_RELEASE`); correr `check.py`, la suite del frontend y el E2E completo | Todo en verde sobre el commit a desplegar |
| **1. Cuentas e infraestructura** | Comprar el dominio; crear el VPS (Ubuntu LTS + Docker); crear la base administrada, el bucket S3 privado y la cuenta del proveedor de correo; configurar DNS (A/AAAA, SPF, DKIM, DMARC); abrir solo los puertos 22 (con llave), 80 y 443 | `ssh` funciona, el DNS resuelve y el dominio de correo está verificado |
| **2. Secretos y configuración** | Copiar `deploy/.env.example` a `deploy/.env`; generar `SAFE_MFA_ENCRYPTION_KEY` y las contraseñas con un generador seguro; completar dominio, correo ACME, SMTP, S3, `SAFE_CORS_ORIGINS` y `SAFE_DATABASE_URL`. **Nunca subir `.env` a Git** | `docker compose config` sin errores |
| **3. Staging** | Desplegar con `SAFE_ENVIRONMENT=staging` en un subdominio (`staging.dominio`); ejecutar `scripts/smoke-stack.sh`; repetir el plan de pruebas manual con cuentas de prueba | Smoke en verde y los 8 casos del plan aprobados |
| **4. Primer despliegue** | `docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build`; `migrate` aplica las migraciones; crear la cuenta Admin real y activar su MFA; cargar catálogos normativos validados; **no** cargar los datos demo | `https://dominio/api/v1/health/ready` responde 200; login de Admin con MFA |
| **5. Verificación** | Registro real de una empresa, correo recibido, postulación con antivirus activo, generación de calendario; revisar logs e incidencias | Flujos completos sin errores 5xx |
| **6. Operación continua** | Uptime check; revisar incidencias y alertas semanalmente; actualizar dependencias (los avisos de `security.yml` llegan los lunes); simulacro de restauración mensual; renovar dominio y firma electrónica | Bitácora de operación al día |

**Actualizaciones y rollback:**

1. Sacar una copia de la base antes de cada migración.
2. Construir las imágenes etiquetadas con la nueva versión y desplegar (`migrate` corre primero).
3. Si algo falla, volver a la imagen anterior **solo** si la migración es compatible. Si no, restaurar la copia.

Los downgrades destructivos requieren una copia verificada (README, sección Despliegue).

---

## 15. Escalabilidad: qué hacer si SAFE crece mucho

Esta sección responde tres preguntas: cuánto soporta SAFE hoy, qué ya está preparado para crecer y qué habría que cambiar, en qué orden y con qué costo, si llegan muchos usuarios.

### 15.1 Cuánto soporta hoy (medido)

Medición hecha el 10 de diciembre de 2026 con `backend/scripts/load_capacity.py`:

- **Base:** `safe_test`, con 1.000 empresas sintéticas y 24 meses de historia cada una (24.000 cierres financieros).
- **Equipo:** el portátil de desarrollo, con **un solo proceso** de API, sin red ni proxy de por medio, y un pool de 10 conexiones a la base.
- **Carga:** 100 peticiones simultáneas por prueba.

| Operación | Simultáneas | p50 | p95 | Rendimiento | Errores | Objetivo |
|---|---|---|---|---|---|---|
| Ver el dashboard de una empresa (lectura) | 100 | 377 ms | 416 ms | ~146 peticiones/s | 0 | p95 ≤ 3 s ✅ |
| Confirmar un cierre y calcular sus 23 indicadores (escritura pesada) | 100 | 1,70 s | 2,85 s | ~32 peticiones/s | 0 | p95 ≤ 5 s ✅ |

Qué se lee en estos números:

- **El primer límite es la base, no Python:** el pool de 10 conexiones estuvo al 100 % en ambas pruebas.
- **Un cierre cuesta ~5 veces más que una lectura**, porque calcula y guarda indicadores en la misma transacción.
- **La integridad se mantiene bajo carga:** el auditor revisó 20 invariantes con 0 errores. La única advertencia es esperada: los 24.000 cierres sintéticos se insertan sin indicadores a propósito.

**Traducción a usuarios (orientativa):** un usuario activo navegando genera, en promedio, una petición cada 5 a 15 segundos. Con prudencia, un servidor como el de la fase piloto debería atender **del orden de cientos de usuarios conectados al mismo tiempo**, y varios miles de cuentas registradas, porque no todas están activas a la vez. Es una extrapolación: antes de una campaña de lanzamiento hay que repetir la prueba sobre el servidor real, con red y HTTPS.

### 15.2 Qué ya está preparado para escalar

- **API sin estado propio:** las sesiones viven en PostgreSQL, los archivos en S3 y el token CSRF en una cookie. Cualquier copia de la API puede atender cualquier petición. La única excepción son los contadores de la sección 15.3.
- **Worker seguro con varias copias:**
  - la outbox se reparte con `FOR UPDATE SKIP LOCKED` y un *lease*;
  - los recordatorios diarios y los resúmenes usan claves de idempotencia;
  - los recordatorios de cita usan `SKIP LOCKED`;
  - los vencimientos del marketplace bloquean la fila y vuelven a comprobar el estado.

  Dos workers no duplican trabajo.
- **Consultas acotadas:**
  - el marketplace pagina con un máximo de 24 resultados;
  - la auditoría del Admin y la bandeja del colaborador paginan por cursor;
  - el dashboard lee como máximo 12 cierres;
  - las exportaciones tienen tope (250 registros y 10.000 filas hijas);
  - hay índices compuestos por empresa y periodo.
- **Se calcula una sola vez:** indicadores y diagnóstico se guardan al confirmar el cierre. Ver el dashboard no recalcula nada.
- **El frontend es estático:** archivos con caché inmutable y un chunk por ruta. Se puede poner un CDN delante sin cambiar código.
- **El hash de contraseñas corre en un hilo aparte** (Argon2), así que un login no congela las demás peticiones.
- **Purgas automáticas** de sesiones, tokens, logs y outbox: las tablas operativas no crecen sin control.

### 15.3 Cuellos de botella conocidos y cómo resolverlos

| # | Componente | Por qué limita | Señal de alerta | Solución |
|---|---|---|---|---|
| 1 | **Contadores en memoria**: límite global por IP (`api/rate_limit.py`) y freno de login (`identity/login_throttle.py`) | Viven dentro del proceso. Con dos o más copias de la API, cada una cuenta por separado y la protección se debilita | Antes de poner la segunda copia | Moverlos a un almacén compartido (Valkey/Redis o una tabla de PostgreSQL). **Es el único cambio de código obligatorio para escalar horizontalmente** |
| 2 | **Un proceso Uvicorn** (`--workers 1` en el Dockerfile) | Usa un solo núcleo de CPU; cada login reserva 64 MiB para Argon2 | CPU > 70 % sostenido | Varios workers de Uvicorn o varias copias (requiere el punto 1) |
| 3 | **Pool de 10 conexiones por proceso** | Fue el primer límite en la medición | Esperas en el pool; p95 en aumento | Ajustar `SAFE_DATABASE_POOL_SIZE` y `SAFE_DATABASE_MAX_OVERFLOW`. Con varias copias, poner **PgBouncer** para no agotar las conexiones de PostgreSQL |
| 4 | **PostgreSQL en el mismo servidor** (perfil `bundled-db`) | Compite por RAM y disco con ClamAV y la API | Uso de disco o RAM alto | Base administrada; después, más RAM y CPU; después, una **réplica de lectura** para el portal Admin y los reportes |
| 5 | **ClamAV dentro de la petición** | El escaneo es sincrónico y ClamAV ocupa 1–2 GB de RAM | Decenas de postulaciones por hora | Primero, ClamAV en un servidor aparte. Después, **escaneo asíncrono**: guardar en cuarentena, el worker escanea y el archivo se habilita |
| 6 | **Worker: un ciclo cada 30 s, lotes de 25 eventos** | Con miles de recordatorios el mismo día, la outbox se atrasa | Aumentan los eventos `PENDING` antiguos | Más copias del worker (ya es seguro); hacer configurables el lote y el intervalo; workers separados para correo y para mantenimiento |
| 7 | **Barrido diario de recordatorios en una sola transacción** | Recorre todos los usuarios con recordatorios activos de una vez | El barrido tarda minutos | Procesarlo por lotes |
| 8 | **Proveedor de correo** | Los planes gratuitos permiten 100–300 correos al día | Correos en cola o rebotes | Plan pagado o Amazon SES; dominio con SPF, DKIM y DMARC para mantener buena reputación |
| 9 | **Tablas que crecen para siempre**: `auditoria_cambio`, `resultado_indicador`, notificaciones, versiones de cierres | Índices más grandes y copias más lentas | Base de decenas de GB | Particionar la auditoría por fecha, archivar históricos y acordar una política de retención con asesoría legal |
| 10 | **Métricas por proceso** | Con varias copias, cada una reporta solo lo suyo | — | Modo multiproceso de Prometheus u OpenTelemetry Collector |
| 11 | **Búsqueda del marketplace con `OFFSET`** | Las páginas lejanas se vuelven lentas con miles de profesionales | p95 de la búsqueda en aumento | Paginación por cursor e índice de texto completo |
| 12 | **Un solo servidor** | Si el servidor cae, cae todo SAFE | Cuando se prometa disponibilidad | Dos o más copias en zonas distintas detrás de un balanceador, y base con alta disponibilidad |

### 15.4 Etapas de crecimiento

| Etapa | Escala orientativa | Arquitectura | Cambios de código | Costo mensual aprox. |
|---|---|---|---|---|
| **1. Piloto** | Hasta ~100 empresas activas | Un VPS con todo (perfil `bundled-db`) | Ninguno | USD 13–15 |
| **2. Producción pequeña** | Cientos de empresas | VPS para la aplicación, PostgreSQL administrado, S3 y SMTP | Ninguno: solo configuración | USD 30–80 |
| **3. Crecimiento** | Miles de empresas | Servidor de 8–16 GB con 2–4 workers de Uvicorn y 2 workers de fondo; ClamAV aparte; CDN para el frontend; base con alta disponibilidad; Valkey para los contadores | Contadores compartidos (punto 1) y métricas multiproceso (punto 10) | USD 150–330 |
| **4. Gran escala** | Decenas de miles de empresas; miles de usuarios conectados a la vez | Balanceador con tres o más copias de la API en varias zonas; PgBouncer; réplica de lectura; Valkey con alta disponibilidad; workers separados por tipo de trabajo; WAF/CDN; orquestación (Kubernetes administrado, opcional) | Además: escaneo asíncrono (5), barridos por lotes (7), paginación por cursor (11), particionado (9) | USD 600–1.500 o más, sin contar personal de guardia |

**Cuándo pasar a la siguiente etapa:** cuando se cumpla de forma sostenida alguna de estas señales:

- p95 de lecturas sobre 1 s o de cierres sobre 5 s;
- CPU sobre 70 %;
- pool o conexiones de la base sobre 80 %;
- outbox con eventos atrasados más de unos minutos;
- disco sobre 70 %.

Crecer antes de ver estas señales es gastar de más.

**Desglose de referencia para la etapa 4** (precios de terceros, por confirmar):

- balanceador: ~USD 12/mes;
- tres servidores de 8 GB para la API: ~USD 150;
- base con alta disponibilidad y réplica de lectura: ~USD 200–700;
- Valkey con alta disponibilidad: ~USD 30–60 (el plan de 1 GB cuesta ~USD 15 por nodo);
- servidores para workers y ClamAV: ~USD 50–100;
- correo: ~USD 20–100;
- monitoreo y logs: ~USD 50–200;
- CDN/WAF: desde el plan gratuito de Cloudflare.

### 15.5 Arquitectura a gran escala

```mermaid
flowchart LR
    U[Usuarios] --> CDN[CDN + WAF<br/>frontend en caché]
    CDN --> LB[Balanceador]
    LB --> A1[API 1]
    LB --> A2[API 2]
    LB --> A3[API 3]
    A1 & A2 & A3 --> K[(Valkey<br/>límites y freno de login)]
    A1 & A2 & A3 --> PB[PgBouncer]
    PB --> PG[(PostgreSQL principal<br/>+ réplica en espera)]
    PG -. replicación .-> RR[(Réplica de lectura<br/>Admin y reportes)]
    A1 & A2 & A3 --> S3[(Almacenamiento S3)]
    subgraph Workers
        WC[Worker de correo]
        WM[Worker de mantenimiento]
        WA[Worker de antivirus]
    end
    WC & WM & WA --> PB
    WA --> AV[ClamAV]
    WA --> S3
    WC --> SMTP[Proveedor de correo]
    OBS[Métricas, trazas y alertas] -.-> A1 & A2 & A3 & PG
```

### 15.6 Picos de carga propios de SAFE

La carga de SAFE no es pareja durante el mes; sigue el calendario tributario:

- **Vencimientos del SRI:** caen entre los días 10 y 28 según el noveno dígito del RUC. Las visitas se concentran los días previos a cada vencimiento, en la segunda mitad del mes.
- **Cierres de mes:** los primeros días del mes las empresas registran sus cierres, la operación más pesada (~5 veces una lectura).
- **Temporadas anuales:** impuesto a la renta y obligaciones anuales generan picos estacionales.
- **Recordatorios diarios:** al cambiar el día se encolan todos los recordatorios a la vez, una ráfaga para el worker y el proveedor de correo.

Cómo prepararse:

- aumentar la capacidad antes de las fechas pico (la nube permite agrandar el servidor por unos días);
- repartir el envío de correos a lo largo de la mañana;
- cachear los catálogos que casi no cambian (planes, indicadores, obligaciones);
- hacer una prueba de carga antes de cada campaña de lanzamiento.

### 15.7 Operar con muchos usuarios (más allá de los servidores)

- **Objetivos y alertas (SLO):** definir metas como p95 de lectura < 1 s, cierres < 5 s y errores < 0,5 %. Alertar sobre latencia, errores, atraso de la outbox, conexiones de la base y disco.
- **Pruebas de carga** en staging con una herramienta HTTP como k6 o Locust, sobre la red real, antes de cada lanzamiento.
- **Recuperación ante desastres:** base con PITR, copias en otra región, simulacro de restauración mensual y un tiempo de recuperación acordado.
- **Seguridad a escala:**
  - WAF y protección DDoS (por ejemplo, Cloudflare);
  - una verificación anti-bots (CAPTCHA) en el registro y en el contacto público si aparece abuso, porque hoy no existe;
  - permisos de Admin separados por área en lugar del único `ADMIN_ACCESS`.
- **Soporte:** mesa de ayuda, preguntas frecuentes y tutoriales grabados, porque el catálogo hoy está vacío. Automatizar las solicitudes de eliminación de cuenta, que hoy se resuelven a mano una por una.
- **Normativa al día:** un contador responsable de cargar cada año los feriados y las reglas nuevas del SRI. Con miles de empresas, una regla mal cargada afecta a todas.
- **Equipo:** guardia rotativa, manuales de procedimiento (*runbooks*) por incidente y despliegues con revisión y posibilidad de volver atrás.

### 15.8 Orden recomendado de los cambios de código

Solo cuando las señales de 15.4 lo pidan, y cada uno con sus pruebas:

1. **Contadores compartidos** (Valkey o tabla de PostgreSQL). Habilita varias copias de la API y varios workers de Uvicorn.
2. **Métricas multiproceso**, para seguir viendo la carga real con varias copias.
3. **Escaneo antivirus asíncrono.** Saca a ClamAV del camino de la petición.
4. **Barridos diarios por lotes**, con tamaño de lote e intervalo del worker configurables.
5. **PgBouncer y réplica de lectura** para el portal Admin y los reportes.
6. **Paginación por cursor en el marketplace y particionado de la auditoría.**

---

## 16. Costos de mantener el sistema

> **Advertencia:** precios públicos consultados en diciembre de 2026, sin impuestos. Varios proveedores subieron tarifas durante 2026 (Hetzner lo hizo en abril y junio). Son estimaciones para la presentación, no una cotización. Conversión usada: 1 EUR ≈ 1,15 USD (aproximado).

### 16.1 Precios de referencia

| Servicio | Opción | Precio de referencia |
|---|---|---|
| Servidor (VPS) | Hetzner Cloud CX33 (4 vCPU, 8 GB) | €8,49/mes + €0,50 por IPv4 ≈ **USD 10,3** |
| | Hetzner CX23 (entrada) | €5,49/mes ≈ USD 6,3 (justo para ClamAV) |
| | DigitalOcean Droplet 4 GB | ~USD 24/mes; copias semanales +20 % |
| Base de datos administrada | DigitalOcean Managed PostgreSQL (1 GB RAM, 10 GB) | desde ~**USD 15/mes**; alta disponibilidad ~USD 30–60/mes (las fuentes difieren) |
| Almacenamiento de archivos | Cloudflare R2 | 10 GB gratis por mes; luego **USD 0,015/GB-mes**; sin costo de salida |
| Correo transaccional | Brevo | Gratis hasta 300 correos/día; pago desde USD 9/mes |
| | Resend | Gratis hasta 3.000/mes (100/día); USD 20/mes por 50.000 |
| | Amazon SES | USD 0,10 por 1.000 correos (tarifa a la carta) |
| Dominio | `.ec` | ~USD 36–92/año según revendedor (Dynadot, OVHcloud) |
| | `.com` | ~USD 10–15/año (referencia de mercado, no verificada en esta búsqueda) |
| Pasarela de pagos (Ecuador) | PayPhone | ~5 % + IVA sobre la comisión por transacción (≈ USD 5,75 por cada USD 100) |
| | Datafast / Kushki | ~2,5–4,5 % + ~USD 0,25 por transacción (se negocia según volumen) |
| Firma electrónica (para facturar) | BCE, Registro Civil, Consejo de la Judicatura, Security Data, Uanataca… | Pago único por certificado `.p12` con vigencia de 2 años; consultar la tarifa vigente. El facturador del SRI es gratuito |
| Créditos de inicio | DigitalOcean | USD 200 por 60 días para cuentas nuevas |

### 16.2 Escenarios mensuales

| Concepto | A. Piloto / demo | B. Producción pequeña (recomendado) | C. Crecimiento |
|---|---|---|---|
| Para quién | Presentación, pruebas con pocos usuarios | Primeras decenas o cientos de empresas | Miles de usuarios, más disponibilidad |
| Servidor de aplicación | Hetzner CX33 todo-en-uno: ~USD 10 | Hetzner CX33 (~USD 10) o DO 4 GB (~USD 24) | DO/Hetzner 8–16 GB: ~USD 50–100 |
| Copias del servidor | +20 %: ~USD 2 | ~USD 2–5 | ~USD 10–20 |
| Base de datos | En el mismo VPS (`bundled-db`): USD 0 | PostgreSQL administrado: ~USD 15 | PostgreSQL administrado con alta disponibilidad: ~USD 60–120 |
| Archivos (R2) | Plan gratuito: USD 0 | ~USD 0–1 | ~USD 1–5 |
| Correo | Brevo/Resend gratis: USD 0 | USD 0–20 | ~USD 20–50 |
| Dominio (prorrateado) | `.com`: ~USD 1 | `.ec`: ~USD 3–8 | ~USD 3–8 |
| Monitoreo | Plan gratuito: USD 0 | USD 0–10 | ~USD 10–30 |
| **Total fijo aproximado** | **~USD 13–15/mes** | **~USD 30–80/mes** | **~USD 150–330/mes** |
| Variable | — | Comisión de la pasarela: 3–6 % por cobro | Ídem |

Para la etapa de gran escala (decenas de miles de empresas), el costo fijo sube a ~USD 600–1.500 o más al mes; el desglose está en la sección 15.4.

**Ejemplo de costo variable:** un cobro del plan Esencial (USD 9) con PayPhone cuesta ≈ USD 0,52 de comisión. Con 50 empresas pagando Esencial, el ingreso bruto es USD 450/mes, de los cuales ~USD 26 son comisión y ~USD 30–80 infraestructura.

### 16.3 Costos que no son de infraestructura

| Concepto | Frecuencia | Comentario |
|---|---|---|
| **Mantenimiento técnico** | Continuo | Actualizar dependencias (avisos semanales de CI), aplicar parches de seguridad, revisar incidencias, simulacro de restauración mensual. Estimación orientativa: 4–8 horas/mes de una persona del equipo |
| **Contador o asesor tributario** | Al inicio y en cada cambio normativo | Validar las reglas de obligaciones, la tabla de vencimientos del SRI, los feriados de cada año y la metodología de salud. Es el costo más importante para que los datos sean confiables |
| **Asesoría legal** | Al inicio y anual | Términos, privacidad y LOPDP; contratos con profesionales del marketplace |
| **Firma electrónica** | Cada 2 años | Para emitir facturas electrónicas de las suscripciones |
| **Videos tutoriales** | Al inicio | El catálogo existe pero está vacío |
| **Soporte a usuarios** | Continuo | Correo de soporte y revisión de solicitudes de eliminación de cuenta |

### 16.4 Fuentes de precios

- Hetzner: [TrackVPS — Hetzner Cloud pricing 2026](https://trackvps.com/hetzner-cloud-pricing), [AgentDeals — Hetzner pricing 2026](https://agentdeals.dev/hetzner-pricing-2026), [AI Hosting Lab — Hetzner price increase 2026](https://aihostinglab.com/providers/hetzner/price-increase-2026/)
- DigitalOcean: [Kuberns — DigitalOcean pricing 2026](https://kuberns.com/blogs/digitalocean-pricing/), [InfraTally — Droplet pricing 2026](https://infratally.com/articles/digitalocean-droplet-pricing-guide-2026/), [ToolsHubKit — Managed vs self-hosted Postgres](https://www.toolshubkit.com/articles/managed-database-vs-self-managed-postgres-digitalocean)
- Cloudflare R2: [documentación oficial de precios](https://developers.cloudflare.com/r2/pricing/)
- Correo: [Ondelva — Transactional email 2026](https://ondelva.com/blog/2026/06/best-transactional-email-api-2026-resend-vs-sendgrid-vs-postmark-vs-ses-vs-mailgun), [Unspam — prices verified](https://unspam.email/articles/transactional-email-services), [Amazon SES pricing 2026](https://www.emailplatformreview.com/blog/amazon-ses-pricing-official-2026/)
- Balanceador y Valkey (DigitalOcean): [GetDeploying — DigitalOcean](https://getdeploying.com/digitalocean), [Redis vs Memcached — DigitalOcean managed Redis/Valkey](https://redisvsmemcached.com/managed-options/digitalocean-managed-redis/)
- Pasarelas en Ecuador: [Bluenova — PayPhone, Datafast, Kushki 2026](https://bluenova.com.ec/pasarelas-de-pago-en-ecuador-payphone-datafast-kushki-cual-elegir-2026/), [NM Tech Studio — comparativa 2026](https://www.nmtechstudio.com/blog/pasarelas-pago-ecuador-2026-comparativa)
- Dominio `.ec`: [Dynadot](https://www.dynadot.com/es/dominio/ec), [OVHcloud](https://www.ovhcloud.com/es/domains/tld/ec/)
- Firma electrónica: [Banco Central — certificados digitales](https://www.gob.ec/bce/tramites/emision-renovacion-certificados-digitales-firma-electronica), [Registro Civil — firma en archivo](https://www.gob.ec/dgrcic/tramites/adquisicion-certificado-firma-electronica-archivo)

---

## 17. Estado actual y limitaciones conocidas

### 17.1 Resultado del plan de pruebas (Plan de Pruebas – SAFE)

| Caso | Resultado | Nota |
|---|---|---|
| 1. Login de empresa | ✅ | — |
| 2. Registro con verificación por el buzón local | ✅ | La cuenta nueva entra al Tour |
| 3. Registrar empresa y ver obligaciones por noveno dígito | ✅ | Con la regla demo de IVA. La ciudad debe ser una capital provincial; el primer vencimiento aparece el mes siguiente |
| 4. Cierre financiero e indicadores | ✅ | Hay que llenar todo el balance (0 donde no aplica) y poner la utilidad en "Resultados acumulados" |
| 5. Simulador | ✅ | Cálculo verificado |
| 6. Solicitud en el marketplace respondida por el colaborador | ✅ | Falta en el PDF el paso "Simular pago aprobado" |
| 7. Postulación, aprobación y activación | ⚠️ | Requiere ClamAV activo; sin él responde 503. El resto del flujo funciona |
| 8. MFA de Admin y control de roles | ✅ | La pestaña se llama "Solicitudes"; la API responde 403 `ADMIN_REQUIRED` a una Empresa |

### 17.2 Limitaciones funcionales

- **Pagos:** solo simulados; sin pasarela real.
- **Normativa:** una sola regla demo (IVA). Anticipo IR, Cuota RIMPE, IR RIMPE Emprendedor, IR Sociedades y Retención en la fuente aparecen como "sin regla publicada".
- **Feriados demo:** solo capitales provinciales y fechas nacionales aproximadas.
- **Puntaje de salud:** oculto hasta que se valide la metodología.
- **Tutoriales:** catálogo vacío.
- **Correo en local:** no sale a Internet; se lee del buzón local.

### 17.3 Limitaciones técnicas

- **Límite de peticiones, freno de login y métricas en memoria:** una sola réplica de la API hasta usar un contador compartido. Este y los demás límites de crecimiento, con su solución, están en la sección 15.3.
- **Dos evaluadores de fórmulas distintos:** uno para indicadores (analizador propio) y otro para el simulador (AST). Funcionan, pero son dos motores que mantener.
- **`bundled-db`** no configura archivado WAL ni PITR.
- **Permisos de Admin** de grano grueso: un solo permiso (`ADMIN_ACCESS`).

---

## 18. Decisiones de diseño (para preguntas del público)

| Pregunta | Respuesta |
|---|---|
| ¿Por qué un monolito y no microservicios? | El equipo y la carga son pequeños. Un monolito modular da una sola transacción para cada caso de uso, despliegue simple y menos puntos de falla. Los módulos están separados por carpeta y se podrían extraer si algún día hiciera falta |
| ¿Por qué SQL explícito y no un ORM? | Control total de bloqueos (`FOR UPDATE`, `SKIP LOCKED`, bloqueos consultivos), consultas acotadas y legibles en revisión, y sin consultas ocultas. Hay ~600 sentencias `text()` con parámetros enlazados y ningún modelo ORM |
| ¿Por qué PostgreSQL? | Transacciones fuertes, `NUMERIC` exacto para dinero, restricciones de exclusión (sin choques de citas), triggers de inmutabilidad, cifrado con pgcrypto y búsqueda por trigramas, todo en un solo motor |
| ¿Por qué cookies y no JWT en el navegador? | Una cookie `HttpOnly` no es legible por JavaScript (protege contra XSS), la sesión se puede revocar al instante desde el servidor y el CSRF se cubre con doble envío |
| ¿Por qué una outbox? | Para no perder ni duplicar correos: el aviso se guarda en la misma transacción que el cambio y el worker lo entrega con reintentos e idempotencia |
| ¿Por qué evaluadores propios de fórmulas? | Los administradores editan fórmulas. Ejecutarlas con `eval` sería una puerta a ejecutar código. Los intérpretes de SAFE solo aceptan aritmética y variables conocidas |
| ¿Por qué guardar versiones y no actualizar? | Un indicador o una simulación es evidencia de lo que se calculó con las reglas de ese momento. Si cambia el catálogo, el historial no se reescribe |
| ¿Por qué ClamAV si los archivos son pocos? | Los adjuntos los abre un administrador. Un PDF o imagen maliciosa sería un ataque directo a la cuenta con más privilegios |
| ¿Por qué tipos generados desde OpenAPI? | Frontend y backend no pueden desincronizarse en silencio: CI falla si el contrato cambia y los tipos no |
| ¿Qué pasa si llegan muchos usuarios? | Medido hoy: 100 peticiones simultáneas sin errores en un solo proceso. La API no guarda estado propio, así que se pueden agregar copias detrás de un balanceador después de un único cambio: mover los contadores de límite a un almacén compartido. La sección 15 detalla las cuatro etapas, las señales para pasar de una a otra y su costo |
| ¿Por qué Caddy? | HTTPS automático, configuración corta y cabeceras de seguridad en un solo archivo |

---

## 19. Glosario

| Término | Significado |
|---|---|
| **RUC** | Registro Único de Contribuyentes (13 dígitos). El **noveno dígito** define el día de vencimiento de varias obligaciones del SRI |
| **SRI** | Servicio de Rentas Internas del Ecuador |
| **RIMPE** | Régimen Simplificado para Emprendedores y Negocios Populares |
| **Cierre financiero** | Registro mensual de balance y resultados de una empresa (`registro_financiero`) |
| **Benchmark / clúster** | Valores de referencia de un indicador para un grupo de industria |
| **Semáforo** | Verde, amarillo, rojo o no disponible, según el umbral del indicador |
| **Outbox** | Tabla de eventos pendientes que el worker procesa después del commit |
| **Unidad de trabajo** | Una transacción por petición, con commit explícito |
| **Step-up** | Pedir un segundo código MFA fresco antes de una acción sensible |
| **TOTP** | Código de 6 dígitos que cambia cada 30 s (app autenticadora) |
| **CSRF** | Ataque que hace que el navegador envíe una petición sin que el usuario lo quiera; SAFE lo bloquea con doble envío de token |
| **Entitlement** | Qué módulos y límites habilita el plan del usuario |
| **Idempotencia** | Repetir la misma petición no duplica el efecto (por ejemplo, un pago) |
| **Modo Tour** | Recorrido con datos de ejemplo para cuentas sin empresa |
| **`SAFE_MOCK`** | Proveedor de pagos simulado, solo en local y pruebas |
| **PITR** | Recuperación a un punto en el tiempo de la base de datos |

---

## 20. Mapa de archivos clave

| Tema | Archivo |
|---|---|
| Arranque de la API | `backend/app/main.py` |
| Configuración | `backend/app/core/config.py`, `backend/.env.example` |
| Transacciones | `backend/app/db/unit_of_work.py` |
| Errores | `backend/app/core/errors.py` |
| CSRF / permisos de Admin | `backend/app/core/csrf.py`, `backend/app/core/authorization.py` |
| Sesiones y login | `backend/app/modules/identity/sessions.py`, `backend/app/api/v1/auth.py` |
| Cierres financieros | `backend/app/modules/finance/drafts.py` |
| Indicadores y diagnóstico | `backend/app/modules/finance/indicators.py`, `diagnostics.py` |
| Calendario tributario | `backend/app/modules/obligations/calendar.py`, `instances.py` |
| Simulador | `backend/app/modules/simulations/execution.py`, `formulas.py` |
| Marketplace | `backend/app/modules/marketplace/reservations.py`, `payments.py`, `lifecycle.py` |
| Postulaciones | `backend/app/modules/professional_applications/files.py`, `lifecycle.py` |
| Outbox y worker | `backend/app/modules/notifications/outbox.py`, `worker.py`, `backend/app/worker.py` |
| Esquema de base | `backend/alembic/baseline/safe_baseline_schema.sql`, `backend/alembic/versions/` |
| Datos demo | `backend/scripts/seed_demo.py` |
| Rutas del frontend | `frontend/src/App.tsx`, `frontend/src/routes/` |
| Cliente de API | `frontend/src/api/client.ts`, `frontend/src/api/generated/` |
| Estado del portal | `frontend/src/auth/AuthContext.tsx`, `frontend/src/portal/PortalDataContext.tsx` |
| Despliegue | `deploy/compose.yaml`, `deploy/Caddyfile`, `backend/Dockerfile`, `frontend/Dockerfile` |
| CI | `.github/workflows/ci.yml`, `e2e.yml`, `security.yml` |
| Puertas de calidad | `backend/check.py` |

---

## 21. Sugerencia de estructura para la presentación

1. **Problema y propuesta** (sección 2): la pyme ecuatoriana, sus números y el SRI.
2. **Demo en vivo** con las cuentas demo, siguiendo el plan de pruebas (17.1): dashboard → cierre financiero → indicadores → obligaciones → simulador → marketplace → portal Admin con MFA.
3. **Arquitectura** (4.1 y 4.2): diagrama de componentes y por qué un monolito modular.
4. **Stack** (3): una diapositiva con las tecnologías por capa.
5. **Base de datos** (7): cifras, diagrama de relaciones y "la base también protege" (inmutabilidad, exclusión, dinero exacto).
6. **Un flujo de punta a punta** (9.4 u 9.8) como diagrama de secuencia.
7. **Seguridad** (10): tabla amenaza → control.
8. **Calidad** (11): 977 + 789 + 91 pruebas, CI y puertas automáticas.
9. **Producción** (14): arquitectura objetivo, fases y brechas pendientes.
10. **Escalabilidad** (15.1 y 15.4): cuánto soporta hoy (medido) y las etapas para crecer.
11. **Costos** (16.2): los tres escenarios en una tabla.
12. **Limitaciones y próximos pasos** (17 y 14.2).
13. **Preguntas** con apoyo de la sección 18.
