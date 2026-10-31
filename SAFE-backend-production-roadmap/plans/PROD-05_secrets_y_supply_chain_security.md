# PROD-05 — Secrets y supply-chain security

> **Para agentes:** ejecutar una sola fase. Usar Superpowers `test-driven-development` cuando haya comportamiento nuevo, `systematic-debugging` ante fallos y `verification-before-completion` antes del commit.

**Orden:** 71 de 86  
**Perfil:** Production / Cross-cutting  
**Sprint de origen:** Post-Sprint hardening  
**Epic / requerimientos:** RNF / Production  
**Dependencias:** BOOT-02

## Goal

Lock dependencies, scanning, secret detection, SBOM where practical.

## Superficies conocidas

**Frontend a inspeccionar:** `package lock`  
**DB/modelo relacionado:** `python lock`

## Fuentes de verdad antes de editar

1. código actual;
2. SRS/requerimientos citados arriba;
3. `04_DATABASE_RECONCILIATION.md` si toca datos;
4. `STATUS_BOARD.md` + `CURRENT_STATE.md`;
5. tests existentes;
6. conversación del usuario solo para decisiones nuevas.

## Decisión del gate

D62: el usuario decidió diferir CI. Esta fase implementa controles locales; no crea workflows. Reabrir la automatización en una fase posterior cuando el usuario decida habilitar CI.

## Cierre de implementación (2026-10-31)

**Estado:** implementación verificada y revisada independientemente; este commit cierra PROD-05 en `main`. La autorización `✅†` permite continuar el roadmap y no sustituye QA manual acumulada, que sigue pendiente.

- `backend/uv.lock` fija las dependencias completas compatibles con Python 3.13+; `frontend/package-lock.json` ya estaba versionado y se conserva como lock del frontend.
- El extra opcional `security` añade `pip-audit`, `detect-secrets` y `cyclonedx-bom` al entorno de desarrollo cuando se solicita; no se instalan en producción.
- `scripts/security-check.sh` corre `npm audit`, valida lock y ejecuta `pip-audit`, invoca `scripts/staged_secret_scan.py` para inspeccionar los blobs exactos del índice y genera SBOM CycloneDX para frontend y dependencias runtime Python en `artifacts/sbom/`, ignorado por Git. El detector escanea ambos lockfiles tras retirar únicamente los hashes de integridad; conserva las URLs y el resto de campos.
- La línea base del entorno bloqueado Python 3.13 pasó backend `check.py` **7/7** y **557 pruebas**, Alembic current=head `0031_admin_ops_audit_indexes`. Frontend pasó Vitest **386/386**, build, OpenAPI y lint con 0 errores (57 warnings existentes). npm audit online detectó 14 alertas moderadas de `minimatch`; el override global versionado resuelve a 11.0.3 y `npm install` reporta 0 vulnerabilidades. Auditoría Python del nuevo entorno no reporta vulnerabilidades conocidas y omite solo el paquete local `safe-backend` por no estar en PyPI.
- El escaneo histórico de detect-secrets produjo candidatos heurísticos principalmente en el manifest de IDs y fixtures de pruebas/ejemplos. No se genera baseline global para no silenciar esos resultados sin revisión manual. El script aplica detección a los cambios staged nuevos; la clasificación exhaustiva de candidatos históricos queda documentada como pendiente.
- El `.venv` local quedó sincronizado con el lock, además de la validación aislada Python 3.13. No hay cambios runtime, API, esquema o UI. Browser QA y migraciones no aplican. La regresión cerrada con el lock no cambia pantallas ni endpoints.
- `./scripts/security-check.sh` final PASS: audit npm online **0 vulnerabilidades**, pip-audit **0 vulnerabilidades conocidas**, escaneo staged PASS, SBOM CycloneDX JSON válido con 63 componentes frontend y 45 dependencias Python runtime. `safe-backend` se omite por paquete local no publicado en PyPI. Las pruebas de `scripts/test_staged_secret_scan.py` comprueban lectura del snapshot staged y filtrado acotado de hashes.
- Revisión independiente detectó dos defectos iniciales (lectura desde working tree y exclusión entera de lockfiles); se corrigieron y una segunda revisión confirmó que solo queda una actualización documental requerida, ya aplicada aquí.

## Uso local

Ejecuta desde la raíz del repositorio `./scripts/security-check.sh`. El script necesita conexión a npm/PyPI para consultar avisos actuales; sus SBOM se escriben en `artifacts/sbom/`. El escáner de secretos obtiene el contenido del índice de Git (lo que se commiteará), incluye los dos lockfiles y filtra solo los hashes de integridad para evitar que se confundan con credenciales.

## Procedimiento paso a paso

- [ ] **1. Reconstruir contexto.** Ejecutar Git status/log; leer este plan, prompt y archivos citados. Confirmar que las dependencias están DONE/QA aprobada.
- [ ] **2. Baseline antes de cambiar código.** Frontend: `npm run build` y, si ya existen, lint/tests. Backend: suite completa, Ruff, mypy, compileall y Alembic checks que existan en esta etapa.
- [ ] **3. Capturar comportamiento actual.** Identificar qué mock/cálculo/estado satisface hoy esta feature y anotar sus casos felices, vacíos y de error. No borrar todavía la referencia.
- [ ] **4. Definir contrato mínimo.** Especificar request/response, autorización, estados, errores estables y transacción. No diseñar endpoint = tabla si la pantalla necesita un caso de uso/agregado.
- [ ] **5. Escribir tests que demuestren el comportamiento.** Priorizar dominio/unit para reglas, integration para DB/transacción y API contract para autorización/errores.
- [ ] **6. Ejecutar tests nuevos y comprobar que fallan por la razón esperada.** Un test que pasa antes de implementar no prueba el cambio.
- [ ] **7. Implementar dominio/application primero** cuando exista regla de negocio; mantener FastAPI como adapter fino.
- [ ] **8. Implementar persistencia/migración** solo si la fase la necesita. Preservar constraints del dump que sigan válidos; migrar con Alembic.
- [ ] **9. Implementar endpoint/adapters.** Validar inputs, ownership, permisos, límites y errores; redacción de logs.
- [ ] **10. Integrar frontend solo cuando el backend focal esté verde.** Reemplazar el mock únicamente en la superficie de esta fase; mantener adapters que reduzcan blast radius.
- [ ] **11. Tests focalizados por consola.** Ejecutar archivos nuevos + negativos + concurrencia si aplica.
- [ ] **12. Regresión backend completa.** Nada de avanzar con tests viejos rotos.
- [ ] **13. Regresión frontend completa.** Build + tests/lint disponibles; confirmar que rutas ya existentes siguen compilando.
- [ ] **14. DB disposable check.** Si hubo schema: upgrade limpio, integration suite, downgrade/upgrade cuando sea seguro, inspección de constraint/índice.
- [ ] **15. Revisar seguridad.** Probar usuario/rol/ID no autorizado, payload manipulado y repetición de comando cuando sean relevantes.
- [ ] **16. Browser QA del agente** según el bloque siguiente.
- [ ] **17. Revisar `git diff` y `git diff --check`.** Eliminar debug logs, secretos, datos temporales y cambios ajenos a la fase.
- [ ] **18. Actualizar `CURRENT_STATE.md` + `STATUS_BOARD.md`.** Anotar tests, browser QA, decisiones, archivos, siguiente acción.
- [ ] **19. Commit único y enfocado.** Mensaje sugerido: `feat(prod-05): secrets y supply-chain security` (adaptar `fix/test/chore` si corresponde).
- [x] **20. Registrar QA manual pendiente y continuar.** La instrucción general explícita del usuario autoriza avanzar por el roadmap sin detenerse en cada fase; `✅†` no representa QA manual realizada.

## Tests específicos esperados

- `npm audit policy`
- `pip audit equivalent`
- `gitleaks/secret scan`

### Negativos estándar

- endpoint sin autenticación si requiere sesión;
- role incorrecto;
- ID de otra empresa/usuario/colaborador;
- campos extra sensibles en payload;
- estado repetido/inválido;
- límites de tamaño/paginación si aplica;
- error externo no deja commit parcial si aplica.

## Browser QA del agente

No es gate principal de esta fase porque no introduce integración visual. Aun así, si toca configuración que puede afectar el navegador, ejecutar un smoke de login/dashboard.

## QA manual del usuario

Al terminar, el agente debe entregar entre 3 y 10 pasos concretos para que el usuario pruebe **esta fase**, incluyendo al menos:

1. happy path principal;
2. refresh/deep link si hay UI;
3. un error visible y recuperable;
4. una regresión de la funcionalidad inmediatamente anterior;
5. confirmar que diseño/copy existente no cambió sin requerimiento.

El usuario prueba. Si reporta un problema, la fase continúa abierta.

## Definition of Done

- feature respaldada por tests automáticos;
- regresión previa verde;
- autorización server-side verificada;
- DB consistente/transaccional;
- frontend integrado solo en alcance;
- browser QA del agente completada si aplica;
- usuario pendiente/aprobado según board;
- documentación/state actualizados;
- un commit enfocado;
- ningún TODO/TBD de implementación escondido dentro de la fase.
