# Arquitectura prevista del backend de SAFE

## Estado y alcance

Este documento describe un backend futuro. Hoy no existe código de servidor, API, base de datos, worker, scheduler ni integración externa en <code>backend/</code>; este directorio contiene solamente documentación. El comportamiento observable se encuentra en <code>frontend/src</code> y funciona con estado y datos mock.

Las pantallas actuales son la referencia para preservar la experiencia de usuario. Cuando se implemente, el backend será la fuente autoritativa de persistencia, reglas financieras y tributarias, seguridad, autorización, transiciones de estado y efectos externos. Una regla presente en React no se considera segura ni definitiva por estar implementada en el prototipo.

El stack previsto es Python, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic y PostgreSQL. La forma de despliegue inicial será un monolito modular: una unidad de código y despliegue, con fronteras de módulo explícitas y sin convertir esas fronteras en microservicios prematuramente.

## Fuentes de evidencia

Esta arquitectura parte del código vigente, en particular:

- <code>frontend/src/App.tsx</code>, <code>frontend/src/auth/AuthContext.tsx</code> y <code>frontend/src/auth/RequireAuth.tsx</code> para sesión, roles y guards;
- <code>frontend/src/portal/PortalDataContext.tsx</code> y <code>frontend/src/portal/types.ts</code> para estado, mutaciones y contratos del portal;
- <code>frontend/src/portal/admin/data/AdminDataContext.tsx</code>, <code>frontend/src/portal/admin/data/semilla.json</code> y <code>frontend/src/portal/admin/types.ts</code> para flujos administrativos;
- los archivos <code>calculo.ts</code>, catálogos, semillas, formularios y pantallas bajo <code>frontend/src/portal/</code>.

Las contradicciones observadas se registran al final. Este documento no las resuelve por inferencia.

## Forma arquitectónica

La convención de capas es <code>Presentation/API → Application → Domain → Infrastructure</code>. El flujo de una petición sigue:

    Presentation/API → Application → Domain
                                  ↘ ports
                       Infrastructure → external systems

La infraestructura implementa puertos definidos hacia dentro; el dominio no importa FastAPI, SQLAlchemy, proveedores ni detalles HTTP.

### Árbol conceptual de <code>app/</code>

Este árbol es una guía para la implementación futura, no una estructura creada en esta fase:

    app/
    ├── bootstrap/
    │   ├── api.py
    │   ├── worker.py
    │   ├── scheduler.py
    │   └── dependencies.py
    ├── shared/
    │   ├── domain/
    │   ├── application/
    │   └── infrastructure/
    ├── modules/
    │   ├── identity/
    │   │   ├── api/
    │   │   ├── application/
    │   │   ├── domain/
    │   │   └── infrastructure/
    │   ├── company/
    │   ├── billing/
    │   ├── finance/
    │   ├── tax/
    │   ├── diagnostics/
    │   ├── marketplace/
    │   └── notifications/
    └── admin/
        ├── api/
        └── application/

Cada uno de los ocho módulos de dominio repite las cuatro capas. <code>admin/</code> no es un noveno dominio: es una superficie de aplicación con endpoints, consultas y orquestadores que invocan casos de uso de los módulos propietarios.

### Responsabilidad de las capas

| Capa | Responsabilidad | Dependencias permitidas | Prohibiciones |
|---|---|---|---|
| Presentation/API | Rutas FastAPI, autenticación de transporte, DTOs Pydantic, serialización, códigos HTTP y validación estructural. | Application y contratos de entrada/salida. | No contiene reglas financieras, autorización de recurso, SQL ni llamadas directas a proveedores. |
| Application | Casos de uso, permisos, límites transaccionales, idempotencia, coordinación entre agregados, puertos y publicación de eventos. | Domain y puertos propios; interfaces públicas de aplicación de otros módulos. | No consulta tablas ajenas ni acopla el dominio a HTTP. |
| Domain | Entidades, value objects, invariantes, políticas, cálculos y eventos de dominio. | Biblioteca estándar y primitivas compartidas estables. | No importa FastAPI, Pydantic de transporte, SQLAlchemy, reloj del sistema ni SDKs. |
| Infrastructure | Repositorios SQLAlchemy, PostgreSQL, Outbox, adapters de pago/correo/archivo/reloj y observabilidad técnica. | Implementa puertos de Application/Domain. | No redefine reglas ni expone modelos ORM como contrato público. |

Reglas de dependencia:

1. Un módulo solo accede a sus tablas mediante sus repositorios.
2. Una escritura entre módulos usa una interfaz pública de Application; nunca importa un repositorio ajeno.
3. Las reacciones que no necesitan respuesta síncrona usan eventos de dominio y Outbox.
4. Las lecturas agregadas de dashboards usan projections explícitas; no convierten a admin en dueño de las entidades.
5. <code>shared/</code> contiene primitivas realmente transversales —identificadores, Decimal, reloj, transacciones, errores, Outbox— y no un dominio residual.
6. Los DTOs HTTP y los modelos ORM se traducen a tipos de dominio en el borde correspondiente.

## Módulos y propiedad

| Módulo | Propiedad futura | Evidencia actual principal |
|---|---|---|
| <code>identity</code> | Usuarios, credenciales, sesiones opacas, recuperación, MFA, roles, permisos, perfil de cuenta y ciclo de acceso. | <code>frontend/src/auth/AuthContext.tsx</code>, <code>frontend/src/auth/RequireAuth.tsx</code>, resolutores y guards en <code>frontend/src/App.tsx</code>, administración de usuarios en <code>frontend/src/portal/admin/usuarios/</code>. |
| <code>company</code> | Empresa, membresía/acceso, empresa activa, perfil societario/fiscal/de contacto y catálogos corporativos básicos. | <code>frontend/src/portal/empresa/</code>, selector y estado en <code>frontend/src/portal/PortalDataContext.tsx</code>. |
| <code>billing</code> | Catálogo de planes, entitlement y límites, suscripción, renovación/cancelación, métodos de pago, cobros, facturas y webhooks. | <code>frontend/src/lib/plans-data.ts</code>, <code>frontend/src/portal/plan/</code> y administración en <code>frontend/src/portal/admin/planes/</code>. |
| <code>finance</code> | Registros por empresa/período/versión, conceptos y valores, magnitudes derivadas, indicadores, fórmulas financieras, asociaciones por cluster, benchmarks, cálculos financieros, balance, publicación y reemplazo. | <code>frontend/src/portal/financiero/</code>, <code>frontend/src/portal/indicadores/</code>, tipos/semillas financieros y parámetros administrativos de motor financiero. |
| <code>tax</code> | Catálogo, reglas de aplicabilidad, vencimientos, estado, cumplimiento, recordatorios, normas y parámetros tributarios/laborales/societarios. | <code>frontend/src/portal/obligaciones/</code> y grupos normativos de <code>frontend/src/portal/admin/parametros/schemas.ts</code>. |
| <code>diagnostics</code> | Diagnóstico/salud, configuración versionada de pesos/umbrales de salud, riesgos, fortalezas, recomendaciones y simulaciones/escenarios/resultados; consume resultados financieros versionados sin poseerlos. | La parte de diagnóstico/salud ponderada de <code>frontend/src/portal/financiero/calculo.ts</code>, <code>frontend/src/portal/simulador/</code> y configuración/escenarios administrativos. |
| <code>marketplace</code> | Perfil profesional, especialidades, servicios, disponibilidad, búsqueda/ranking, solicitudes, pago asociado si se confirma, citas, bloqueo de agenda y reseñas. | <code>frontend/src/portal/marketplace/</code>, <code>frontend/src/portal/colaborador/</code> y mutaciones relacionadas en <code>frontend/src/portal/PortalDataContext.tsx</code>. |
| <code>notifications</code> | Notificaciones internas, preferencias, plantillas, comunicaciones, recordatorios y entrega por canales. | <code>frontend/src/portal/components/*otificaciones*</code>, preferencias en <code>PortalDataContext.tsx</code>, <code>frontend/src/portal/admin/contenido/</code> y catálogos de tutoriales. |

### La superficie administrativa

Admin es una aplicación autorizada sobre los módulos propietarios, no un CRUD genérico de tablas:

- aprobar una postulación delega en <code>marketplace</code> y <code>identity</code>;
- suspender acceso delega en <code>identity</code>;
- eliminar o registrar una empresa delega en <code>company</code>;
- editar planes y permisos delega en <code>billing</code> e <code>identity</code>;
- mantener obligaciones/normas delega en <code>tax</code>;
- mantener conceptos, magnitudes, fórmulas financieras, indicadores, asociaciones y benchmarks delega en <code>finance</code>; mantener configuración de pesos/umbrales de salud, salud/diagnóstico, escenarios, variables y resultados de simulación delega en <code>diagnostics</code>;
- publicar comunicaciones o tutoriales y administrar plantillas delega en <code>notifications</code>;
- incidencias, logs y auditoría son vistas de operación y cumplimiento; no habilitan mutación arbitraria de registros.

Cada endpoint administrativo exige un permiso granular además del rol, llama al caso de uso propietario, genera auditoría y respeta las mismas invariantes que un flujo no administrativo. No se ofrecerá un endpoint del tipo “editar cualquier colección” equivalente a <code>replaceCollection</code>, <code>patchEntity</code> o <code>removeEntity</code> de <code>AdminDataContext</code>.

### Propiedad de datos y dependencia finance → diagnostics

Los nombres de tabla son conceptuales y podrán ajustarse en el diseño físico, pero su propietario no es ambiguo:

| Propietario | Tablas/agregados conceptuales | Reglas de acceso |
|---|---|---|
| <code>finance</code> | <code>financial_records</code>, <code>financial_period_versions</code>, <code>financial_concepts</code>, <code>financial_values</code>, <code>derived_magnitudes</code>, <code>indicator_definitions</code>, <code>indicator_results</code>, <code>cluster_concepts</code>, <code>cluster_indicators</code>, <code>financial_benchmarks</code>. | Solo repositorios finance escriben. Las rutas screen-driven <code>/companies/{company_id}/indicators...</code> y las rutas administrativas de magnitudes/indicadores/benchmarks usan permisos <code>finance.*</code>. |
| <code>diagnostics</code> | <code>financial_health_configs</code>, <code>diagnoses</code>, <code>health_assessments</code>, <code>risks</code>, <code>strengths</code>, <code>recommendations</code>, <code>scenario_definitions</code>, <code>scenario_variables</code>, <code>scenario_results</code>, <code>simulation_runs</code>. | Posee revisiones de pesos/umbrales de salud. Consume por interfaz de Application outputs/códigos finance inmutables/versionados y persiste sus referencias o snapshots; no consulta ni escribe tablas finance directamente. |

La dirección permitida es <code>diagnostics → interfaz pública de finance</code>. Finance no depende de diagnostics para calcular un indicador o benchmark. La salud y el diagnóstico dependen de una versión de indicadores finance y de una revisión de configuración diagnostics; una simulación puede depender de inputs/resultados finance y de reglas propias de diagnostics. Los pesos/umbrales de salud no se almacenan en <code>indicator_definitions</code> ni se escriben mediante finance. Los thresholds de salud son cutoffs lower-bound: lista descendente, límites no-null estrictamente decrecientes en 0..100 y exactamente un null final como fallback; la evaluación toma el primer cutoff satisfecho por <code>score &gt;= min_inclusive</code>. Un parser/puerto de expresiones y el AST seguro pueden compartirse como infraestructura técnica, pero finance conserva sus fórmulas financieras, diagnostics sus expresiones de escenarios/resultados y tax sus fórmulas tributarias: compartir el evaluador no transfiere ownership de reglas. La configuración de salud no usa parser mientras solo contenga pesos y cutoffs declarativos.

## Políticas transversales

### Identidad, sesión y seguridad

- La sesión será opaca. El navegador recibe solo un identificador aleatorio en cookie <code>HttpOnly</code>, <code>Secure</code> y con <code>SameSite</code> seleccionado según el despliegue; no se persiste el usuario ni un bearer token legible en <code>localStorage</code>. El servidor conserva y revoca la sesión, rota su identificador tras autenticación/cambio de privilegios y fija expiración absoluta e inactiva.
- Toda operación no segura protegida por cookie tendrá defensa CSRF coherente con el <code>SameSite</code> elegido y validación de origen. CORS no sustituye CSRF.
- Las contraseñas se almacenan con Argon2id y parámetros versionados. Nunca se registran contraseñas, hashes ni respuestas de recuperación.
- Recuperación de contraseña: respuesta anti-enumeración, token aleatorio de un solo uso almacenado como digest, TTL corto, invalidación al consumir/cambiar contraseña y revocación de sesiones aplicable.
- MFA se valida y aplica en servidor. Los secretos MFA se cifran con gestión de claves, los códigos de recuperación se almacenan como digest y las acciones de alto riesgo pueden exigir autenticación reciente. El estado visual <code>mfaHabilitado</code> no concede seguridad.
- Rate limiting por operación y riesgo cubre login, recuperación, verificación MFA, creación de cuenta, contacto/postulación, reservas, pagos y endpoints administrativos. Las claves combinan actor/sesión e IP con cuidado de proxies; la respuesta es <code>429</code> sin filtrar existencia de cuentas.
- Autenticación, rol y permiso se reevalúan en el servidor en cada request. <code>RequireAuth</code> y <code>RoleRoute</code> mejoran UX, pero no son controles de seguridad.

### Empresa activa, alcance e IDOR

El <code>company_id</code> de ruta, body, query, header o estado del cliente es una solicitud de alcance, no una autorización. Antes de leer o mutar:

1. resolver la sesión y el actor;
2. comprobar rol/permiso;
3. comprobar relación vigente entre actor y empresa;
4. comprobar estado de la empresa y entitlement del plan;
5. comprobar que cada recurso hijo pertenece a esa empresa;
6. filtrar la consulta por ambos identificadores, no consultar por ID global y validar después.

Esto aplica a registros financieros, obligaciones, simulaciones, solicitudes, métodos de pago, facturas y dashboards. Las respuestas de recurso fuera de alcance no revelarán su existencia. Las pruebas de IDOR intercambiarán IDs entre dos empresas y entre actores con distintos permisos.

Los catálogos activos de actividad económica, cluster industrial, estructura societaria, tipo de contribuyente y régimen tributario se sirven mediante una lectura agregada autenticada/versionada sin <code>company_id</code>: el onboarding debe obtenerlos antes de que exista la primera empresa. El snapshot declara la relación régimen↔tipo de contribuyente. En el alta, company exige actividad/tipo/régimen compatibles, deriva el cluster desde la actividad y no exige estructura societaria porque la UI vigente no la captura; solo la deriva si hay un default único y, si no, conserva onboarding incompleto para edición posterior. Provincia y opciones Sí/No permanecen presentación local. Esa excepción de alcance no concede permisos administrativos ni escrituras; las mutaciones de catálogo continúan bajo la superficie admin, con permisos company granulares y auditoría.

### Proyecciones y privacidad de marketplace

Un modelo privado no se reutiliza como respuesta pública anulando campos. Marketplace mantiene contratos separados para:

- perfil propio o detalle administrativo autorizado, que puede incluir correo, teléfono y referencias privadas de CV/credencial;
- perfil/listado público empresarial, sin esos datos personales ni metadata de archivos privados;
- solicitud vista por Empresa y solicitud vista por Colaborador, cada una con summaries de contraparte y servicio;
- cita del Colaborador, con summaries de empresa/servicio suficientes para renderizar sin consultar semillas.

El contacto liberado es nullable y lo proyecta el servidor únicamente después de validar actor, alcance y transición de estado aprobada. No se toma de un DTO privado para luego ocultarlo en el controlador. Las listas admin company/marketplace son actor-specific y PII-free: el responsable empresarial aporta solo display name y el colaborador aporta display name/campos profesionales; ninguna reutiliza un summary identity con correo, teléfono, ubicación, último acceso, cédula o documentos. El correo empresarial solo aparece cuando es un canal corporativo declarado por company, nunca como fallback del correo personal. Los detalles exigen permisos compuestos <code>company.companies.private.read + identity.users.private.read</code> o <code>marketplace.collaborators.private.read + identity.users.private.read</code>, según actor, y auditan cada lectura; <code>/admin/users</code> usa <code>identity.users.private.read</code> y también se audita. Los comandos de suspensión/reactivación y aprobación que no poseen permiso privado devuelven únicamente IDs, estados y versiones, nunca la proyección identity completa. Los detalles limitan reseñas, actividad, horarios y servicios a colecciones acotadas.

### Dinero, porcentajes y redondeo

- Dominio y Application usan <code>Decimal</code>; quedan prohibidos <code>float</code> y los cálculos binarios para dinero, tasas, indicadores y simulaciones.
- PostgreSQL usa <code>NUMERIC</code> con precisión/escala explícitas por concepto. Pydantic recibe y serializa importes/ratios como cadenas decimales para evitar pérdida en JavaScript.
- La moneda acompaña al importe cuando el concepto no sea inequívocamente USD. No se mezclan monedas sin un tipo de cambio versionado.
- Las tasas se almacenan como proporción decimal o porcentaje según un contrato único por campo; el nombre y DTO deben dejarlo explícito.
- El redondeo se centraliza: precisión alta durante cálculos; cuantización únicamente en el límite normativo o monetario definido; modo de redondeo documentado por fórmula. Totales se calculan desde valores no mostrados, no sumando strings ya formateadas.
- Formatear USD, porcentaje, fecha o periodo sigue siendo presentación en el frontend.

### Versiones financieras

Un registro se identifica por empresa, periodo y versión. Como línea base propuesta —pendiente de la decisión contractual registrada en “Decisiones pendientes y contradicciones observadas”— se evaluará la siguiente política:

- <code>BORRADOR</code>: mutable por casos de uso autorizados y sujeto a control de concurrencia;
- <code>VIGENTE</code>: inmutable como hecho financiero publicado;
- <code>REEMPLAZADO</code>: versión publicada anterior, conservada para trazabilidad.

Bajo esta propuesta, publicar se ejecutaría en una transacción: bloquearía las versiones del periodo, validaría balance y conceptos, asignaría la siguiente versión, cambiaría el <code>VIGENTE</code> anterior a <code>REEMPLAZADO</code>, publicaría el nuevo <code>VIGENTE</code>, generaría auditoría y registraría eventos Outbox. Una corrección no mutaría en sitio una versión publicada y un campo de versión técnica permitiría optimistic concurrency en borradores. Estas reglas no son definitivas hasta cerrar la semántica de corrección/publicación.

La tolerancia de descuadre, hoy <code>0.01</code> en <code>frontend/src/portal/financiero/calculo.ts</code>, debe convertirse en parámetro versionado antes de ser autoritativa.

### Fórmulas y evaluación controlada

Las expresiones de reglas, magnitudes, indicadores y resultados aparecen como texto editable en <code>frontend/src/portal/admin/parametros/schemas.ts</code>. Se procesarán con un parser propio o librería confinada que produzca un AST controlado:

- tokens, operadores, funciones e identificadores en allowlist;
- identificadores resueltos contra un catálogo tipado y versionado;
- sin acceso a atributos, imports, archivos, red, reloj ni proceso;
- prohibición absoluta de <code>eval</code>, <code>exec</code> y ejecución dinámica de Python/SQL;
- límites de longitud, profundidad, nodos y costo;
- comprobación de tipos/unidades, división por cero, nulos y rangos;
- evaluación con <code>Decimal</code> y política de redondeo explícita;
- versión de fórmula, vigencia, autor, fuente, AST normalizado y conjunto de dependencias persistidos;
- suite de ejemplos de aprobación antes de activar una fórmula;
- resultado reproducible con snapshot de entradas y versiones utilizadas.

La edición administrativa crea una revisión; “fórmula validada” no será un booleano que el cliente pueda activar sin el flujo de revisión.

El parser, AST, validador y puerto de evaluación pueden ser primitivas compartidas. Sus catálogos y políticas no lo son: finance activa fórmulas de magnitudes/indicadores financieros, tax activa fórmulas de reglas tributarias y diagnostics activa expresiones de escenarios/resultados. Cada módulo valida identificadores, unidades, vigencia y permisos contra su propio dominio.

### Transacciones, concurrencia e idempotencia

Un caso de uso controla una única transacción de base de datos. Como mínimo son atómicos:

- aprobación de postulación + creación de usuario/perfil + auditoría + Outbox;
- publicación/reemplazo financiero + cálculos derivados + auditoría + Outbox;
- aceptar solicitud + validar disponibilidad + reservar slot + crear cita + transición de solicitud + Outbox;
- cambiar/cancelar suscripción, registrar pago, elegir método predeterminado y aplicar entitlement;
- marcar cumplimiento y programar/desactivar recordatorio;
- cualquier comando administrativo y su auditoría.

Se usan constraints, bloqueos o optimistic concurrency según el agregado. Dos aceptaciones del mismo slot, dos publicaciones del mismo periodo o dos métodos predeterminados no pueden confirmarse simultáneamente.

Pagos, webhooks y comandos reintentables aceptan clave de idempotencia. Se conserva actor, alcance, operación, clave, hash del request y resultado; reutilizar la clave con otro payload produce conflicto. Los webhooks verifican firma, tolerancia temporal y el ID único del proveedor. El Outbox se escribe en la misma transacción que el cambio de dominio.

### Puertos y adapters

Application depende de puertos; Infrastructure aporta adapters reemplazables para:

- pasarela de pagos y verificación de webhooks;
- correo y otros canales de notificación;
- almacenamiento de archivos, URLs firmadas y eliminación/retención;
- análisis antimalware y validación real de tipo de archivo;
- reloj/zona horaria;
- generador de identificadores;
- evaluador/parser de expresiones controladas;
- publicación de Outbox y cola de trabajos.

Los tests usan adapters deterministas. Los adapters reales traducen errores del proveedor a errores estables y no filtran payloads sensibles.

### API, worker, scheduler, eventos y Outbox

El código de módulos es compartido por tres entrypoints conceptuales:

- API: atiende comandos y consultas síncronas;
- worker: procesa entrega de correo, comunicaciones programadas, recordatorios, webhooks diferidos, archivos y projections;
- scheduler: detecta trabajo vencido y encola comandos; no ejecuta reglas de dominio duplicadas.

Se puede desplegar inicialmente solo la API y ejecutar tareas pequeñas de forma síncrona. Al introducir worker/scheduler, los casos de uso no cambian: los productores guardan eventos en Outbox dentro de su transacción y un publicador con reintentos los entrega. Cada consumidor es idempotente, registra intentos y mueve fallos persistentes a una cola de revisión.

Eventos candidatos, no contratos cerrados: usuario registrado, registro financiero publicado, obligación próxima/vencida/cumplida, solicitud enviada/aceptada/rechazada, cita confirmada, suscripción cambiada y pago registrado. Sus nombres y payloads se versionarán antes de implementarlos.

### Auditoría, logs y redacción

Toda entidad persistente incorpora cuando corresponda <code>created_at</code>, <code>updated_at</code>, actor de creación/actualización y versión de concurrencia. La auditoría de comandos sensibles es append-only e incluye:

- actor y rol/permiso efectivo;
- empresa/alcance;
- acción, tipo e ID de recurso;
- timestamp del reloj del servidor;
- request/correlation ID;
- resultado y motivo/código estable;
- diff permitido o referencias a versiones anterior/nueva.

La política es allowlist, no serialización indiscriminada de objetos. Se excluyen contraseñas, hashes, tokens, cookies, secretos MFA, códigos de recuperación, CVC, PAN completo, credenciales de proveedores, contenido de archivos y datos personales que no sean necesarios. Correo, teléfono, IP, URLs de documentos y motivos libres se enmascaran o redactan según el propósito y retención. Los logs operativos no sustituyen auditoría y tampoco almacenan secretos.

### Pruebas

| Nivel | Cobertura mínima futura |
|---|---|
| Unitarias | Invariantes de cada agregado; cálculos financieros/indicadores/simulaciones con <code>Decimal</code>; aplicabilidad tributaria; estados de marketplace/billing; autorización; parser y AST; redacción e idempotencia. Reloj y UUID se inyectan. |
| Integración | Repositorios y migraciones contra PostgreSQL real; constraints, transacciones, locks, concurrencia, Outbox y adapters de prueba; Argon2id, sesión y recuperación. |
| Contrato | OpenAPI, validación Pydantic, sobres de error, serialización decimal/fecha, paginación y cliente TypeScript generado; fixtures de paridad con los tipos y pantallas actuales. |
| E2E | Login/recuperación/MFA; selección aislada de empresa; carga-publicación-corrección financiera; obligaciones; simulación; reserva/aceptación; suscripción/pago; administración con permiso y auditoría. Incluye intentos IDOR y reintentos. |

Los valores actuales de semillas sirven como golden fixtures durante la migración, no como verdad normativa. No se elimina un mock hasta que el flujo vertical tenga paridad de API y pruebas.

## Frontend logic migration inventory

La columna “Parte que permanece en frontend” distingue coordinación/presentación de las reglas que el servidor debe volver autoritativas.

| Archivo actual | Responsabilidad actual | Módulo futuro | Parte que permanece en frontend | Notas de migración |
|---|---|---|---|---|
| <code>frontend/src/App.tsx</code> | Selecciona identidades demo por correo; resuelve dashboard/tutoriales/configuración por rol; protege rutas con <code>RoleRoute</code>; elige Context por rol. | <code>identity</code> y superficies consumidoras | Router, lazy/loading, redirects de UX y composición de providers. | Servidor autoritativo: login, sesión, roles/permisos y acceso a cada recurso. Los guards React quedan como UX, nunca como autorización. |
| <code>frontend/src/auth/AuthContext.tsx</code> | Persiste <code>AuthUser</code> en <code>localStorage</code>, valida su forma, hace login/logout, edita perfil y alterna MFA. | <code>identity</code> | Cache de la consulta <code>me</code>, estado de carga y acciones UI. | Sustituir por sesión opaca HttpOnly, endpoints de cuenta y MFA. No hidratar privilegios desde almacenamiento manipulable. |
| <code>frontend/src/auth/RequireAuth.tsx</code> | Redirige al login si el Context no contiene usuario. | <code>identity</code> | Redirect y conservación de ruta solicitada. | La API devuelve 401/403 y verifica permisos; el componente no prueba autenticación del servidor. |
| <code>frontend/src/components/LoginPage.tsx</code>, <code>SignupPage.tsx</code>, <code>ForgotPasswordPage.tsx</code> | Formularios que hoy disparan callbacks o cambian a estado “enviado” sin identidad real. | <code>identity</code> | Campos, validación inmediata no sensible, mensajes y accesibilidad. | Login, alta, anti-enumeración, recuperación, rate limit y errores estables migran al servidor. |
| <code>frontend/src/components/ContactoPage.tsx</code>, <code>PostulacionPage.tsx</code> | Formularios públicos; contacto solo cambia <code>enviado</code>; postulación mantiene pasos y un PDF blob local. | <code>notifications</code> y <code>marketplace</code> | Wizard, drag/drop, preview, consentimientos y feedback. | Persistencia, validación completa, antispam, archivo, consentimiento y auditoría son servidor. Mantener la ausencia de persistencia como contradicción hasta definir contrato. |
| <code>frontend/src/portal/PortalDataContext.tsx</code> | Es la “base de datos” en memoria: empresas, finanzas, indicadores elegidos, obligaciones, simulaciones, solicitudes, plan/pagos, preferencias, perfil/servicios/horarios, citas y notificaciones. También valida aceptación, disponibilidad, solapes, estados y métodos de pago. | <code>company</code>, <code>billing</code>, <code>finance</code>, <code>tax</code>, <code>diagnostics</code>, <code>marketplace</code> y <code>notifications</code> | Coordinación de cache, invalidación, optimistic UI y estado de modales; puede sobrevivir temporalmente detrás de una data layer. | Descomponer por flujo vertical. La identidad/autenticación permanece separada en <code>AuthContext.tsx</code>. Toda mutación e invariante de estos siete módulos pasa a casos de uso; no reemplazar el Context completo de una vez. |
| <code>frontend/src/portal/types.ts</code>, <code>frontend/src/portal/admin/types.ts</code> | Contratos TypeScript separados para portal camelCase y admin mayormente snake_case. | Todos | View models y tipos generados/derivados del cliente OpenAPI. | Definir DTO canónico y mappers explícitos; no reutilizar modelos ORM. Las divergencias se mantienen abiertas. |
| <code>frontend/src/portal/empresa/EmpresaRegistrarScreen.tsx</code>, <code>EmpresaEditarScreen.tsx</code>, <code>EmpresaScreen.tsx</code> | Valida pasos, crea IDs/iniciales, agrega/edita empresas y muestra secciones; el alta captura tipo de contribuyente, régimen y actividad, pero no estructura ni cluster. | <code>company</code> | Wizard, errores por paso, tabs, resumen y formato. | Unicidad RUC, relación catálogo tipo↔régimen, cluster derivado, estructura opcional/onboarding incompleto, permisos, relación con usuario y persistencia son autoritativos en servidor. |
| <code>frontend/src/portal/empresa/empresa-form-options.ts</code> | Catálogos embebidos de contribuyente, régimen, actividad, provincias y sí/no. | <code>company</code> para actividad/tipo/régimen y relación válida; <code>tax</code> conserva las reglas normativas. | <code>PROVINCIA_OPTIONS</code>, <code>SI_NO_OPTIONS</code>, labels y orden visual. | Retirar solo <code>ACTIVIDAD_ECONOMICA_OPTIONS</code>, <code>REGIMEN_TRIBUTARIO_OPTIONS</code> y <code>TIPO_CONTRIBUYENTE_OPTIONS</code> tras paridad del agregador versionado. |
| <code>frontend/src/portal/financiero/calculo.ts</code> | Totales, balance, 23 indicadores MVP, umbrales/semáforos por indicador, diagnóstico y salud ponderada. | <code>finance</code> para totales/magnitudes/indicadores/fórmulas/umbrales propios del indicador; <code>diagnostics</code> para pesos/umbrales de salud, salud/diagnóstico/recomendaciones | Formato final y, durante transición, cálculo de previsualización marcado no autoritativo. | Finance publica outputs versionados; diagnostics los consume con <code>FinancialHealthConfigDto</code> versionado. Comparar fixtures por propietario antes de retirar el cálculo cliente. |
| <code>frontend/src/portal/financiero/wizard-steps.ts</code>, <code>NuevaCargaScreen.tsx</code> | Define campos, crea registro versión 1 con reloj/UUID cliente, valida, guarda borrador y finaliza mutando/agregando en memoria. | <code>finance</code> | Definición visual de pasos, draft local y validación inmediata. | Servidor valida conceptos, balance, concurrencia y publicación/reemplazo atómico. El cliente no asigna versión ni estado definitivo. |
| <code>frontend/src/portal/financiero/FinancieroScreen.tsx</code>, <code>DetalleRegistroScreen.tsx</code>, <code>CompararPeriodosScreen.tsx</code> | Ordena/selecciona registros, deriva totales/variaciones y navega a edición/detalle. | <code>finance</code> | Selección, filtros y composición de tablas. | Consultas finance devuelven versiones, magnitudes y variaciones calculadas con Decimal. |
| <code>frontend/src/portal/financiero/formato.ts</code>, <code>EvolucionFinancieraChart.tsx</code> | Formato USD/porcentaje/periodo y geometría de gráfico. | Frontend | Todo, salvo que recibe números/decimales ya calculados. | Helpers puramente presentacionales; no migrar. |
| <code>frontend/src/portal/indicadores/IndicadoresScreen.tsx</code>, <code>IndicadoresPrincipalesScreen.tsx</code>, <code>TodosIndicadoresScreen.tsx</code>, <code>CompararIndicadoresScreen.tsx</code> | Calcula/lista indicadores, guarda selección principal y compara diferencias. | <code>finance</code> | Selección de filas, tabs, filtros, colores y formato de diferencia. | Resultados, semáforos, selección permitida y comparaciones/benchmarks autoritativos salen de casos de uso finance; la salud adyacente viene de diagnostics. |
| <code>frontend/src/portal/indicadores/benchmarks.ts</code>, <code>descripciones.ts</code> | Valores sectoriales y textos explicativos embebidos. | <code>finance</code> | Copy no normativo y presentación. | Benchmarks financieros, fuentes, vigencia e interpretación se versionan en finance. |
| <code>frontend/src/portal/indicadores/LiquidezHistoricaChart.tsx</code>, <code>RentabilidadHistoricaChart.tsx</code> | Proyección SVG de series. | Frontend | Todo el render del gráfico. | Recibe series autorizadas; no contiene decisión de negocio. |
| <code>frontend/src/portal/obligaciones/calculo.ts</code>, <code>calendario.ts</code> | Reloj fijo, noveno dígito, días hasta vencimiento, estado y celdas calendario. | <code>tax</code> | Construcción visual del calendario y labels de días. | Fecha efectiva, aplicabilidad, vencimiento y estado migran. El calendario puede renderizar las fechas recibidas. |
| <code>frontend/src/portal/obligaciones/catalogo.ts</code> | Catálogo embebido de obligaciones e instituciones. | <code>tax</code> | Labels/iconografía si son copy. | Sustituir por catálogo y reglas versionados con fuente/vigencia. |
| <code>frontend/src/portal/obligaciones/ObligacionesScreen.tsx</code>, <code>DetalleObligacionScreen.tsx</code>, <code>ConfigurarRecordatorioDialog.tsx</code>, <code>DesactivarRecordatorioDialog.tsx</code> | Deriva alertas/estados, marca cumplimiento y activa/desactiva recordatorio en Context. | <code>tax</code> y <code>notifications</code> | Calendario, filtros, dialogs y confirmaciones. | Cumplimiento y recordatorio son comandos idempotentes autorizados por empresa. |
| <code>frontend/src/portal/obligaciones/formato.ts</code>, <code>estado-estilo.ts</code> | Formatea periodo, monto/días y asigna estilos a estados. | Frontend | Todo. | Presentación pura; mantener exhaustividad sobre nuevos estados del contrato. |
| <code>frontend/src/portal/simulador/calculo.ts</code> | Simula contratación y aumento de ventas; fija SBU, IESS, fondos, riesgo, recomendaciones, supuestos y series. | <code>diagnostics</code> | Preview opcional no autoritativo y render de copy devuelto. | Migrar a Decimal, parámetros/fórmulas versionados, snapshot de entradas y trazabilidad. El SBU actual declara no estar verificado. |
| <code>frontend/src/portal/simulador/catalogo.ts</code> | Catálogo de escenarios y variables, defaults y rangos. | <code>diagnostics</code> | Orden/labels si forman parte del view model. | Consumir definiciones activas y versionadas; no ejecutar expresiones arbitrarias. |
| <code>frontend/src/portal/simulador/SimuladorScreen.tsx</code> | Orquesta wizard, ejecuta función cliente, crea UUID/fecha y guarda resultado en Context. | <code>diagnostics</code> | Draft, pasos, validación inmediata y estados de ejecución. | La API ejecuta y persiste la simulación con versión de escenario/fórmula. |
| <code>frontend/src/portal/simulador/DetalleSimulacionScreen.tsx</code>, <code>SimulacionChart.tsx</code>, <code>formato.ts</code>, <code>estilo.ts</code> | Muestra resultados, formatea y asigna estilos/riesgo. | Frontend | Todo el render y formato. | El riesgo y los valores vienen calculados; estilos siguen locales. |
| <code>frontend/src/portal/marketplace/calculo.ts</code> | Publicabilidad, búsqueda, relevancia/ranking, filtros, paginación, destacados, disponibilidad y generación de slots contra bloqueos. | <code>marketplace</code> | Estado de filtros, orden visual y paginación de UI. | Disponibilidad, ranking oficial y slots deben venir del servidor; proteger contra carreras y clocks distintos. |
| <code>frontend/src/portal/marketplace/catalogo.ts</code> | Especialidades, profesionales, servicios, horarios, reseñas y bloqueos masivos mock. | <code>marketplace</code> | Ningún dato de negocio; solo fixtures temporales. | Reemplazar endpoints de lectura por agregado, conservando catálogo hasta paridad. |
| <code>frontend/src/portal/marketplace/ReservaModal.tsx</code> y mutaciones relacionadas de <code>PortalDataContext.tsx</code> | Selecciona servicio/fecha/slot y crea directamente una solicitud <code>ENVIADA</code>. | <code>marketplace</code> y, si se confirma pago, <code>billing</code> | Wizard, selección y confirmación visual. | Comando idempotente, autorización de empresa, revalidación de slot y transición atómica. El pago/transiciones quedan pendientes. |
| <code>frontend/src/portal/marketplace/MarketplaceScreen.tsx</code>, <code>PerfilProfesionalScreen.tsx</code>, <code>PerfilProfesionalContenido.tsx</code>, <code>ProfesionalCard.tsx</code>, <code>DestacadosCarousel.tsx</code>, <code>ResenasProfesionalPanel.tsx</code> | Consume catálogo y cálculos para listado, perfil, destacados y reseñas. | <code>marketplace</code> | Cards, carousel, filtros, paneles y skeleton/loading futuros. | Sustituir datos por queries paginadas; no exponer contacto antes de transición autorizada. |
| <code>frontend/src/portal/marketplace/formato.ts</code>, <code>documentos.ts</code> | Formato de tarifa/modalidad y allowlist básica de URL. | Frontend y adapter de archivos de <code>marketplace</code> | Formato y bloqueo defensivo de links. | Servidor valida autorización/estado y entrega URL firmada; el check de protocolo cliente no es política de archivo. |
| <code>frontend/src/portal/plan/calculo.ts</code> | Módulos por plan, estadísticas de uso, marca de tarjeta, expiración, CVC/número y paginación de pagos. | <code>billing</code> | Máscaras/formato, input UX y paginación visual. | Entitlements, estadísticas, validación del proveedor, expiración y pagos son servidor. CVC/PAN nunca se persisten ni pasan por SAFE si se usa tokenización de proveedor. |
| <code>frontend/src/lib/plans-data.ts</code>, <code>frontend/src/portal/plan/catalogo.ts</code> | Planes públicos, comparación, FAQs y mapeo nombre→código. | <code>billing</code> | Copy de marketing versionado/desplegable y diseño de comparación. | Catálogo, precio, límites y módulos activos salen de backend; coordinar cache/SEO si aplica. |
| <code>frontend/src/portal/plan/PlanScreen.tsx</code>, <code>AdministrarSuscripcionScreen.tsx</code>, <code>CambiarPlanScreen.tsx</code>, <code>CambiarPlanModal.tsx</code>, <code>CancelarSuscripcionModal.tsx</code>, <code>MetodoPagoModal.tsx</code>, <code>MetodosPagoScreen.tsx</code>, <code>HistorialPagosScreen.tsx</code> | Cambia/cancela plan, renovación, métodos y predeterminado en Context; muestra historial seed. | <code>billing</code> | Dialogs, confirmaciones, formularios y feedback de error. | Comandos con idempotencia/concurrencia y adapters de pago; no confiar en límites o importes del cliente. |
| <code>frontend/src/portal/plan/formato.ts</code>, <code>useAccessibleDialog.ts</code> | Formato enmascarado y comportamiento accesible de modal. | Frontend | Todo. | Presentación/accesibilidad pura. |
| <code>frontend/src/portal/configuracion/EditarCuentaScreen.tsx</code>, <code>ConfiguracionScreen.tsx</code>, <code>EliminarCuentaModal.tsx</code>, <code>frontend/src/portal/colaborador/configuracion/CollaboratorSettingsScreen.tsx</code>, <code>EliminarCuentaColaboradorModal.tsx</code> | Edita perfil, alterna MFA/preferencias y simula eliminación/desactivación. | <code>identity</code>, <code>notifications</code> y <code>marketplace</code> | Formularios, confirmación textual y feedback. | Perfil, MFA, preferencias y eliminación/desactivación son comandos auditados; definir retención antes de borrado real. |
| <code>frontend/src/portal/configuracion/useTemaPreferencia.ts</code>, <code>catalogo.ts</code> | Guarda tema en <code>localStorage</code> y ofrece documentos legales estáticos. | Frontend; <code>notifications</code> solo si el contenido se vuelve administrable | Tema local y render de enlaces. | Helper presentacional; los documentos pueden seguir estáticos mientras no exista requisito de versionado/aceptación. |
| <code>frontend/src/portal/colaborador/calculo.ts</code> | KPIs, citas próximas, rating, aceptación, rendimiento mensual, especialidades, modalidades, solapes, bloques y búsqueda. | <code>marketplace</code> | Iniciales, labels, filtros y geometría de charts. | Métricas, rating, estados y disponibilidad autoritativos migran; tests de paridad para promedios y tiempos. |
| <code>frontend/src/portal/colaborador/semilla.ts</code> | Empresas solicitantes, solicitudes históricas/pendientes, citas, notificaciones, preferencias y reloj fijo. | <code>marketplace</code> y <code>notifications</code> | Fixtures hasta paridad. | Sustituir en cortes verticales: solicitudes/citas, dashboard y luego notificaciones. |
| <code>frontend/src/portal/colaborador/perfil/EditarPerfilScreen.tsx</code> | Valida perfil, tipos/tamaños de foto/CV/credencial y guarda blobs; coordina especialidades/horarios. | <code>marketplace</code> e <code>identity</code> | Formulario, preview y errores inmediatos. | Validar de nuevo en servidor; subida mediante adapter, análisis, URLs firmadas y retención. |
| <code>frontend/src/portal/colaborador/perfil/EspecialidadesEditor.tsx</code>, <code>ServiciosEditor.tsx</code>, <code>ServicioFormDialog.tsx</code>, <code>DisponibilidadEditor.tsx</code> | Edita relaciones, servicios y horarios; impone límites, modalidad y no solape. | <code>marketplace</code> | Editores, selección de icono y feedback. | Invariantes y concurrencia pasan al agregado de perfil/disponibilidad. Mutaciones hoy inmediatas deben convertirse en comandos explícitos. |
| <code>frontend/src/portal/colaborador/perfil/PerfilColaboradorScreen.tsx</code>, <code>VistaPreviaPerfilScreen.tsx</code>, <code>TodasLasResenasScreen.tsx</code>, <code>frontend/src/portal/colaborador/iconos-servicio.ts</code>, <code>formato.ts</code> | Presenta perfil/reseñas, pagina localmente, mapea iconos y formatea. | <code>marketplace</code> | Render, iconos, formato y paginación UI. | Queries proveen perfil/reseñas publicables; helpers visuales no migran. |
| <code>frontend/src/portal/colaborador/solicitudes/</code> | Lista/busca/pagina solicitudes; acepta/rechaza; valida motivo; muestra empresa, servicio, citas y detalle; maneja locks de dialog. | <code>marketplace</code> | Tablas, filtros, dialogs, focus/scroll lock y copy. | DTOs de solicitud por actor y citas incluyen summaries de empresa/servicio; contacto solo tras transición autorizada. Aceptación/rechazo y cita son transacciones servidor, sin joins contra seeds. |
| <code>frontend/src/portal/colaborador/dashboard/CollaboratorDashboardScreen.tsx</code>, <code>RendimientoMensualPanel.tsx</code> | Compone KPIs y series desde cálculos/semillas. | <code>marketplace</code> | Tarjetas y chart. | Endpoint agregador devuelve métricas con zona horaria y periodo definidos. |
| <code>frontend/src/portal/tutoriales/</code>, <code>frontend/src/portal/colaborador/tutoriales/</code> | Catálogos y pantallas de tutoriales por audiencia, filtros y modal de video. | <code>notifications</code> | Grid, búsqueda, modal y reproducción. | Catálogo publicado y audiencia vienen de backend si se habilita administración; resolver audiencias antes. |
| <code>frontend/src/portal/components/NotificacionesScreen.tsx</code>, <code>NotificationsPanel.tsx</code>, <code>AlertsNotificationsScreen.tsx</code>, <code>AlertasScreen.tsx</code>, <code>useTopbarItems.ts</code> | Presenta notificaciones/alertas y contadores provenientes de seed/Context. | <code>notifications</code> y <code>tax</code> | Paneles, badges y navegación. | Queries paginadas y comandos de lectura; separar alerta tributaria de entrega de notificación. |
| <code>frontend/src/portal/admin/data/AdminDataContext.tsx</code> | CRUD genérico en memoria, mapping colección→tabla, auditoría simulada, aprobación de postulaciones, alta de usuario/colaborador, suspensión y borrado. | Módulos propietarios; admin transversal | Cache/query state de la superficie admin. | Reemplazar por casos de uso específicos y transacciones. No transportar la API genérica de colecciones al servidor. |
| <code>frontend/src/portal/admin/usuarios/</code> | Pestañas/listas y detalles separados de empresas, colaboradores, postulaciones y usuarios sin empresa; registro, conteos, revisión, suspensión, filtros y exportación. | <code>identity</code>, <code>company</code>, <code>marketplace</code> | Wizards, drawers, filtros y tablas. | Identity sirve cuentas privadas bajo permiso/auditoría; company y marketplace sirven listas PII-free y detalles privados compuestos. El drawer empresa recibe por separado <code>fiscal.accounting_required</code> y <code>onboarding_profile.declares_taxes</code>; colaborador conserva colecciones acotadas. Mutaciones no privadas devuelven estados mínimos. |
| <code>frontend/src/portal/admin/parametros/schemas.ts</code>, <code>parameterUtils.ts</code>, <code>AdminParametersScreen.tsx</code>, <code>AdminParameterFormDialog.tsx</code> | Define metadatos de formularios/tablas y CRUD de normas, obligaciones, fórmulas, indicadores, benchmarks, salud, escenarios y catálogos. | <code>tax</code> para normas/reglas; <code>finance</code> para conceptos/magnitudes/indicadores/asociaciones/benchmarks; <code>diagnostics</code> para pesos/cutoffs de salud y escenarios/resultados; <code>company</code> y <code>marketplace</code> para sus catálogos | Metadatos visuales, tabs, composición multi-owner y formularios, idealmente derivados de contrato. | Crear comandos por entidad y revisión/versionado. Salud usa GET/PATCH diagnostics con lower bounds descendentes y fallback null; el parser/AST puede compartirse para fórmulas reales, pero cada módulo conserva sus expresiones. No CRUD genérico ni booleano cliente de validación. |
| <code>frontend/src/portal/admin/planes/</code>, <code>frontend/src/portal/admin/lib/adminMetrics.ts</code> | CRUD de planes, límites/módulos, matriz read-only, usuarios agregados y métricas inferidas. | <code>billing</code> e <code>identity</code> | Formularios, tablas y formato de métricas. | Entitlements, uso y dependencias antes de borrar salen de queries/casos de uso; eliminar fórmulas aproximadas como <code>users - 8%</code>. |
| <code>frontend/src/portal/admin/contenido/</code> | Crea/edita/programa comunicaciones y plantillas en memoria. | <code>notifications</code> | Editor, preview y selector de horario/canales. | Persistencia, audiencia, programación, entrega, reintentos y auditoría pasan a servidor/worker. |
| <code>frontend/src/portal/admin/tutoriales/</code> | CRUD/publicación/ocultamiento de tutoriales, blobs de video/miniatura y opción de notificar. | <code>notifications</code> | Editor, dropzone y preview. | Archivos y publicación son workflow de servidor; la notificación debe ser evento real, no checkbox sin efecto. |
| <code>frontend/src/portal/admin/auditoria/</code> | Filtra/exporta incidencias, logs, auditorías y alertas; resuelve incidentes con reloj fijo. | Superficie admin sobre observabilidad y módulos propietarios | Tablas, filtros, drawers y resúmenes visuales. | Datos append-only/redactados; resolver incidencia es comando auditado. No exponer before/after completos sin allowlist. |
| <code>frontend/src/portal/admin/dashboard/</code>, <code>frontend/src/portal/admin/lib/adminMetrics.ts</code> | Muestra métricas y series seed; resume planes y seguridad. | Projections transversales de admin | Tarjetas, charts y actividad. | Endpoint agregador/projections; métricas deben definir fórmula, ventana y frescura. |
| <code>frontend/src/portal/admin/configuracion/</code> | Edita perfil admin y settings de seguridad/notificaciones/sistema en memoria. | <code>identity</code>, <code>notifications</code> y configuración operativa | Formularios, accordion y feedback. | No convertir toggles en controles operativos hasta que existan servicios; cambios sensibles exigen permiso y auditoría. |
| <code>frontend/src/portal/admin/lib/filtering.ts</code>, <code>format.ts</code>, <code>exportExcel.ts</code>, <code>documentos.ts</code> | Búsqueda/valores únicos, formato, generación de HTML XLS y allowlist de URL. | Queries admin y frontend | Formato, descarga y defensa de link pueden permanecer. | Filtrado/paginación de grandes conjuntos, autorización de export y sanitización de datos se hacen en servidor; export cliente no es un XLSX real. |
| <code>frontend/src/portal/admin/components/</code>, <code>AdminDataBoundary.tsx</code>, <code>admin.css</code> | Primitivas UI, tablas, filtros, overlays y límite visual admin. | Frontend | Todo el sistema visual y accesibilidad. | Reciben permisos/capabilities; no ocultan botones como única autorización. |
| <code>frontend/src/portal/navigation.ts</code>, <code>tone.ts</code>, <code>paginacion.ts</code>, <code>PortalLayout.tsx</code>, <code>frontend/src/portal/components/{AccountMenu,Badge,Card,CompanyIdentity,CompanySwitcher,KpiCard,MobileNavigationDrawer,Pagination,SeverityIcon,Sidebar,Topbar}.tsx</code> | Navegación, exhaustive switches, tonos, rango de páginas y shell compartido. | Frontend; <code>company</code> solo provee empresas permitidas | Layout, menús, estilos, rango de páginas y selección visual. | CompanySwitcher solicita cambio/consulta autorizada; los helpers presentacionales no migran. |
| <code>frontend/src/portal/dashboard/</code> | Compone dashboard de empresa con KPIs, tablas y chart desde semillas/cálculos. | Projections de <code>company</code>, <code>finance</code>, <code>tax</code>, <code>diagnostics</code> | Layout, tablas y gráfico. | Endpoint agregador preserva la forma de lectura sin dar propiedad al dashboard. |
| <code>frontend/src/components/ui/</code>, restantes <code>frontend/src/components/</code> de marketing/legal, <code>frontend/src/hooks/</code>, <code>frontend/src/lib/utils.ts</code>, <code>frontend/src/titulos.ts</code>, <code>frontend/src/main.tsx</code>, <code>frontend/src/index.css</code>, <code>frontend/src/assets/</code>, <code>frontend/src/vite-env.d.ts</code> | Primitivas visuales, páginas informativas, animación/scroll, classnames, títulos, bootstrap, estilos y assets. | Frontend | Todo, salvo que formularios/datos ya citados consuman API. | Grupo cohesivo puramente presentacional/infraestructura frontend; no migrar al backend. |

## Mock data migration inventory

La retirada es progresiva: <code>Screen → frontend data layer → generated API client → FastAPI</code>. Un mock se conserva hasta que su flujo tenga contrato equivalente, autorización, manejo de errores, pruebas de paridad y E2E. Durante la convivencia, una feature flag/data source explícita evita mezclar silenciosamente registros mock y reales.

| Archivo actual | Responsabilidad mock actual | Reemplazo futuro | Orden y criterio de retiro |
|---|---|---|---|
| <code>frontend/src/App.tsx</code> | Identidades demo Empresa/Colaborador y selección por correo; usa <code>ADMIN_DEMO_USER</code>. | Sesión y <code>me</code> de <code>identity</code>. | Primero identidad; retirar login demo solo al cubrir login/logout/refresh/roles y estados 401/403. |
| <code>frontend/src/auth/AuthContext.tsx</code> | <code>safe.auth.user</code> en <code>localStorage</code> actúa como sesión persistente. | Cookie de sesión opaca y cache de query. | Migrar junto con identidad; limpiar compatibilidad de storage después de paridad y no usarlo como fallback. |
| <code>frontend/src/portal/data/semilla-portal.ts</code> | Empresas y empresa activa; navegación; KPIs, indicadores, obligaciones/notificaciones y series de dashboard; registros/versiones financieras; indicadores principales; obligaciones; simulaciones; solicitudes; plan/suscripción; métodos y pagos; preferencias. | Queries/comandos de <code>company</code>, <code>finance</code>, <code>tax</code>, <code>diagnostics</code>, <code>marketplace</code>, <code>billing</code> y <code>notifications</code>. | Retirar por subconjunto vertical, no borrar el archivo al conectar el primer endpoint. Los UUID generados al importar dejan de ser IDs persistentes. |
| <code>frontend/src/portal/PortalDataContext.tsx</code> | Copia semillas en múltiples <code>useState</code>; contiene iconos seed y fusiona solicitudes de colaborador. | Data layer/cache por módulo. | Cada slice cambia a API cuando lecturas y mutaciones del mismo flujo tengan paridad; Context puede coordinar cache mientras tanto. |
| <code>frontend/src/portal/colaborador/semilla.ts</code> | Empresas solicitantes, historial/en curso/pendientes/rechazadas, agenda, notificaciones, preferencias y reloj <code>2026-08-13</code>. | <code>marketplace</code> y <code>notifications</code>. | Solicitudes+citas primero como unidad transaccional; dashboard después; preferencias/notificaciones al habilitar entregas. |
| <code>frontend/src/portal/admin/data/semilla.json</code> | Dataset administrativo completo: usuarios, empresas, colaboradores, postulaciones, planes, permisos, catálogos, normas, fórmulas, indicadores, escenarios, comunicaciones, seguridad, auditoría, tutoriales, plantillas y settings. | Projections/queries y comandos de módulos propietarios. | Reemplazar por pestaña/flujo: identity para cuentas, company para empresas y marketplace para colaboradores; listas paginadas y detalles con colecciones acotadas. Conservar fixture para contrato, no importarlo como seed productivo. |
| <code>frontend/src/portal/admin/data/AdminDataContext.tsx</code> | Clona el JSON, simula CRUD/auditoría y fabrica usuario/colaborador al aprobar. | Cliente admin con casos de uso específicos. | Retiro por workflow; aprobación debe migrar de una vez con usuario, colaborador, auditoría y evento. |
| <code>frontend/src/portal/marketplace/catalogo.ts</code> | Especialidades, 13 perfiles, servicios, horarios, reseñas generadas y bloqueos con fechas fijas. | Catálogo y búsqueda agregada de <code>marketplace</code>. | Lecturas primero; después reservas y agenda. Mantener fixture para ranking/slots y pruebas de paginación. |
| <code>frontend/src/portal/obligaciones/catalogo.ts</code> y obligaciones de <code>semilla-portal.ts</code> | Obligaciones, institución, periodicidad, noveno dígito, montos y cumplimientos mock. | Catálogos/reglas/instancias versionadas de <code>tax</code>. | Catálogo y aplicabilidad antes de comandos de cumplimiento/recordatorio; validar golden dates. |
| <code>frontend/src/portal/simulador/catalogo.ts</code> | Escenarios, variables, defaults/rangos y SBU 460. | Configuración versionada de <code>diagnostics</code>. | Retirar cuando ejecutar simulación incluya versión, parámetros y snapshot reproducible. |
| <code>frontend/src/portal/indicadores/benchmarks.ts</code>, <code>descripciones.ts</code> y catálogo interno de <code>financiero/calculo.ts</code> | Benchmarks, interpretación, fórmulas, umbrales de indicador y pesos/umbrales de salud codificados. | Fórmulas/indicadores/benchmarks versionados de <code>finance</code>; <code>FinancialHealthConfigDto</code> y salud/diagnóstico en <code>diagnostics</code>. | Comparar primero indicadores/semáforos finance y luego pesos, umbrales y salud diagnostics; no retirar cada slice antes de paridad con su owner. |
| <code>frontend/src/lib/plans-data.ts</code>, <code>frontend/src/portal/plan/catalogo.ts</code> | Catálogo público, límites en texto, comparación y FAQs; mapeo de códigos. | Catálogo/entitlements de <code>billing</code> más copy frontend. | Unificar representaciones y límites antes de conectar compra/cambio; conservar copy de marketing si sigue estático. |
| <code>frontend/src/portal/empresa/empresa-form-options.ts</code> | Tipos de contribuyente, regímenes, actividades, provincias y Sí/No hard-coded. | Lectura agregada autenticada/versionada de <code>company</code> para actividad, cluster derivable, estructura, tipo y regímenes compatibles; <code>tax</code> conserva reglas normativas. | Consumir antes de crear la primera empresa, sin <code>company_id</code>, y retirar solo actividad/régimen/tipo tras paridad. <code>PROVINCIA_OPTIONS</code> y <code>SI_NO_OPTIONS</code> permanecen locales; no reutilizar endpoints admin. |
| <code>frontend/src/portal/tutoriales/catalogo.ts</code>, <code>frontend/src/portal/colaborador/tutoriales/catalogo.ts</code> | Tutoriales Empresa/Colaborador generados en cliente. | Catálogo publicado de <code>notifications</code> o contenido estático versionado. | Resolver audiencias y fuente de contenido; retirar solo cuando ambas experiencias mantengan filtros y reproducción. |
| <code>frontend/src/portal/configuracion/catalogo.ts</code> | Enlaces/documentos legales locales. | Contenido estático o catálogo versionado, según requisito futuro. | No requiere backend por defecto; migrar solo si aceptación/versionado debe persistirse. |
| <code>frontend/src/portal/admin/catalogo.ts</code> | Identidad admin demo, navegación y <code>AHORA_ADMIN</code>. | <code>identity</code>, capabilities y reloj del servidor; navegación queda cliente. | Separar datos demo de metadata visual. Retirar el reloj al primer comando admin real. |
| <code>frontend/src/portal/admin/parametros/schemas.ts</code> | Metadata de CRUD y opciones que reflejan tablas/colecciones mock, incluidas fórmulas como texto. | Contratos/capabilities de casos de uso propietarios. | Mantener metadata visual; reemplazar sources de opciones y mutaciones. No derivar una API CRUD genérica. |
| <code>frontend/src/portal/types.ts</code>, <code>frontend/src/portal/admin/types.ts</code> | Contratos manuales de fixtures y Contexts. | Cliente TypeScript generado desde OpenAPI más view models locales. | Migrar DTO por endpoint; borrar un tipo manual solo cuando no tenga consumidores mock. |
| <code>frontend/src/components/ContactoPage.tsx</code>, <code>PostulacionPage.tsx</code>, <code>ForgotPasswordPage.tsx</code> | Éxito local sin persistencia/entrega real. | Comandos públicos de <code>notifications</code>, <code>marketplace</code> e <code>identity</code>. | Sustituir el toggle visual por respuesta real y casos de error/rate limit. |
| <code>frontend/src/portal/configuracion/useTemaPreferencia.ts</code> | Preferencia de tema en <code>localStorage</code>. | Ninguno obligatorio. | Se conserva como preferencia puramente local; no todo estado local es un mock de backend. |

### Relojes no autoritativos detectados

Los siguientes relojes deben inyectarse o provenir del servidor; las fechas internas de los datasets siguen siendo fixtures:

- <code>HOY_OBLIGACIONES = 2026-08-13</code> en <code>frontend/src/portal/obligaciones/calculo.ts</code>;
- <code>HOY_SIMULADOR = 2026-08-13</code> en <code>frontend/src/portal/simulador/calculo.ts</code>;
- <code>HOY_MARKETPLACE = 2026-08-13</code> y <code>AHORA_MARKETPLACE</code> en <code>frontend/src/portal/marketplace/calculo.ts</code>;
- <code>HOY_PLAN = 2026-08-13</code> en <code>frontend/src/portal/plan/calculo.ts</code>;
- <code>HOY_COLABORADOR = 2026-08-13</code> en <code>frontend/src/portal/colaborador/semilla.ts</code>;
- <code>AHORA_ADMIN = 2026-08-13T09:00:00-05:00</code> en <code>frontend/src/portal/admin/catalogo.ts</code>;
- usos mezclados de <code>Date.now()</code> y <code>new Date().toISOString()</code> en <code>PortalDataContext.tsx</code>, <code>wizard-steps.ts</code> y <code>NuevaCargaScreen.tsx</code>.

## Decisiones pendientes y contradicciones observadas

Ninguna de estas decisiones queda resuelta por este documento. Debe cerrarse en el módulo propietario antes del contrato definitivo.

| Tema | Evidencia contradictoria | Decisión que falta |
|---|---|---|
| Roles | <code>AppRole</code> en <code>frontend/src/auth/AuthContext.tsx</code> usa <code>EMPRESA</code>, <code>COLABORADOR</code>, <code>ADMIN</code>; usuarios de <code>admin/data/semilla.json</code> usan <code>USUARIO_EMPRESA</code>; tutoriales admin permiten <code>ADMINISTRADOR</code>. <code>admin/usuarios/userLogic.ts</code> cuenta <code>USUARIO_EMPRESA</code>. | Vocabulario canónico, migración de datos y mapping temporal; separar rol de permisos. |
| Identificadores/representación de plan | <code>PlanCodigo</code> usa códigos; <code>Empresa.plan</code> y admin companies guardan nombres; <code>PlanRecord</code> guarda ID/código/módulos/límites; <code>plans-data.ts</code> expresa límites como texto. <code>AdminPlanDialog.tsx</code> usa defaults que no coinciden con todos los límites seed. | ID/código estable, fuente única de catálogo, semántica de ilimitado y claves canónicas de límites. |
| Pago y estados de marketplace | <code>EstadoSolicitudContacto</code> define <code>PENDIENTE_PAGO</code>, <code>PAGADA</code>, <code>ENVIADA</code>, <code>ACEPTADA</code>, <code>CONTACTO_LIBERADO</code>; <code>PortalDataContext.tsx</code> crea <code>ENVIADA</code> y al aceptar pasa directo a <code>CONTACTO_LIBERADO</code>. El tutorial Empresa habla de “reserva y pago con comisión”, mientras la FAQ pública dice coordinación directa. | Si hay pago/comisión, orden exacto, quién cobra, cuándo se bloquea slot/libera contacto, cancelación/reembolso y máquina de estados. |
| Reemplazo financiero | Tipos/semillas contienen <code>BORRADOR</code>, <code>VIGENTE</code>, <code>REEMPLAZADO</code> y múltiples versiones; <code>NuevaCargaScreen.tsx</code> edita el mismo objeto con <code>updateRegistroFinanciero</code> y nuevas cargas nacen siempre versión 1. | Semántica de corrección/publicación, unicidad por periodo, quién puede editar borrador, tolerancia y concurrencia. La línea base de inmutabilidad/reemplazo descrita antes es solo una propuesta y no se adopta sin aprobación contractual. |
| Audiencia de tutoriales | <code>AudienciaTutorial</code> en <code>portal/types.ts</code> solo permite <code>EMPRESA</code>/<code>COLABORADOR</code>; <code>AdminTutorialDialog.tsx</code> y seed admiten <code>ADMINISTRADOR</code>/<code>TODOS</code>. | Enum canónico, reglas de expansión de TODOS, visibilidad admin y compatibilidad. |
| camelCase frente a snake_case | <code>portal/types.ts</code>/<code>PortalDataContext.tsx</code> usan <code>empresaId</code>, <code>createdAt</code>, <code>visibleMarketplace</code>; admin types/seed usan <code>usuario_id</code>, <code>created_at</code>, <code>visible_marketplace</code>. | Convención de API, mappers generados/manuales y nombres de dominio. No hacer que el ORM dicte el contrato. |
| Estado operativo falso | <code>admin/data/semilla.json</code> muestra <code>settings.system.api = Operativo</code>, base de datos “Operativa” y correo “Operativo”; el repositorio no tiene backend ni esas integraciones. | Fuente real de health/telemetría, visibilidad por permiso y qué settings son editables. Hasta entonces deben rotularse mock. |
| Persistencia de contacto | <code>frontend/src/components/ContactoPage.tsx</code> no captura un modelo ni llama a persistencia; solo ejecuta <code>setEnviado(true)</code>. | Propietario, campos, consentimiento, antispam, SLA, entrega, retención y auditoría. |
| Políticas de archivos | <code>PostulacionPage.tsx</code> acepta PDF sin límite; <code>EditarPerfilScreen.tsx</code> usa 5 MB para foto y 10 MB para CV/credencial; <code>AdminTutorialDialog.tsx</code> acepta <code>video/*</code>/<code>image/*</code> sin límite y crea blobs. Los helpers solo validan URL/protocolo. | Proveedor, tamaños/MIME/magic bytes, antivirus, cifrado, URLs firmadas, autorización, cuarentena, thumbnails, borrado y retención por tipo. |

## Secuencia de migración y regla de paridad

1. Crear una data layer frontend que esconda Context/mock o cliente generado.
2. Implementar un flujo vertical en el módulo propietario, incluidos permisos, errores y observabilidad.
3. Añadir contrato OpenAPI y generar el cliente TypeScript.
4. Ejecutar fixtures de paridad contra la implementación cliente actual donde sea válido.
5. Conectar la pantalla bajo una fuente de datos explícita y cubrir E2E.
6. Retirar únicamente el slice mock ya reemplazado.

No se elimina un catálogo, semilla, cálculo o mutación de Context por la mera existencia de un endpoint de lectura. Paridad exige lectura, escritura, errores, autorización, concurrencia y estados que esa pantalla utiliza.

## Límites de esta fase

- No se implementa el árbol conceptual, código Python, esquema SQL, migraciones ni configuración.
- No se decide un proveedor de pagos, correo, archivos, malware, colas o MFA.
- No se define aquí el contrato HTTP completo; corresponde a <code>API_CONTRACT.md</code>.
- No se resuelven las contradicciones listadas sin una decisión explícita, incluida la semántica de inmutabilidad/reemplazo de versiones financieras.
- No se modifica ni elimina ningún mock del frontend.
