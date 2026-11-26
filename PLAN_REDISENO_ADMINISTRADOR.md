# Rediseño Perfil Administrador — Evaluación y plan

> Revisión del 25 nov 2026 sobre `main`. Incluye los 10 commits que llegaron después de `5eda6a6`:
> - 9 de Colaborador (dashboard, solicitudes, perfil, editar perfil, configuración, vista previa y tutoriales).
> - 1 de Admin (`abbee07`, dashboard con `KpiTile`).
> - La restauración de "Mis solicitudes" de Empresa (`ab79a4a`).
>
> Este documento reemplaza a `PLAN_REDISENO_COLABORADOR.md`. Es un plan para 3 personas y no cambia código.

## 1. Resumen

Empresa y Colaborador ya comparten un mismo lenguaje: `@/portal/viz`, `Migas`, (i) del modo guiado, banda azul, índice de secciones, píldoras de filtro y `formatValor`.

Administrador sigue siendo un producto aparte:
- Tiene su propio kit de interfaz (`portal/admin/components/ui/*`) y su propia hoja de estilos (`portal/admin/admin.css`).
- `@/portal/viz` solo se usa en el Dashboard: el commit `abbee07` ya pasó sus KPIs a `KpiTile`.
- No tiene ninguna (i) del modo guiado.
- Solo usa `Migas` en Editar cuenta.
- Muestra códigos en crudo en casi todas las tablas.

**El problema más grave es el modo oscuro.** Admin no tiene botón de tema, pero hereda la preferencia que el usuario guardó en el navegador (`safe.portal.tema`). Si alguien activó el modo oscuro como Empresa o Colaborador, al entrar como Admin ve:
- Los títulos de página, los números de los KPIs y los nombres en las tablas a **1:1 (invisibles)**.
- La pestaña activa como un botón blanco con el texto invisible.
- Los botones secundarios a 1,09:1.

**Causa:** `admin.css` define sus variables con la paleta fija (`--admin-gray-900: var(--gray-900)`, `--admin-safe-700: var(--safe-primary-700)`), no con los tokens semánticos que sí cambian con el tema (`--ink-900`, `--card`, `--line`). El bloque `.dark .admin-surface` solo corrige los colores de los chips.

## 2. Cómo se evaluó

- **Cuenta:** `admin@safe.ec` (seeder demo, con 2FA por TOTP).
  - Para comparar, las cuentas de Empresa y Colaborador ya revisadas en la ronda anterior.
- **Temas y tamaño:** claro y oscuro, a 1440 px.
- **Pantallas:**
  - Dashboard y Usuarios (pestañas Empresas, Colaboradores, Solicitudes, Eliminación de cuentas y Usuarios sin empresa, más el modal de detalle).
  - Parámetros normativos, Planes y permisos, Alertas y contenido, Incidencias y auditoría, Alertas de seguridad.
  - Video tutoriales y Configuración.
- **Contraste:** el mismo script de las rondas anteriores. Recorre cada texto visible y calcula su contraste real contra el fondo efectivo; el mínimo WCAG 2.2 es 4.5:1 para texto normal y 3:1 para texto grande. Las fallas graves se confirmaron con captura.
- **Código:**
  - 6 pantallas usan `AdminKpiCard` plano.
  - 15 archivos usan `AdminStatusBadge`, que muestra el código tal cual (`status.replace(/_/g, ' ')`).
  - `AdminDataTable` es una tabla propia: pagina, pero no ordena ni tiene "Ver más".
  - Hay 0 usos de `AyudaInfo`.

## 3. Contraste medido

### 3.1 Modo oscuro (crítico)

| Token / uso | Contraste | Dónde aparece |
|---|---|---|
| `--admin-gray-900` → `--gray-900` (`oklch(0.25 0.021 250)`) | **1:1 (invisible)** | Título h1 de **todas** las pantallas, números de KPIs ("1", "3", "0"), nombres en tablas ("Café Sierra Norte", títulos de comunicaciones y obligaciones), nombre y apellido en Configuración |
| `--admin-safe-900` / `safe-primary-900` (`oklch(0.28 0.076 253.5)`) | **1,09:1** | Pestaña activa (fondo blanco con texto oscuro sobre oscuro), botones secundarios "Exportar Excel", "Exportar página", "Editar cuenta", "Volver a auditoría" |
| `--admin-gray-700` → `--gray-700` (`oklch(0.41 0.026 253)`) | **1,8:1** | Descripciones de página, etiquetas de filtros ("Categoría", "Estado"), encabezados de KPI, "Limpiar", textos de formularios. Entre 8 y 36 textos por pantalla |
| `navy` como texto en enlaces del Dashboard | 1,8:1 | "Ver todas las empresas", "Ver todas las postulaciones" |
| `emerald-deep` / `amber-deep` en chips | 3,2–3,5:1 | "ACTIVO", "ACTIVA", "PROGRAMADA", "BORRADOR", deltas "+4" |
| `destructive` | 4,0:1 | "Suspender cuenta" |
| `ink-500` (texto secundario) | 4,4:1 | Notas de KPIs, descripciones en tablas |

### 3.2 Modo claro

| Token / uso | Contraste | Dónde aparece |
|---|---|---|
| `ink-500` / `--gray-500` | **3,33–3,62:1** | Notas de KPIs, descripciones bajo los nombres en tablas, etiquetas de la cuenta. En todas las pantallas |
| `emerald-deep` en chips | 3,19–3,21:1 | Todos los chips "ACTIVO" / "ACTIVA" |
| `amber-deep` en chips | 3,45–3,5:1 | "PROGRAMADA", "BORRADOR", "Pendiente" |
| `destructive` | 4,02:1 | "Suspender cuenta" (texto rojo sobre rosa) |

### 3.3 Resultado por pantalla

| Pantalla | Claro | Oscuro |
|---|---|---|
| Dashboard | `ink-500` (×20), chips | Título 1,13:1; enlaces "Ver todas…" 1,8:1; descripción 2,04:1 |
| Usuarios | `ink-500`, chips, "Suspender cuenta" | **Título, KPIs y nombre de la empresa 1:1**, pestaña activa 1,09:1, descripciones 1,8:1 |
| Parámetros | `ink-500`, chips | **Título y nombres de obligaciones 1:1 (×6)**, 36 textos a 1,8:1 |
| Planes y permisos | `ink-500`, chips | **Título y KPIs 1:1 (×8)**, 21 textos a 1,8:1 |
| Alertas y contenido | `ink-500`, chips verdes y ámbar | **Título y comunicaciones 1:1 (×7)**, 31 textos a 1,8:1 |
| Incidencias y auditoría | `ink-500` | **Título y KPIs 1:1**, pestañas 1,09:1 |
| Alertas de seguridad | `ink-500` | **Título y KPIs 1:1**, "Volver a auditoría" 1,09:1 |
| Video tutoriales | `ink-500` | **Título y KPIs 1:1** |
| Configuración | `ink-500` | **Título, nombre y apellido 1:1**, "Editar cuenta" 1,09:1 |

## 4. Diagnóstico — Administrador

| # | Hallazgo | Dónde | Impacto |
|---|---|---|---|
| A1 | **Modo oscuro roto:** las variables de `admin.css` apuntan a la paleta fija, no a los tokens que cambian con el tema (§3.1) | Todas | Pantallas ilegibles para quien activó el modo oscuro en otra cuenta |
| A2 | No hay botón de tema en la barra superior de Admin, pero sí hereda el tema guardado | `AdminTopbar` | El admin no puede volver a claro desde su portal |
| A3 | Barra superior con el texto fijo "Administración SAFE" (igual que el "Perfil Colaborador" que ya se corrigió) | `AdminTopbar` | Espacio desaprovechado; inconsistente con Empresa |
| A4 | KPIs planos (`AdminKpiCard`): número y nota, sin variación ni tendencia, en grillas de 4 columnas con 2 o 3 tarjetas (huecos a la derecha). El Dashboard ya usa `KpiTile` | Usuarios (2), Planes (4), Incidencias (3), Alertas de seguridad (3), Tutoriales (2) | Mismo problema que C1 y H5 |
| A5 | Códigos en crudo en chips y tablas: "ACTIVO", "ACTIVA", "PROGRAMADA", "BORRADOR", "AVISO", "TODOS", "EMPRESA", "TRIBUTARIA", "SRI", "SEMESTRAL", "PRIORITARIO DEDICADO", "INTERNAL_ERROR", "DEMO_ONLY", "ANTICIPO_IR". `AdminStatusBadge` solo cambia `_` por espacio | Todas las tablas | Se ve sin terminar; es lo mismo que H18 y C4 |
| A6 | Textos técnicos o en inglés: "Datos cargados desde el backend", "Cargando el expediente desde el backend", "…cuando el backend las escriba…", "planes con entitlements habilitados", "…por la política DOA", "Error HTTP 500 en collaborators" | Usuarios, Auditoría, Planes, Alertas, Incidencias | Jerga interna visible |
| A7 | Fechas con formatos mezclados: "2026-08-15 09:00" junto a "05 ago 2026, 10:30 a. m." | Alertas y contenido | No usa el formato es-EC de `formato.ts` |
| A8 | `AdminDataTable`: no se puede ordenar y la columna de acciones solo tiene iconos (ojo, lápiz, papelera) | Todas | Inferior al `DataTable` de `viz`, que tiene orden y "Ver tabla" |
| A9 | Filtros en fila con etiqueta encima (hasta 6: Tipo, Estado, Audiencia, Desde, Hasta y búsqueda). Las fechas aparecen como `dd/mm/aaaa` nativo | Alertas, Incidencias, Parámetros, Tutoriales | Empresa usa píldoras y filtros compactos |
| A10 | Muestra "Sin resultados — Ajusta los filtros para continuar" sin ningún filtro aplicado (el mismo bug que ya se corrigió en Tutoriales de colaborador) | Historial de Parámetros, Video tutoriales | Estado vacío engañoso |
| A11 | Las pestañas usan una cápsula blanca con contador, distinta de las pestañas de Empresa (Mi Empresa, detalle financiero) | Usuarios, Parámetros, Planes, Alertas, Incidencias | Dos sistemas de pestañas |
| A12 | "Volver a auditoría" es un botón arriba a la derecha en lugar de `Migas` | Alertas de seguridad | Inconsistente con las 3 personas |
| A13 | El modal de detalle (empresa o colaborador) es una lista plana de pares etiqueta-valor con códigos en crudo, y el foco cae en el título con un recuadro amarillo | Usuarios | Mucho texto sin jerarquía; Empresa usa encabezado y bloques |
| A14 | "Suspender cuenta" es un botón rojo dentro de cada fila de la tabla | Usuarios | Acción destructiva con demasiado peso visual; mejor dentro del detalle o en un menú |
| A15 | Configuración con el diseño antiguo: sin índice, switches verdes (color del semáforo), "Recordatorios tributarios" (no aplica a un admin), "Frecuencia del resumen" suelta y "Configuración global: no disponible en esta versión" | Configuración | Empresa y Colaborador ya usan índice, `EncabezadoSeccion` y `FilaAvanzada` |
| A16 | Los campos de contraseña casi no se distinguen del fondo (borde muy tenue) | Configuración | Formulario que parece vacío |
| A17 | "Resumen de la plataforma": 12 meses con datos solo en el último. Once meses vacíos ocupan todo el ancho | Dashboard | Gráfica casi en blanco; conviene el rango de `RangeTabs` (3/6/12 meses) |
| A18 | "Empresas recientes" muestra 1 elemento en una tarjeta alta | Dashboard | Espacio muerto (como C5) |
| A19 | El aviso "Solo lectura — datos demostrativos" ocupa una banda completa arriba de la tabla | Alertas y contenido | Ruido; mejor como nota dentro del encabezado |
| A20 | No hay (i) del modo guiado en ninguna pantalla ni formulario (diálogos de plan, parámetro, tutorial, comunicación) | Todas | Inconsistente con Empresa y Colaborador |
| A21 | Sin `Reveal` ni `stagger-children`: solo llega la entrada genérica de `PortalLayout` | Todas | Menos pulido que las otras dos personas |

## 5. Contraste con Empresa y Colaborador

| Aspecto | Empresa | Colaborador (después de los commits de Paula) | Administrador hoy |
|---|---|---|---|
| Sistema de componentes | `@/portal/viz` y componentes de portal | `@/portal/viz` y componentes de portal | Kit propio (`admin.css` y `components/ui/*`); `viz` solo en el Dashboard |
| KPIs | `KpiTile` | `KpiTile` | `KpiTile` en el Dashboard; `AdminKpiCard` plano en las otras 5 pantallas |
| Tablas | `DataTable` (orden, paginación) | `DataTable` / filas | `AdminDataTable` (solo paginación) |
| Filtros | Píldoras y filtros compactos | Píldoras | Fila de `select` con etiqueta encima |
| Estados | Lenguaje natural con icono | Mapa único `estado.ts` | Códigos en mayúscula |
| Encabezado | Banda azul en el Marketplace; títulos con acción | Banda azul en Perfil y Vista previa | `AdminPageHeader` sencillo |
| Configuración | Índice, `EncabezadoSeccion`, `FilaAvanzada` | El mismo esqueleto | Diseño antiguo |
| Regreso | `Migas` | `Migas` | Botón "Volver a…" |
| Modo guiado | (i) en todo | (i) en dashboard y solicitudes | Ninguno |
| Tema | Botón en la barra superior | Botón en la barra superior | Sin botón; hereda el tema e invisible en oscuro |
| Movimiento | `Reveal` y cascadas | Cascadas | Solo la entrada genérica |

## 6. Dirección de diseño

Mismas reglas que Empresa y Colaborador:

1. **Cada pantalla responde tres preguntas:** ¿cómo está la plataforma? (KPI con variación), ¿qué cambió? (tendencia o actividad) y ¿qué hago? (cola de pendientes y acción).
2. **Un solo sistema.** `admin.css` deja de definir colores propios: `--admin-*` apunta a los tokens semánticos (`--ink-*`, `--card`, `--surface`, `--line`, `--navy-*`). A mediano plazo, `AdminKpiCard` pasa a `KpiTile`, `AdminDataTable` pasa a `DataTable` y `AdminStatusBadge` pasa al chip de estado del portal. No se crean componentes nuevos si ya existen.
3. **Lenguaje natural:** ningún código interno en pantalla, con un mapa por dominio (estados, audiencias, tipos, categorías, periodicidad). Las fechas van en formato es-EC.
4. **Semáforo:** verde, ámbar y rojo solo para estado, con icono y texto. Los switches usan el color de marca.
5. **Contraste:** mínimo 4.5:1 para texto y 3:1 para elementos visuales, en ambos temas.

## 7. Plan por pantalla

| Pantalla | Rediseño | Componentes |
|---|---|---|
| Barra superior | Botón de tema (`BotonTema`), notificaciones y avatar con nombre y rol. Quitar el texto fijo "Administración SAFE" o convertirlo en marca | `BotonTema` |
| Dashboard | Ya tiene `KpiTile`. Falta: `RangeTabs` en "Resumen de la plataforma" (empezar en 6 meses y ocultar meses vacíos), "Pendientes de revisar" (postulaciones, eliminaciones e incidencias abiertas) como cola con acción, y fusionar "Empresas recientes" y "Solicitudes recientes" en una lista de actividad que llene la fila | `TrendChart`, `RangeTabs`, `stagger-children` |
| Usuarios | 2 `KpiTile` (empresas y colaboradores con variación del mes) más "Postulaciones pendientes" y "Eliminaciones pendientes" para llenar 4 columnas. Pestañas del portal. Tabla ordenable con estados legibles. "Suspender" pasa al detalle o a un menú "⋯". Modal de detalle con encabezado (avatar, nombre, estado) y bloques (Cuenta, Empresa, Suscripción) | `KpiTile`, `DataTable`, `Dialog` |
| Parámetros normativos | Nombre legible como columna principal y el código como texto secundario pequeño. Categoría, institución y periodicidad en lenguaje natural. Historial con un estado vacío real ("Aún no hay cambios registrados"). (i) en cada campo del diálogo de parámetro | `DataTable`, `AyudaInfo` |
| Planes y permisos | Quitar "entitlements". Tarjetas de plan (precio, límites y módulos) en lugar de la tabla, o tabla con "Soporte" legible. "Última actualización" deja de ser KPI y pasa a nota del encabezado | `KpiTile`, `AyudaInfo` |
| Alertas y contenido | Filtros en píldoras por tipo y estado; fechas en un solo formato. El aviso "Solo lectura" pasa a nota del encabezado. Quitar "política DOA" | Píldoras, `formatFecha` |
| Incidencias y auditoría | 3 KPIs en una grilla de 3 (sin hueco). Códigos legibles ("Error interno", "Demostración"). Módulos en español | `KpiTile`, `DataTable` |
| Alertas de seguridad | `Migas` ("← Incidencias y auditoría / Alertas de seguridad") en lugar del botón. KPIs en grilla de 3 | `Migas`, `KpiTile` |
| Video tutoriales | Estado vacío real ("Aún no hay tutoriales. Crea el primero.") con el botón "Subir tutorial". KPIs en la grilla correcta | — |
| Configuración | Mismo esqueleto que Empresa y Colaborador: índice, Cuenta (avatar), Seguridad (2FA obligatoria con estado "Activada"), Notificaciones (solo las que aplican a un admin) y Preferencias (tema y modo guiado). La "Configuración global" no disponible se retira o pasa a una nota | `IndiceSecciones`, `EncabezadoSeccion`, `FilaAvanzada` |

## 8. Reparto en 3 personas

Cada archivo tiene un solo dueño. **Primero entra el PR corto de la Persona A** (tokens de `admin.css` y la barra superior). Sin eso, cualquier cambio visual en oscuro se mide sobre una base rota.

| | Persona A — Base, tema y Dashboard | Persona B — Usuarios, Planes y Parámetros | Persona C — Contenido, Auditoría, Tutoriales y Configuración |
|---|---|---|---|
| Rama | `feat/admin-base` y luego `feat/admin-dashboard` | `feat/admin-usuarios-planes` | `feat/admin-contenido-auditoria` |
| Archivos exclusivos | `portal/admin/admin.css`, `portal/admin/components/**`, `portal/admin/lib/**`, `portal/admin/dashboard/**`, `index.css` (solo si hace falta) | `portal/admin/usuarios/**`, `portal/admin/planes/**`, `portal/admin/parametros/**` | `portal/admin/contenido/**`, `portal/admin/auditoria/**`, `portal/admin/tutoriales/**`, `portal/admin/configuracion/**` |
| Hallazgos que cierra | A1–A3, A5 (mapa de estados en `lib/`), A8 y A9 (componentes base), A17, A18, A21 | A4, A6, A11, A13, A14 y A20 en sus pantallas | A4, A6, A7, A10, A12, A15, A16, A19 y A20 en sus pantallas |

### Persona A — Base, tema y Dashboard

**PR base (primero):**
- [ ] `admin.css`: todas las variables `--admin-*` apuntan a tokens semánticos (`--ink-900`, `--ink-700`, `--ink-500`, `--card`, `--surface`, `--line`, `--navy-*`). Se borra el bloque `.dark .admin-surface`, salvo lo que siga haciendo falta.
- [ ] Pestaña activa, botones secundarios y bordes de inputs legibles en ambos temas (≥ 4.5:1 en texto y ≥ 3:1 en bordes).
- [ ] `BotonTema` y avatar en `AdminTopbar`.
- [ ] `lib/etiquetas.ts`: un mapa único de códigos a texto (estados, audiencias, tipos, categorías, periodicidad, módulos). `AdminStatusBadge` lo usa e incluye icono.
- [ ] `AdminDataTable`: orden por columna y acciones con texto o `aria-label` visible en tooltip. Alternativa: migrar a `DataTable` de `viz` si cubre la paginación.
- [ ] `AdminKpiCard` pasa a ser un envoltorio de `KpiTile`, así todas las pantallas lo heredan sin tocar sus archivos. La grilla se adapta a 2, 3 o 4 tarjetas.
- [ ] Estado vacío de `AdminEmptyState` con dos variantes: "sin datos" (con acción) y "sin resultados para los filtros".
- [ ] Repetir el script de contraste en todas las pantallas de Admin en ambos temas.

**Dashboard:**
- [ ] `RangeTabs` en "Resumen de la plataforma" y ocultar los meses vacíos iniciales.
- [ ] Cola "Pendientes de revisar" con acción.
- [ ] Actividad reciente que llene la fila.
- [ ] (i) en KPIs y gráfica (`dashboard/ayudas-campos.ts`).

### Persona B — Usuarios, Planes y Parámetros

- [ ] Usuarios:
  - 4 KPIs.
  - Tabla con estados legibles.
  - "Suspender" fuera de la fila.
  - Modal de detalle con encabezado y bloques.
  - Quitar "Datos cargados desde el backend".
- [ ] Planes: quitar "entitlements"; soporte y límites legibles; "Última actualización" como nota; (i) en el diálogo de plan.
- [ ] Parámetros:
  - Nombre como columna principal y código secundario.
  - Categoría, institución y periodicidad legibles.
  - Historial con un estado vacío real.
  - (i) en el diálogo de parámetro y en `HealthMethodologyPanel`.
- [ ] Revisar con 375 px que las tablas no hagan scroll horizontal en las columnas principales (en móvil, ocultar columnas secundarias).

### Persona C — Contenido, Auditoría, Tutoriales y Configuración

- [ ] Alertas y contenido:
  - Filtros en píldoras.
  - Fechas es-EC.
  - Nota de "Solo lectura" en el encabezado.
  - Quitar "política DOA".
  - (i) en los diálogos de comunicación y plantilla.
- [ ] Incidencias: KPIs en grilla de 3; códigos y módulos legibles; texto de vacío sin "backend".
- [ ] Alertas de seguridad: `Migas` y KPIs en grilla de 3.
- [ ] Video tutoriales: estado vacío real con acción; (i) en el diálogo de tutorial.
- [ ] Configuración:
  - Esqueleto de Empresa.
  - Notificaciones que aplican a un admin.
  - Preferencias (tema y modo guiado).
  - Inputs de contraseña visibles.
  - Quitar "Configuración global" o dejarla como nota.

## 9. Reglas para no chocar entre ramas

1. Solo la Persona A toca `admin.css`, `portal/admin/components/**` y `portal/admin/lib/**`. Si B o C necesitan algo ahí, se lo piden a A.
2. **No tocar archivos de Empresa ni de Colaborador.** Las piezas compartidas (`IndiceSecciones`, `EncabezadoSeccion`, `FilaAvanzada`) se importan; si siguen dentro de `configuracion/ConfiguracionScreen.tsx`, A las mueve a `portal/components/` sin cambiar su aspecto, en un commit aparte.
3. Reutilizar antes de crear. Si un componente de `viz` casi sirve, se pide el cambio a su dueño.
4. Textos y `aria-label` que usan los tests (`AdminDataTable.test.tsx` y los tests de cada pantalla): se mantienen, o se actualiza el test en el mismo commit.
5. Las ayudas (i) van en un `ayudas-campos.ts` por carpeta.
6. Cada día: `git pull` sobre `main` sin descartar cambios de otros. PRs de máximo 400 líneas. Commits en español (`feat(admin): …`, `fix(admin): …`).

## 10. Criterios de aceptación

- [ ] Revisado con `admin@safe.ec` en claro y oscuro, a 375, 768, 1024 y 1440 px.
- [ ] El script de contraste no reporta fallas en ninguna pantalla de Admin, en ambos temas: texto ≥ 4.5:1, grande ≥ 3:1, bordes de campos e iconos con significado ≥ 3:1.
- [ ] Ningún código interno ni palabra técnica ("backend", "entitlements", "DOA") visible; fechas en un solo formato es-EC.
- [ ] Ninguna grilla de KPIs con huecos.
- [ ] Estados vacíos distintos para "no hay datos" y "no hay resultados".
- [ ] Modo guiado: (i) en métricas y en todos los campos de diálogos.
- [ ] `npx tsc -b`, `npm run lint` y `npx vitest run` pasan.

## 11. A revisar aparte

- **Mis solicitudes de Empresa volvió al diseño de `f27e2a8`** (`ab79a4a`). La pantalla de Solicitudes y citas del Colaborador (`8bb981c`) se hizo "con el patrón de Mis solicitudes" en su versión nueva (píldoras, "Próxima cita", etapas). Hay que decidir si el Colaborador se queda así o se alinea al diseño restaurado de Empresa, para que las dos vistas de una misma solicitud no se vean distintas.
- **Persistencia del tema por navegador:** el tema se guarda en `safe.portal.tema` sin distinguir cuenta. Si dos personas comparten equipo, una hereda el tema de la otra. Hay que decidir si se guarda por usuario.
- **Pendientes de la ronda anterior (fuera de Admin):**
  - Tokens de modo oscuro en `index.css` para Empresa y Colaborador: navy como texto, chips `*-soft`, "Eliminar cuenta" de Empresa y `ink-500` en claro (3,33:1).
  - El PR base de la Persona A de Admin puede resolver lo de `index.css` al mismo tiempo si se coordina.

## 12. Preguntas abiertas

- **Contador de usuarios activos:** ¿el backend puede exponer la serie mensual por tipo de usuario (empresas, colaboradores, suscripciones) para las tendencias de los KPIs fuera del Dashboard?
- **Acciones de soporte:** ¿el admin necesita acciones reales en las incidencias (marcar en revisión o resuelta), o la pantalla seguirá siendo de solo lectura?
- **Configuración global:** ¿se va a habilitar en esta versión? Si no, se retira de la interfaz en lugar de mostrar "no disponible".
