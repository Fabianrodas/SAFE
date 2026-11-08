# SAFE Backend Production — pendientes

Las fases anteriores a PROD-12 se entregaron por el agente. PROD-11 queda fuera de alcance por D06: no habrá cobros ni movimiento de dinero. `SAFE_MOCK` solo simula local/test y staging/production requieren `SAFE_PAYMENT_PROVIDER=NONE`.

El mapa activo conserva únicamente PROD-12 a PROD-20. PROD-14 está diferida por D62. La QA manual acumulada de fases ya entregadas sigue pendiente; avanzar por autorización del usuario no equivale a que esa revisión se haya realizado. Para historial, decisiones y evidencia por fase, consultar `CURRENT_STATE.md`.

| Fase pendiente | Estado | Lo que falta |
|---|---|---|
| PROD-12 | En curso | Ensayo local con el esquema SAFE completo ya pasó (64 tablas, 2026-11-08). Falta elegir plataforma, backups programados/cifrados y demostrar PITR y RPO/RTO antes de producción. |
| PROD-13 | Entregado por agente: solicitudes de eliminación; QA de usuario pendiente | D11 cerrado para MVP (2026-11-08). Solicitud revisable Empresa/Colaborador + revisión Admin con step-up implementadas y probadas. Pendiente: exportación propia de cuenta/colaborador (hoy solo existe la exportación por empresa) y plazos de retención con revisión legal. |
| PROD-14 | Diferida (D62) | CI/CD no se configura hasta nueva autorización. Mantener gates locales. |
| PROD-15 | Pendiente | Definir hosting, dominio y proxies confiables (D21/D61); terminar runtime hardening y throttling global por IP. Preparación local permitida, sin contratar infraestructura. |
| PROD-16 | Pendiente | Después de PROD-12/15: ensayos locales de recuperación de DB y correo. Excluir pagos por D06. |
| PROD-17 | Pendiente | Después de PROD-15: recorridos E2E multi-perfil en navegador y entorno controlado. |
| PROD-18 | Pendiente | Después de PROD-15: verificación adversarial de autorización, abuso, límites y configuración. |
| PROD-19 | Pendiente | Después de PROD-12: auditar solicitudes, citas, resultados y versiones. Conciliación de pagos/suscripciones excluida por D06. |
| PROD-20 | Pendiente | Después de PROD-16 a PROD-19: release candidate, QA manual acumulada, aceptación del usuario y checklist del entorno productivo. |

## Gates y límites vigentes

- **D06 — Cobros:** cerrado fuera de alcance. No integrar proveedores, checkout cobrable, reembolsos ni conciliación de pagos.
- **D07 — Correo productivo:** proveedor y credenciales siguen pendientes; el sink local no demuestra entrega productiva.
- **D11 — Retención/borrado:** cerrado para MVP (2026-11-08) con solicitudes revisables sin purga automática; plazos de retención y cualquier borrado irreversible siguen requiriendo revisión legal.
- **D12 — Recuperación:** RPO ≤1 h y RTO ≤4 h son objetivos de diseño, no SLA ni capacidad productiva verificada.
- **D21/D61 — Dominio/proxy:** faltan dominio/orígenes y topología de proxies confiables para cerrar el throttling global en producción.
- **D62 — CI:** diferido por decisión del usuario; no agregar workflows de CI hasta nueva autorización.
