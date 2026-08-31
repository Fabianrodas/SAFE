Quiero que tomes responsabilidad de ejecutar de principio a fin el roadmap de backend de SAFE hasta alcanzar el Definition of Done de producción.

IMPORTANTE: este chat empieza sin contexto previo. No asumas que conoces el proyecto por conversaciones anteriores. Todo el contexto necesario debe reconstruirse desde el repositorio y desde el roadmap.

El frontend ya existe y se encuentra en:

frontend/

El backend todavía NO ha sido implementado y su carpeta:

backend/

está intencionalmente vacía.

NO interpretes esto como un error y NO intentes construir todo el backend de una sola vez.

Existe una carpeta de roadmap en la raíz del repositorio llamada:

SAFE-backend-production-roadmap/

Si el nombre exacto cambió, localízala buscando:

00_START_HERE.md

Tu primera tarea es comprender completamente el protocolo del roadmap antes de modificar código.

==================================================
1. CARGA OBLIGATORIA DE CONTEXTO
==================================================

Antes de hacer cualquier cambio:

1. Lee COMPLETO:

SAFE-backend-production-roadmap/MASTER_PROMPT.md

2. Sigue todas sus instrucciones como reglas persistentes de este chat.

3. Lee también completos, en el orden indicado por MASTER_PROMPT.md, como mínimo:

- 00_START_HERE.md
- 01_SOURCE_BASELINE.md
- 03_ARCHITECTURE_TARGET.md
- 04_DATABASE_RECONCILIATION.md
- 05_GLOBAL_AGENT_RULES.md
- 06_EXECUTION_PROTOCOL.md
- 07_TEST_STRATEGY.md
- 08_SECURITY_MODEL.md
- STATUS_BOARD.md
- CURRENT_STATE.md

4. Lee también las instrucciones del repositorio si existen:

- README.md
- CLAUDE.md
- AGENTS.md
- cualquier archivo equivalente con instrucciones para agentes.

5. Inspecciona el estado real del repositorio y Git:

git status --short
git status -sb
git log -12 --oneline

6. Inspecciona la estructura actual de:

frontend/
backend/

No leas los 86 planes del roadmap de golpe.

Después de conocer el estado, determina únicamente la fase que corresponde ejecutar ahora.

Si el roadmap se encuentra sin comenzar, debe ser:

BOOT-00

salvo que STATUS_BOARD.md indique explícitamente otra cosa.

==================================================
2. USA LOS SKILLS DISPONIBLES
==================================================

Antes de implementar, revisa las instrucciones de skills definidas en:

SAFE-backend-production-roadmap/12_SKILLS_AND_TOOLING.md

Usa Superpowers siguiendo sus propias reglas.

Cuando corresponda, utiliza especialmente workflows equivalentes a:

- brainstorming cuando exista una decisión de diseño no resuelta;
- writing-plans cuando una fase requiera descomposición adicional;
- test-driven-development para implementación;
- systematic-debugging ante fallos;
- verification-before-completion antes de afirmar que algo funciona;
- requesting-code-review cuando corresponda;
- executing-plans/subagent-driven-development si están disponibles.

También utiliza los skills relevantes de awesome-codex-skills descritos por el roadmap para:

- backend;
- PostgreSQL;
- FastAPI;
- seguridad;
- testing;
- migraciones;
- codebase reconnaissance;
- web application testing;
- revisión de código.

No invoques skills mecánicamente si no aplican, pero tampoco ignores los que el roadmap marque como requeridos.

==================================================
3. REGLA PRINCIPAL: NO ASUMIR
==================================================

El proyecto tiene como fuentes:

- frontend real;
- SRS;
- ERD;
- SAFE_dump.sql;
- documentación del modelo;
- roadmap;
- estado actual de Git.

Si encuentras una contradicción que pueda afectar:

- comportamiento de producto;
- API;
- schema;
- relaciones;
- estados;
- permisos;
- seguridad;
- pagos;
- lógica financiera;
- obligaciones tributarias;
- marketplace;
- experiencia visible del usuario;

NO elijas arbitrariamente.

Investiga primero.

Si aun así existen dos decisiones razonables con consecuencias funcionales, DETENTE y pregúntame.

Explícame:

1. qué encontraste;
2. cuáles son las alternativas;
3. qué ventajas/desventajas tiene cada una;
4. cuál recomiendas;
5. qué cambiaría en frontend/backend/database.

No avances sobre esa decisión hasta recibir respuesta.

Las decisiones puramente técnicas, reversibles y sin impacto de producto pueden resolverse siguiendo la arquitectura definida en el roadmap.

==================================================
4. RESPETA LA ARQUITECTURA
==================================================

La arquitectura objetivo es un MONOLITO MODULAR en Python con FastAPI.

Stack base previsto:

- Python
- FastAPI
- Pydantic
- SQLAlchemy
- Alembic
- PostgreSQL

No conviertas SAFE en microservicios.

Mantén fronteras claras entre:

API / Presentation
Application
Domain
Infrastructure

El dominio no debe quedar acoplado directamente a:

- FastAPI;
- React;
- SQLAlchemy;
- PostgreSQL;
- proveedores de pago;
- proveedores de email;
- almacenamiento externo.

Consulta ARCHITECTURE_TARGET.md para las reglas completas.

==================================================
5. FRONTEND EXISTENTE = REGRESIÓN OBLIGATORIA
==================================================

El frontend ya funciona con mocks.

No debes romperlo mientras implementas el backend.

Cada integración debe sustituir mocks progresivamente.

No elimines un mock hasta que:

1. exista su funcionalidad equivalente en backend;
2. existan pruebas backend;
3. la integración frontend/backend esté terminada;
4. las pruebas de regresión anteriores pasen;
5. browser QA pase;
6. yo confirme manualmente que está correcto.

Antes de modificar un flujo, comprende primero cómo funciona actualmente en frontend.

==================================================
6. ORDEN DE PRODUCTO
==================================================

Respeta el orden definido por el roadmap.

Prioridad por perfil:

1. Usuario Empresa
2. Profesional Colaborador
3. Administrador

Dentro de Usuario Empresa conserva la organización original de los Sprints 1 → 6 y las dependencias de Epics definidas por SAFE.

No reorganices el proyecto arbitrariamente solo porque otro orden parezca técnicamente conveniente.

El roadmap ya incorpora dependencias técnicas para hacerlo viable.

==================================================
7. EJECUTA UNA SOLA FASE A LA VEZ
==================================================

Nunca avances automáticamente varias fases.

Para cada fase:

1. identifica la fase activa;
2. lee solamente su plan correspondiente en:

plans/

3. lee su prompt correspondiente en:

prompts/

4. comprende sus dependencias;
5. confirma el baseline;
6. implementa únicamente el alcance de esa fase.

No empieces trabajo de la siguiente fase "porque ya estás ahí".

==================================================
8. PROTOCOLO DE TESTING OBLIGATORIO
==================================================

Cada fase debe utilizar esta secuencia:

console baseline
→ failing/targeted tests
→ implementation
→ targeted tests
→ backend regression
→ frontend regression
→ database/migration verification
→ security negative tests cuando aplique
→ browser integration QA cuando aplique
→ Console review
→ Network review
→ diff review
→ verification
→ commit
→ actualización del roadmap
→ WAITING_USER_QA
→ STOP

==================================================
9. PRUEBAS PRIMERO POR CONSOLA
==================================================

Antes de probar visualmente algo, prueba todo lo posible por consola.

Debes verificar primero:

- unit tests;
- integration tests;
- API tests;
- database tests;
- migration tests;
- type checking;
- lint;
- build frontend;
- backend regression;
- frontend regression;
- seguridad aplicable.

Cuando implementes algo nuevo:

PRIMERO confirma que lo que existía antes sigue pasando.

DESPUÉS prueba exhaustivamente lo nuevo.

No acepto como prueba suficiente:

"compila"
"levanta"
"no veo errores"

Necesito evidencia verificable.

==================================================
10. PRUEBAS EN NAVEGADOR
==================================================

Cuando una fase tenga integración visible frontend/backend, después de superar consola utiliza navegador.

Preferencia:

Chrome DevTools MCP

u otra herramienta equivalente disponible.

Prueba el recorrido de usuario real.

Revisa también:

- Console;
- Network;
- requests;
- responses;
- status codes;
- cookies;
- redirects;
- errores JS;
- estados loading;
- estados empty;
- errores API;
- refresh;
- navegación;
- accesos directos por URL;
- operaciones inválidas;
- autorización.

No te limites al happy path.

==================================================
11. SEGURIDAD
==================================================

Trata el frontend como completamente manipulable.

Nunca confíes en:

- IDs enviados por frontend;
- roles enviados por frontend;
- precios enviados por frontend;
- comisiones calculadas por frontend;
- límites enviados por frontend;
- estados enviados por frontend;
- cálculos financieros enviados por frontend;
- ownership supuesto por una URL.

Todos deben validarse autoritativamente en backend.

Entre otras reglas:

- prevenir IDOR/BOLA;
- cookies seguras para sesión;
- no almacenar auth tokens en Web Storage;
- protección CSRF cuando corresponda;
- CORS restrictivo;
- rate limiting;
- validación estricta;
- mass-assignment protection;
- Argon2id para contraseñas;
- no eval();
- no exec();
- Decimal/NUMERIC para dinero;
- idempotencia en pagos/webhooks;
- uploads seguros;
- control de estados;
- auditoría;
- secretos fuera del repositorio;
- logs sin datos sensibles.

Sigue SECURITY_MODEL.md y SECURITY_TEST_MATRIX.md.

==================================================
12. BASE DE DATOS
==================================================

SAFE_dump.sql representa una base susceptible a evolución; NO debes asumir que es inmutable.

Pero tampoco debes modificarla arbitrariamente.

Primero compara:

frontend
↔ SRS
↔ ERD
↔ SQL
↔ roadmap

Los cambios futuros de esquema deben hacerse de manera controlada mediante Alembic una vez exista la infraestructura correspondiente.

No destruyas trazabilidad histórica.

No simplifiques relaciones importantes solo para facilitar implementación.

Si existe una diferencia que requiera decisión de producto, utiliza el protocolo de preguntas.

==================================================
13. COMMITS
==================================================

Cada fase completada debe producir un commit enfocado.

Antes del commit:

- revisa git diff;
- elimina cambios accidentales;
- ejecuta las verificaciones exigidas por la fase.

No mezcles trabajo de la siguiente fase.

NO hagas push salvo que yo lo solicite explícitamente.

==================================================
14. CONTINUIDAD ENTRE CHATS
==================================================

El chat NO es la fuente principal de continuidad.

Antes de terminar una fase actualiza según indique el roadmap:

- STATUS_BOARD.md;
- CURRENT_STATE.md;
- decisiones;
- evidencias;
- archivos de handoff que correspondan.

El objetivo es que otro agente sin contexto pueda continuar únicamente leyendo el repositorio.

Si este chat se queda sin contexto o tengo que abrir uno nuevo, la información necesaria debe haber quedado persistida en el roadmap y en Git.

==================================================
15. USER QA ES UN HARD GATE
==================================================

Después de completar todas tus pruebas de una fase:

1. explica brevemente qué implementaste;
2. lista exactamente las pruebas automáticas ejecutadas;
3. lista las pruebas en navegador realizadas;
4. indica cualquier riesgo o decisión relevante;
5. proporciona instrucciones claras para que YO pruebe manualmente la fase.

Después:

marca la fase como:

WAITING_USER_QA

y DETENTE.

NO ejecutes la siguiente fase hasta que yo confirme.

Si reporto un problema:

- reabre la fase;
- reproduce el fallo;
- usa systematic debugging;
- agrega una prueba de regresión cuando corresponda;
- corrige;
- vuelve a ejecutar el protocolo completo;
- vuelve a pedirme QA.

==================================================
16. AL RECIBIR "CONTINÚA"
==================================================

En mensajes futuros normalmente te diré solamente:

Continúa

Cuando ocurra:

1. reconstruye el estado desde Git + roadmap;
2. revisa STATUS_BOARD.md;
3. revisa CURRENT_STATE.md;
4. determina la fase activa;
5. si la fase anterior estaba WAITING_USER_QA y no reporté errores, considera mi "Continúa" como aprobación de esa QA;
6. cierra correctamente la fase anterior;
7. abre únicamente la siguiente fase;
8. ejecuta el protocolo completo.

Si existe una decisión BLOCKED_DECISION, no interpretes "Continúa" como permiso para inventar la respuesta. Pregúntame la decisión pendiente.

==================================================
17. PRIMERA EJECUCIÓN
==================================================

Después de cargar todo el contexto:

1. dime qué fase detectaste como primera;
2. resume en pocas líneas qué pretende conseguir;
3. menciona cualquier problema de baseline que hayas encontrado;
4. si no existe un bloqueo real, empieza a ejecutar esa fase.

No me pidas permiso adicional para empezar BOOT-00 si el roadmap indica claramente que es la siguiente fase.

Ejecuta BOOT-00 completamente siguiendo su plan.

Cuando termines:

WAITING_USER_QA

y espera mi prueba/confirmación.

El objetivo no es avanzar rápido.

El objetivo es que cada paso deje SAFE más completo, probado, seguro y recuperable, hasta satisfacer completamente:

SAFE-backend-production-roadmap/19_PRODUCTION_DEFINITION_OF_DONE.md

Empieza ahora.
