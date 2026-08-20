# Diseño de reorganización del repositorio y documentación del backend de SAFE

**Fecha:** 2026-08-20
**Estado:** diseño aprobado por el usuario; especificación pendiente de revisión escrita
**Alcance:** preparación del repositorio y documentación; no incluye implementación del backend

## 1. Propósito

SAFE es actualmente una aplicación React 18 + TypeScript + Vite 5 de alta fidelidad que funciona exclusivamente con datos y sesiones simuladas. Este cambio separará físicamente esa aplicación del futuro backend y dejará documentados la arquitectura, el contrato de API y el orden de implementación del backend sin alterar el comportamiento del frontend.

El resultado debe permitir desarrollar y conectar el backend progresivamente, reemplazando mocks detrás de una futura capa de datos del frontend sin rediseñar las pantallas existentes.

## 2. Fuentes de verdad

La documentación se derivará en este orden:

1. Rutas, pantallas, tipos, Contexts, cálculos y datos mock presentes en el código de `src/`.
2. El `README.md` vigente y la configuración actual de npm, TypeScript y Vite.
3. El encargo aprobado para esta reorganización.
4. El historial Git únicamente como antecedente de nombres o decisiones, siempre validado contra el código actual.

El commit actual eliminó documentos y pruebas históricas. Esos archivos no se restaurarán ni se considerarán autoridad frente al frontend vigente.

## 3. Estado observado

- El árbol de trabajo está limpio sobre `main` y sincronizado con `origin/main` al comenzar la tarea.
- No existe backend, cliente HTTP, uso de `fetch`, Axios ni endpoints `/api/`.
- La sesión mock se almacena en `localStorage` y los permisos de ruta se evalúan solamente en React.
- `PortalDataContext` mantiene en memoria datos y mutaciones de Empresa y Colaborador.
- `AdminDataContext` mantiene en memoria datos administrativos provenientes de `semilla.json` y genera auditoría simulada.
- Existen reglas autoritativas simuladas en el cliente para finanzas, indicadores, diagnóstico, obligaciones, simulaciones, planes, disponibilidad, solicitudes y métricas administrativas.
- `npm run build` ejecuta `tsc -b && vite build`; no hay scripts independientes de lint ni typecheck.

## 4. Estructura objetivo

```text
SAFE/
├── .gitignore
├── README.md
├── frontend/
│   ├── .gitignore
│   ├── src/
│   ├── public/
│   ├── favicon.ico
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── backend/
│   ├── README.md
│   ├── ARCHITECTURE.md
│   ├── API_CONTRACT.md
│   └── IMPLEMENTATION_PLAN.md
└── docs/
    └── superpowers/specs/
        └── 2026-08-20-safe-repository-backend-design.md
```

`backend/` contendrá exclusivamente archivos Markdown en esta fase. No se crearán archivos Python, configuración de dependencias, migraciones, contenedores, variables de entorno, pruebas ni carpetas conceptuales del backend.

## 5. Movimiento del frontend y reglas Git

Se creará `frontend/` y se utilizará `git mv` para conservar detección de renombres e historial. Se moverán:

- `.gitignore` a `frontend/.gitignore`, sin modificar su contenido;
- `src/`;
- `public/`;
- `favicon.ico`;
- `index.html`;
- `package.json`;
- `package-lock.json`;
- `tsconfig.json`;
- `vite.config.ts`.

Se creará un `.gitignore` nuevo en la raíz. Su responsabilidad será cubrir artefactos comunes del repositorio, secretos locales y artefactos previsibles del backend futuro. Incluirá exactamente estas familias de reglas:

- editores y sistema operativo: `.vscode/`, `.idea/`, `.DS_Store` y `Thumbs.db`;
- logs: `*.log`;
- secretos locales: `.env` y `.env.*`, conservando expresamente `!.env.example`;
- Python futuro: `__pycache__/`, `*.py[cod]`, `.venv/`, `.pytest_cache/`, `.mypy_cache/` y `.ruff_cache/`;
- cobertura futura: `.coverage`, `coverage.xml` y `htmlcov/`.

Las dependencias y salidas específicas de Vite seguirán cubiertas por `frontend/.gitignore`. No se duplicarán allí reglas ni se cambiará el archivo existente.

No se añadirá un `package.json` raíz ni se convertirá el repositorio en un workspace npm. Los comandos del frontend se ejecutarán desde `frontend/`.

### Riesgo de rutas

El riesgo es bajo porque:

- el alias `@` se resuelve desde `vite.config.ts` mediante `__dirname`;
- `tsconfig.json` resuelve `@/*` contra `./src/*`;
- `index.html` y `favicon.ico` permanecerán juntos en la raíz de Vite;
- `public/` se moverá completo, preservando rutas absolutas como `/auth/*`, `/roles/*` y `/team/*`;
- los imports del código no dependen de archivos situados fuera del proyecto frontend.

Solo se corregirán referencias rotas causadas por el movimiento. No se harán refactors visuales, funcionales ni de tipos.

## 6. Documentación de la raíz

El nuevo `README.md` raíz explicará:

- qué es SAFE;
- la separación `frontend/` y `backend/`;
- el stack real del frontend;
- instalación, desarrollo, build y preview desde `frontend/`;
- que el frontend usa mocks y no dispone de integraciones reales;
- que el backend aún no está implementado;
- el stack y la arquitectura previstos del backend;
- el objetivo de reemplazar mocks progresivamente sin rehacer vistas.

No afirmará que existe una API, base de datos, correo, pagos o almacenamiento operativo.

## 7. Documentación del backend

### 7.1 `backend/README.md`

Será el punto de entrada para desarrolladores. Resumirá propósito, estado, stack, monolito modular, módulos, principios, documentos relacionados y exclusiones de esta fase. El frontend será la referencia de experiencia de usuario; el backend será la autoridad futura de reglas, persistencia, seguridad y autorización.

### 7.2 `backend/ARCHITECTURE.md`

Definirá el monolito modular con capas `api`, `application`, `domain` e `infrastructure` para los módulos:

- `identity`;
- `company`;
- `billing`;
- `finance`;
- `tax`;
- `diagnostics`;
- `marketplace`;
- `notifications`.

El portal administrativo será una superficie de aplicación y lectura transversal, no un dominio genérico que exponga CRUD de tablas. Cada operación administrativa delegará en el módulo propietario y exigirá permisos granulares y auditoría.

El documento incluirá:

- dependencias permitidas entre capas;
- sesiones opacas mediante cookie `HttpOnly`, `Secure` y `SameSite` apropiado;
- Argon2id, recuperación de contraseña, MFA y rate limiting;
- autorización de empresa activa y prevención de IDOR;
- `Decimal`, PostgreSQL `NUMERIC` y reglas de redondeo;
- versionamiento financiero `BORRADOR`, `VIGENTE`, `REEMPLAZADO`;
- parser controlado de fórmulas con AST, sin `eval` ni `exec`;
- transacciones atómicas e idempotencia;
- puertos/adapters para pagos, correo, archivos, reloj y evaluación de expresiones;
- evolución hacia API, worker y scheduler con Outbox Pattern cuando corresponda;
- auditoría sin secretos ni datos sensibles innecesarios;
- estrategia de pruebas unitarias, integración, contrato y E2E;
- inventario completo de lógica que deberá migrar desde el frontend;
- inventario completo de mocks y su reemplazo progresivo.

Los helpers exclusivamente presentacionales, como formato de moneda, fecha, porcentaje, estilos, iconos y tema local, permanecerán en el frontend.

### 7.3 `backend/API_CONTRACT.md`

El contrato se diseñará desde pantallas y casos de uso, no desde tablas. Usará `/api/v1` y tres formas de alcance:

- recursos explícitos bajo `/companies/{company_id}/...` para operaciones empresariales;
- recursos del actor autenticado bajo `/users/me` y `/collaborator/me/...`;
- operaciones administrativas bajo `/admin/...`, autorizadas por permisos específicos.

El `company_id` explícito no será una autorización. Cada request validará sesión, pertenencia o acceso, estado de empresa, plan, permiso y operación.

Se documentarán endpoints agregadores para los dashboards de Empresa, Colaborador y Administrador. Las escrituras permanecerán en el módulo dueño de la operación.

Para cada endpoint se indicarán método, ruta, roles, permiso, descripción, request, response, errores y pantallas consumidoras. El documento también contendrá:

- catálogo de DTOs para evitar repetir esquemas completos en cada endpoint;
- mapeo `Frontend type → API DTO → Backend concept`;
- respuestas de éxito y sobre de error con códigos estables;
- códigos HTTP 400, 401, 403, 404, 409, 422, 429 y 500;
- paginación uniforme con `page`, `page_size`, `search` y `sort`;
- OpenAPI como fuente para generar el cliente TypeScript;
- idempotencia para pagos, webhooks y operaciones sensibles;
- reglas de concurrencia para versiones, solicitudes, pagos, disponibilidad y citas.

### 7.4 `backend/IMPLEMENTATION_PLAN.md`

Describirá las fases 0 a 13 en orden de dependencias. Cada fase incluirá objetivo, dependencias, trabajo backend, integración frontend, mocks reemplazados, pruebas y Definition of Done. Ningún mock se eliminará hasta que su caso de uso disponga de API equivalente y pruebas suficientes.

## 8. Estrategia de migración del frontend

La evolución futura será:

```text
Screen
  ↓
frontend data layer
  ↓
generated API client
  ↓
FastAPI
```

Los Contexts podrán seguir coordinando estado visual o caché durante la transición, pero dejarán de ser persistencia y autoridad de negocio. Cada fase conectará un flujo vertical existente, verificará paridad y solo entonces retirará el mock correspondiente.

## 9. Decisiones de contrato que deben quedar abiertas

La documentación expondrá, sin resolver arbitrariamente, estas inconsistencias del prototipo:

- roles `EMPRESA`, `COLABORADOR` y `ADMIN` frente a nombres de seed como `USUARIO_EMPRESA` y `ADMINISTRADOR`;
- `Empresa.plan`, `PlanCodigo` y el plan administrativo como representaciones divergentes;
- estados de marketplace definidos para pago y aceptación, aunque la UI salta de `ENVIADA` a `CONTACTO_LIBERADO`;
- registros financieros con estados versionados, aunque la edición mock muta registros en memoria;
- audiencias de tutoriales que no coinciden entre tipos del portal y seed administrativo;
- campos camelCase del portal frente a registros snake_case administrativos;
- ajustes mock que muestran API, base de datos o correo como operativos pese a que no existen;
- formulario público de contacto sin evidencia de persistencia;
- archivos de postulación sin política definida de almacenamiento, tamaño, análisis o retención.

Estas decisiones deberán cerrarse en la fase propietaria antes de implementar sus contratos definitivos.

## 10. Verificación

Después de mover los archivos y escribir la documentación se ejecutará:

1. `npm install` desde `frontend/`.
2. `npm run build` desde `frontend/`.
3. Validación sintáctica de `frontend/package.json`.
4. Revisión de `git status`, `git diff`, `git diff --check` y resumen de renombres.
5. Comparación del inventario de assets y archivos frontend antes y después.
6. Confirmación de que los imports y rutas públicas conservan su resolución.
7. Confirmación de que `backend/` contiene únicamente `.md`.
8. Búsqueda de archivos Python o configuración backend no autorizada.
9. Revisión cruzada de módulos, endpoints, DTOs, mocks y fases entre los cuatro documentos.
10. Confirmación de que no se ejecutó commit ni push.

No se ejecutará lint separado porque no está configurado. El typecheck forma parte de `npm run build` mediante `tsc -b`.

## 11. Criterios de aceptación

- El frontend se encuentra íntegramente en `frontend/` y conserva diseño, comportamiento, rutas, assets, mocks y cálculos.
- El `.gitignore` original existe en `frontend/.gitignore` sin cambios y la raíz tiene un `.gitignore` nuevo con alcance de repositorio.
- El frontend instala dependencias y compila desde su nueva ubicación.
- El README raíz describe comandos y estado reales.
- `backend/` contiene únicamente los cuatro Markdown acordados.
- La arquitectura documenta seguridad, módulos, capas, transacciones, dinero, fórmulas, eventos, integraciones, auditoría y testing.
- Los inventarios citan archivos reales y distinguen lógica autoritativa de presentación.
- El contrato de API cubre las pantallas y flujos existentes y no es una lista genérica de CRUD.
- El plan de implementación respeta dependencias y permite reemplazar mocks gradualmente.
- Las inconsistencias del prototipo se registran como decisiones pendientes.
- No se implementa backend, no se elimina ningún mock y no se cambia comportamiento del producto.
- No se realiza commit ni push.
