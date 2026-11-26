# Rediseño Perfil Colaborador — Evaluación y plan

> Revisión hecha el 25 nov 2026 sobre `main` actualizado (incluye el rediseño de Empresa integrado en `9c781e6`). Este documento es el plan de trabajo para 3 personas; no cambia código.

## 1. Resumen

El portal del colaborador funciona, pero sigue con el diseño anterior al rediseño de Empresa:

- Usa tarjetas de KPI planas, tablas y gráficos hechos a mano.
- Importa 0 componentes de `@/portal/viz` y no tiene modo guiado.
- La cuenta vacía muestra errores técnicos en lugar de una guía.
- En modo oscuro varios enlaces, chips y botones quedan casi invisibles.

**Desde la revisión anterior se corrigieron:**
- La vista previa ya muestra la calificación real (4,7 con 3 reseñas) y tiene la banda azul y el aviso de "Así ven tu perfil las empresas".
- Video tutoriales ya muestra un estado vacío claro.

**Lo que se amplió es la distancia con Empresa.** Empresa ahora tiene:
- Banda azul de encabezado en el Marketplace.
- Mis solicitudes con filtros en píldora, aviso de "Próxima cita" y etapas de progreso.
- Configuración con índice de secciones, encabezados con icono y filas de ajustes.
- Editar cuenta con vista previa.
- Transiciones de página (`portal-page-enter`).

El colaborador no tiene nada de eso salvo en la Vista previa, que hoy se ve más moderna que la propia página de Perfil.

**Causa raíz del modo oscuro:** sigue sin resolverse. En `index.css` solo invierten los grises ("La marca (navy, emerald, amber) no invierte"). Empresa lo parchea pantalla por pantalla con `dark:text-navy-100`, que ya aparece en 13 archivos. El colaborador no tiene ningún parche, y los parches no cubren a los chips de estado ni al texto secundario. La solución correcta es una sola: tokens en el bloque `.dark`.

## 2. Cómo se evaluó

- **Cuentas:**
  - `colaborador@safe.ec` (con datos) y `colaborador-vacio@safe.ec` (sin perfil).
  - Para comparar: `empresa@safe.ec` y `empresa-vacia@safe.ec`.
  - Contraseñas en el README (seeder demo).
- **Temas y tamaño:** claro y oscuro, a 1440 px.
- **Pantallas del colaborador:** Dashboard, Perfil, Vista previa, Editar perfil, Reseñas, Solicitudes y citas, Configuración y Video tutoriales.
- **Pantallas de Empresa:** Dashboard, Mi Empresa, Financiero, Indicadores, Obligaciones, Simulador, Marketplace, Mis solicitudes, Plan, Historial de pagos y Configuración.
- **Contraste:** un script recorre cada texto visible y calcula su contraste real contra su fondo efectivo (mezclando transparencias y opacidad), con el mínimo de WCAG 2.2: **4.5:1** para texto normal y **3:1** para texto grande.
  - Los resultados de 1:1 en textos sobre degradado (banda azul y tarjeta de pago) son falsos positivos: el script no lee `background-image`.
  - También se descartaron las lecturas tomadas mientras el tema estaba en transición.
  - Todo lo que aparece abajo se confirmó con captura de pantalla.

## 3. Contraste medido (después del pull)

### 3.1 Fallas por token (se repiten en todo el portal)

| Token / uso | Claro | Oscuro | Dónde aparece |
|---|---|---|---|
| `navy-700` como texto (`oklch(0.34 0.085 253.5)`) | ok | **1,36:1 (invisible)** | "Administrar disponibilidad" (dashboard colaborador), "Ver detalle" (simulador empresa) |
| `navy-600` como texto (`oklch(0.42 0.093 250)`) | ok | **1,6–2,13:1** | Duración y precio de servicios (Perfil, Editar perfil), "Ver detalle" (Solicitudes), migas "Mi perfil" (`Migas`, en todas las personas), "Ver todos los indicadores", "Buscar contador", "Mi plan" |
| `navy-500` como texto | ok | 2,9:1 | "Ver todos" / "Ver todas" (dashboard empresa) |
| `destructive` como texto | 4,0–4,4:1 | **2,87–3,36:1** | "Rechazar solicitud", "Vencida", "Ver vencidas", errores de carga |
| `destructive` sobre `destructive-soft` | 4,4:1 | **≈1:1 (invisible)** | Fila "Eliminar cuenta" en Configuración (empresa) |
| `emerald-deep` (`oklch(0.6 0.128 165)`) | 3,2:1 | 3,2:1 | Chips "Disponible", "Finalizada", "Contacto liberado", deltas positivos, franjas de horario |
| `amber-deep` (`oklch(0.6 0.117 79)`) | 3,45–4,0:1 | 3,45–4,0:1 | "Enviada", "Atención", "Próxima", "Destacado", "Sin 2FA" |
| `ink-500`, texto secundario (`oklch(0.62 0.026 250)`) | **3,33–3,62:1** | 4,03–4,4:1 | Etiquetas, fechas y subtítulos: unos 48 textos solo en Perfil, unos 30 en el dashboard de empresa |
| Control segmentado (Finanzas / Diagnóstico / Simulaciones) | ok | **1,42:1** | Configuración (empresa), "Datos de la empresa" |

### 3.2 Por pantalla del colaborador

| Pantalla | Claro | Oscuro |
|---|---|---|
| Dashboard | `ink-500` 3,33:1 (×17), verde 3,21:1 ("-38.5", "Disponible") | **"Administrar disponibilidad" 1,36:1**, verde 3,21:1, `ink-500` 4,03:1 |
| Perfil | `ink-500` 3,33:1 (×48) | **Servicios "1 h · $75" 1,6:1** |
| Vista previa | Franjas verdes 3,25:1 (×10), `ink-500` (×18) | Migas 2,13:1 |
| Editar perfil | `ink-500` (×28) | **"Perfil" (migas) y meta de servicios 1,6:1** |
| Reseñas | `ink-500` (×10) | Migas 2,13:1 |
| Solicitudes y citas | Verde 3,21:1, ámbar 3,45:1, "Rechazar solicitud" 4,36:1 | **"Ver detalle" 1,87:1 (×5)**, "Rechazar solicitud" 2,87:1 |
| Configuración | `ink-500` 3,62:1 | ok |
| Tutoriales | `ink-500` 3,62:1 | ok |
| Cuenta vacía (Dashboard) | Error rojo 4,04:1 | **Error rojo 3,36:1**, "Administrar disponibilidad" 1,36:1 |

### 3.3 Problemas visuales en oscuro (no son de texto)

- Los chips de estado mantienen fondos suaves claros y brillantes sobre la interfaz oscura.
- El aviso del modo Tour (empresa vacía) se queda claro.
- La línea de "Rendimiento del mes" (azul marino) casi desaparece.
- Los botones secundarios ("Vista previa", "Ver detalles") se vuelven negros y no se parecen al resto.

## 4. Diagnóstico — colaborador con datos

| # | Hallazgo | Dónde | Estado |
|---|---|---|---|
| C1 | KPIs planos (icono, número y texto). No muestran variación ni tendencia, y "-38.5%" usa punto decimal | Dashboard, Solicitudes | Abierto |
| C2 | "Rendimiento del mes": línea de 2 puntos sin ejes, valores ni tooltip, hecha a mano con `<polyline>` y oculta a lectores de pantalla. Debajo queda mucho espacio vacío | Dashboard (`RendimientoMensualPanel`) | Abierto |
| C3 | Formato de números inconsistente: "-38.5%", "+100%", "192h" (son 8 días). No se usa `formatValor` | Dashboard | Abierto |
| C4 | Se muestran códigos en crudo: "VIRTUAL", "America/Guayaquil", "Mixta", "10 franjas por semana · Virtual · America/Guayaquil" | Dashboard, Perfil, Vista previa | Abierto (sigue en la vista previa nueva) |
| C5 | "Solicitudes nuevas" muestra una sola tarjeta y deja la columna vacía | Dashboard | Abierto |
| C6 | Tablas propias de Disponibilidad e Historial: no se pueden ordenar, el filtro es un campo de texto y no hay paginación | Dashboard, Solicitudes | Abierto |
| C7 | "Fecha de solicitud" y "Fecha solicitada" están juntas y se confunden | Historial de solicitudes | Abierto |
| C8 | La misma solicitud aparece como "Pendiente" en la tarjeta y como "Enviada" en el detalle y el historial | Solicitudes | Abierto |
| C9 | El detalle de la solicitud es un modal de una sola columna, muy largo | Solicitudes | Abierto |
| C10 | KPIs de Solicitudes en una columna 2×2 con títulos cortados; repiten los del Dashboard | Solicitudes | Abierto |
| C11 | "Horario de atención" ocupa una columna muy alta. "Información profesional" repite la cabecera y tiene etiquetas cortadas | Perfil | Abierto |
| C12 | No hay completitud del perfil (Mi Empresa sí la tiene) | Perfil | Abierto |
| C13 | La vista previa mostraba "0,0 (0 reseñas)" | Vista previa | **Corregido** (`d5b9ed1`) |
| C14 | Editar perfil es una página única muy larga y el editor de disponibilidad ocupa unas 7 pantallas. No hay índice de secciones (Configuración de Empresa ya lo tiene) | Editar perfil | Abierto |
| C15 | Avisos sueltos fuera de las tarjetas ("…se habilitará próximamente") junto a botones deshabilitados ("Subir foto", "Reemplazar") | Editar perfil | Abierto |
| C16 | Botones de acción pequeños ("Editar", "Desactivar", "Quitar") | Editar perfil | Abierto |
| C17 | Configuración mantiene el diseño antiguo: fondo gris, campos sueltos, sin índice ni encabezados con icono. Empresa ya tiene `IndiceSecciones`, `EncabezadoSeccion` y `FilaAvanzada` | Configuración | Abierto (la distancia creció) |
| C18 | El botón deshabilitado "Configurar 2FA" parece activo; la seguridad no tiene estado visible ("Activada" / "Sin 2FA") | Configuración | Abierto |
| C19 | Tutoriales decía "No encontramos tutoriales con esos filtros" sin filtros aplicados | Tutoriales | **Corregido** (`b7d2468`) |
| C20 | No hay ayudas (i) del modo guiado | Todo el colaborador | Abierto |
| C21 | La barra superior muestra el texto fijo "Perfil Colaborador" donde Empresa muestra su identidad (logo, nombre y RUC) | Barra superior | Abierto |
| C22 | **Nuevo:** inconsistencia interna. La Vista previa usa la banda azul del rediseño, pero la página Perfil (que es la principal) sigue con el diseño anterior | Perfil y Vista previa | Abierto |
| C23 | **Nuevo:** la lista de solicitudes del colaborador es el reflejo de "Mis solicitudes" de Empresa, pero no comparte nada: ni las píldoras de estado, ni las etapas, ni el aviso de "Próxima cita" | Solicitudes | Abierto |

## 5. Diagnóstico — colaborador vacío (sin perfil)

| # | Hallazgo | Dónde |
|---|---|---|
| V1 | Muestra el error técnico "El perfil de colaborador no está disponible para esta cuenta" con un botón "Reintentar" que nunca soluciona nada | Perfil, Editar perfil, Solicitudes, Configuración (notificaciones) |
| V2 | La página Perfil pierde su título (no tiene h1): solo hay 2 textos en pantalla | Perfil, Editar perfil |
| V3 | No hay ningún camino para empezar: ni enlace a `/postulacion` ni explicación del estado | Toda la cuenta |
| V4 | El dashboard muestra KPIs con "—", errores rojos repetidos ("No se pudo cargar el resumen: …") y un enlace a "Administrar disponibilidad" que no tiene sentido sin perfil | Dashboard |
| V5 | **Nuevo:** Video tutoriales muestra "No pudimos cargar los tutoriales" con "Reintentar" (con datos sí carga) | Tutoriales |
| V6 | Configuración muestra "Nombres: Colaborador / Apellidos: Sin perfil" | Configuración |
| V7 | Empresa vacía sí tiene guía (modo Tour con datos de muestra y el botón "Registrar empresa"). El colaborador no tiene nada equivalente | Comparación |

## 6. Contraste con Empresa (estado final después del pull)

| Aspecto | Empresa hoy | Colaborador hoy |
|---|---|---|
| Encabezado de sección | Banda azul (antetítulo, título, subtítulo, acción y buscador) en el Marketplace | Solo título y subtítulo. La banda existe solo en la Vista previa |
| KPIs | `KpiTile` con tendencia, variación coloreada según si es buena, estados de carga y (i) | `KpiCard` plano |
| Gráficas | `DesempenoFinanciero`, `TrendChart`, composición del balance: ejes, tooltip, "Ver tabla", lecturas | Polilínea de 2 puntos |
| Listas de solicitudes | Píldoras por estado, aviso "Próxima cita", tarjetas con etapas ("Etapa 2 de 5: Envío") y "Ver seguimiento" | Tarjetas de pendientes, KPIs 2×2 y tabla propia |
| Tablas | `DataTable`: encabezados, orden, paginación | Tablas propias |
| Configuración | Índice de secciones fijo, encabezados con icono, tarjeta de cuenta con avatar, "Preferencias" (tema), "Privacidad y legal", `FilaAvanzada` y zona de peligro | Campos sueltos y diseño antiguo |
| Editar cuenta | Vista previa y validación (`5103589`) | Editar perfil sin vista previa en línea |
| Regreso | `Migas` | `Migas` ✔ |
| Modo guiado | (i) en formularios y métricas | Ninguno |
| Estado vacío | Modo Tour y botón "Registrar empresa" | Error técnico y "Reintentar" |
| Movimiento | `portal-page-enter`, `Reveal`, `stagger-children` | Solo la entrada de página genérica (llega gratis desde `PortalLayout`) |
| Formato | `formatValor` (es-EC), estados en lenguaje natural | Mezcla de formato inglés y códigos en crudo |
| Modo oscuro | Parches `dark:text-navy-100` en 13 archivos. Quedan fallas en chips, texto secundario, "Eliminar cuenta" y algunos enlaces | Sin parches: todo el navy se cae |

## 7. Dirección de diseño

Mismas reglas que se aplicaron a Empresa:

1. **Cada pantalla responde tres preguntas:** ¿cómo estoy? (un número protagonista con su variación), ¿por qué? (la gráfica que lo explica) y ¿qué hago? (una acción).
2. **Reutilizar lo que ya existe:**
   - De `@/portal/viz`: `KpiTile`, `TrendChart`, `DataTable` (`porPagina`), `ProgressRing`, `Sparkline`, `RangeTabs`, `Skeleton`, `Reveal`.
   - Además: `AyudaInfo`, `Migas`, `formatValor`, `stagger-children` y los tokens de movimiento.
   - No crear un componente si ya existe en `viz` o en Empresa.
3. **Copiar los patrones de Empresa en lugar de reinventar:**
   - Banda azul para el encabezado de Perfil.
   - Píldoras, "Próxima cita" y etapas para Solicitudes.
   - `IndiceSecciones`, `EncabezadoSeccion` y `FilaAvanzada` para Configuración y Editar perfil.
4. **Semáforo:** verde, ámbar y rojo solo para estado, siempre con icono y texto.
5. **Lenguaje:** ningún texto visible muestra códigos internos (VIRTUAL, America/Guayaquil, PENDIENTE, "franjas").
6. **Contraste:** mínimo 4.5:1 para texto y 3:1 para elementos visuales, en ambos temas. Resolverlo con tokens y no con `dark:` pantalla por pantalla.

## 8. Plan por pantalla

| Pantalla | Rediseño | Componentes |
|---|---|---|
| Dashboard (`/app/dashboard`) | 4 `KpiTile` con tendencia de 6 meses y variación en formato es-EC. "Esta semana" como franja compacta de 7 días con chips, en lugar de la tabla. "Próximas solicitudes y citas" (hasta 3) para llenar la columna. Rendimiento como `TrendChart` de barras con `RangeTabs` y "Ver tabla" | `KpiTile`, `TrendChart`, `RangeTabs`, `stagger-children` |
| Solicitudes y citas (`/app/solicitudes`) | Mismo esqueleto que "Mis solicitudes" de Empresa: píldoras de estado con conteo, aviso "Próxima cita", tarjetas con etapas y acciones agrupadas (Ver detalle / Aceptar / Rechazar). Historial en `DataTable` ordenable con paginación de 5. Se eliminan los KPIs 2×2 | Patrón de `MisSolicitudesMarketplaceScreen`, `DataTable` |
| Detalle de solicitud (modal) | 2 columnas (empresa y solicitud / servicio y fechas), acciones fijas abajo y un solo estado en lenguaje natural | `Dialog` |
| Perfil (`/app/perfil`) | Banda azul igual a la Vista previa, más `ProgressRing` de completitud con lo que falta y "Editar perfil". Horario como cuadrícula semanal compacta. Se elimina "Información profesional" (duplicada) | Banda de la Vista previa, `ProgressRing`, `AyudaInfo` |
| Vista previa (`/app/perfil/vista-previa`) | Ya está bien. Solo faltan etiquetas legibles: "Virtual y presencial", "Hora de Ecuador (GMT-5)", y quitar "N franjas por semana" | — |
| Editar perfil (`/app/perfil/editar`) | Índice de secciones fijo (mismo patrón que `IndiceSecciones`), encabezados con icono, disponibilidad compacta (editar al tocar), avisos dentro de su tarjeta y acciones de tamaño estándar (mín. 40 px) | Patrón de Configuración de Empresa, `AyudaInfo` |
| Reseñas | Solo píldoras estándar y contraste | — |
| Configuración | Mismo esqueleto que la de Empresa: índice, Cuenta (avatar), Seguridad con estado, Notificaciones, Preferencias (tema), Privacidad y legal, Opciones avanzadas con `FilaAvanzada` | Partes extraídas de `ConfiguracionScreen` |
| Video tutoriales | Ya está bien con datos. Sin perfil, no debe mostrar el error (V5) | — |
| Cuenta vacía (todas) | Pantalla de bienvenida con pasos (postulación → revisión → perfil activo), estado de la postulación si existe y botón a `/postulacion`. Cada pantalla mantiene su h1. Nunca "Reintentar" cuando el perfil no existe | Nuevo `EstadoInicialColaborador` |

## 9. Reparto en 3 personas

Cada archivo tiene un solo dueño. **Primero entra un PR corto de la Persona A** con los tokens del modo oscuro, `EstadoInicialColaborador` y la extracción de las piezas de Configuración. Después las tres pistas avanzan en paralelo.

| | Persona A — Base, modo oscuro y Dashboard | Persona B — Solicitudes y citas | Persona C — Perfil, Configuración y Tutoriales |
|---|---|---|---|
| Ramas | `feat/colaborador-base` y luego `feat/colaborador-dashboard` | `feat/colaborador-solicitudes` | `feat/colaborador-perfil` |
| Archivos exclusivos | `frontend/src/index.css`, `components/ui/switch.tsx`, `portal/components/**` (incluye el nuevo `EstadoInicialColaborador.tsx` y las piezas de configuración extraídas), `portal/colaborador/dashboard/**`, `PortalLayout.tsx` (barra superior) | `portal/colaborador/solicitudes/**` | `portal/colaborador/perfil/**`, `portal/colaborador/configuracion/**`, `portal/colaborador/tutoriales/**` |
| Hallazgos que cierra | Todo el §3, C1–C3 y C5 (dashboard), C21, V1/V4/V7 (componente y dashboard) | C3 (solicitudes), C6–C10, C23 | C4, C11, C12, C14–C18, C20, C22, V1/V2/V5/V6 en sus pantallas |

### Persona A — Base, modo oscuro y Dashboard

**PR base (primero, pequeño):**
- [ ] Tokens en `.dark` de `index.css`:
  - `navy-500/600/700` usados como texto pasan a una versión clara (≥ 4.5:1 sobre `card` y `surface`).
  - Los fondos `*-soft` (emerald, amber, destructive, navy) pasan a versiones oscuras con texto claro.
  - `destructive` como texto pasa a ≥ 4.5:1.
  - El aviso del modo Tour usa fondo oscuro.
- [ ] `ink-500` ≥ 4.5:1 en **ambos** temas: en claro hoy es 3,33:1 y en oscuro 4,03:1.
- [ ] Chips de estado: texto `*-deep` ≥ 4.5:1 sobre su fondo suave en ambos temas (hoy 3,2–3,5:1).
- [ ] Cuando los tokens estén listos, quitar los `dark:text-navy-100` sueltos (13 archivos de Empresa). Coordinar con quien sea dueño de esos archivos o hacerlo en un PR aparte.
- [ ] Mover `IndiceSecciones`, `EncabezadoSeccion` y `FilaAvanzada` de `configuracion/ConfiguracionScreen.tsx` a `portal/components/` sin cambiar cómo se ven, para que C los use.
- [ ] Crear `EstadoInicialColaborador` (pasos de postulación, estado y botón a `/postulacion`).
- [ ] `Switch`: color de marca en lugar de verde (el verde es del semáforo).
- [ ] Barra superior del colaborador: avatar, nombre y profesión en lugar de "Perfil Colaborador" (C21).
- [ ] Repetir el script de contraste (§2) en las pantallas de Empresa, Colaborador y Admin, en ambos temas.

**Dashboard:**
- [ ] 4 `KpiTile` con tendencia y variación. Si el backend no tiene la serie mensual, pedirla como tarea de backend (ver §12).
- [ ] Franja semanal de disponibilidad sin códigos en crudo. "Administrar disponibilidad" solo si existe perfil.
- [ ] Rendimiento con `TrendChart`, `RangeTabs` y "Ver tabla"; valores con `formatValor` ("8 días", "38,5 %").
- [ ] Próximas solicitudes y citas en la columna derecha.
- [ ] Estado vacío con `EstadoInicialColaborador`, sin errores rojos.
- [ ] (i) en KPIs y gráfica (`dashboard/ayudas-campos.ts`).

### Persona B — Solicitudes y citas

- [ ] Esqueleto de "Mis solicitudes" de Empresa:
  - Píldoras de estado con conteo.
  - Aviso "Próxima cita".
  - Tarjetas con etapas y acciones agrupadas.
- [ ] Eliminar los KPIs 2×2 duplicados.
- [ ] Historial en `DataTable`:
  - Orden y paginación de 5.
  - Columnas "Enviada" y "Fecha de la cita".
  - Filtros en píldoras.
- [ ] Un solo mapa de estados en lenguaje natural para tarjeta, detalle e historial (corrige "Pendiente" vs. "Enviada").
- [ ] Modal de detalle en 2 columnas con acciones fijas. "Rechazar" con contraste ≥ 4.5:1 en ambos temas.
- [ ] Estado vacío: con perfil, "Aún no tienes solicitudes"; sin perfil, `EstadoInicialColaborador`.
- [ ] (i) en filtros, estados y diálogos de aceptar y rechazar (`solicitudes/ayudas-campos.ts`).

### Persona C — Perfil, Configuración y Tutoriales

- [ ] Perfil:
  - Banda azul igual a la Vista previa (reutilizar el bloque de `PerfilProfesionalContenido` o extraerlo dentro de `perfil/`).
  - `ProgressRing` de completitud.
  - Horario como cuadrícula semanal.
  - Eliminar "Información profesional".
- [ ] Vista previa: etiquetas legibles (modalidad, zona horaria, sin "franjas").
- [ ] Editar perfil:
  - Índice de secciones y encabezados con icono.
  - Disponibilidad compacta.
  - Avisos dentro de sus tarjetas.
  - Botones ≥ 40 px.
  - (i) en cada campo.
- [ ] Configuración: el mismo esqueleto que la de Empresa usando las piezas que extrae A. Seguridad con estado ("Activada" / "Sin 2FA"); "Configurar 2FA" deshabilitado se ve deshabilitado.
- [ ] Sin perfil:
  - Perfil y Editar mantienen su h1 y muestran `EstadoInicialColaborador`.
  - Notificaciones muestra una nota informativa en lugar de un error.
  - Configuración no muestra "Sin perfil" como apellido.
  - Tutoriales no muestra el error (V5).

## 10. Reglas para no chocar entre ramas

1. Solo la Persona A toca `index.css`, `components/ui/switch.tsx`, `portal/viz/**`, `portal/components/**` y `PortalLayout.tsx`. Si B o C necesitan algo ahí, se lo piden a A.
2. **No tocar archivos de Empresa** (`portal/marketplace/**`, `portal/configuracion/**`, etc.). La única excepción es la extracción de piezas de Configuración, que hace A sin cambiar cómo se ven.
3. Reutilizar antes de crear. Si un componente de `viz` casi sirve, se pide el cambio a su dueño en lugar de copiarlo.
4. Textos y `aria-label` que usan los tests: se mantienen, o se actualiza el test en el mismo commit.
5. Las ayudas (i) van en un archivo `ayudas-campos.ts` por carpeta, como en Empresa.
6. Cada día: `git pull` sobre `main` sin descartar cambios de otros. PRs de máximo 400 líneas. Commits en español con el formato del repo (`feat(colaborador): …`, `fix(…): …`).

## 11. Criterios de aceptación

- [ ] Revisado con `colaborador@safe.ec` y `colaborador-vacio@safe.ec`, en claro y oscuro, a 375, 768, 1024 y 1440 px.
- [ ] El script de contraste (§2) no reporta fallas en ninguna pantalla del colaborador, en ambos temas: texto ≥ 4.5:1, grande ≥ 3:1, y bordes e iconos con significado ≥ 3:1.
- [ ] Ningún código interno visible; números y fechas con `formatValor` (es-EC).
- [ ] Toda gráfica tiene tooltip, "Ver tabla" y leyenda si muestra 2 series o más.
- [ ] Carga con `Skeleton` de la forma final; vacío con acción; "Reintentar" solo cuando reintentar puede funcionar.
- [ ] Modo guiado: (i) en todos los campos y métricas difíciles; ninguna visible con el modo apagado.
- [ ] `npx tsc -b`, `npm run lint` y `npx vitest run` pasan.

## 12. A revisar aparte (fuera del colaborador)

Lo arregla el PR base de A o se crea un ticket:

- **Empresa, Configuración (oscuro):** la fila "Eliminar cuenta" queda roja sobre rosa, prácticamente invisible. El control segmentado "Finanzas / Diagnóstico / Simulaciones" queda en 1,42:1.
- **Empresa, Simulador (oscuro):** "Ver detalle" queda en 1,36:1.
- **Empresa, Indicadores (oscuro):** "Ver todos los indicadores", "Buscar contador" y "Buscar profesional" quedan en 1,71:1.
- **Empresa, Dashboard (oscuro):** "Ver todos" / "Ver todas" quedan en 2,9:1.
- **Empresa (claro):** el texto secundario queda en 3,33:1 en todas las pantallas.
- **Pendiente de confirmar a mano:** en el dashboard de empresa, el ítem "Plan" del menú lateral parecía resaltado junto con "Dashboard".

## 13. Preguntas abiertas

- **Serie mensual:** ¿el backend puede exponer la serie mensual de servicios, horas y tasa de aceptación del colaborador para la tendencia de los KPIs? Si no existe, es una tarea previa al Dashboard.
- **Cuenta vacía:** ¿el colaborador vacío debe ver solo la guía de postulación, o también un modo Tour con datos de muestra como Empresa vacía?
- **Error de tutoriales:** ¿por qué falla la carga de tutoriales en la cuenta sin perfil? ¿Es un 403 del backend? Hay que revisarlo antes de C.
