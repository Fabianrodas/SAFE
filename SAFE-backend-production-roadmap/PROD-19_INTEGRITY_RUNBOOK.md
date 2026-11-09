# PROD-19 — Auditoría de integridad de datos

## Uso

Desde `backend/`, con `SAFE_DATABASE_URL` apuntando a la base que se quiere revisar:

```sh
.venv/bin/python -m scripts.integrity_audit
```

- Imprime un informe JSON y sale con código 1 si falla alguna invariante de severidad `error`.
- Se ejecuta en una transacción `READ ONLY`: nunca modifica datos.
- El informe solo contiene ids (como máximo 20 por regla), sin datos personales.
- Las correcciones requieren un script propio, revisado y auditable. No hay reparación automática.

La auditoría corre además en dos sitios, sobre datos producidos por flujos reales antes de limpiarlos:
- al final del runner E2E (`tests.e2e.run_collaborator_browser`), que falla si hay errores;
- en el informe del runner de carga (`scripts.load_capacity`).

## Invariantes (18)

| Código | Severidad | Regla |
|---|---|---|
| FIN_CONFIRMED_OUT_OF_TOLERANCE | error | Registro confirmado con descuadre mayor a USD 1.00 (D37). |
| FIN_VERSION_SEQUENCE_BROKEN | error | Las versiones confirmadas de un periodo forman 1..n. |
| FIN_REPLACED_WITHOUT_CURRENT | error | Hay reemplazadas pero no una versión vigente. |
| FIN_REPLACED_NEWER_THAN_CURRENT | error | Una reemplazada es más nueva que la vigente. |
| FIN_CURRENT_WITHOUT_INDICATORS | warning | Vigente sin indicadores persistidos. |
| FIN_DRAFT_WITH_INDICATORS | error | Borrador con indicadores. |
| REQ_APPOINTMENT_COLLABORATOR_MISMATCH | error | Cita de un colaborador distinto al de su solicitud. |
| REQ_RELEASE_TIMESTAMP_MISMATCH | error | Contacto liberado inconsistente con el estado. |
| REQ_RESPONSE_WITHOUT_TIMESTAMP | error | Solicitud respondida sin fecha de respuesta. |
| REQ_ACTIVE_APPOINTMENT_ON_REJECTED | error | Rechazada con cita no cancelada. |
| REQ_REVIEW_BEFORE_FINISH | error | Reseña sobre una solicitud no finalizada. |
| SIM_COMPLETED_WITHOUT_RESULTS | error | Simulación completada sin resultados. |
| SIM_RESULTS_WITHOUT_COMPLETION | error | Resultados sin fecha de finalización. |
| OUTBOX_PENDING_OVER_ATTEMPTS | error | Pendiente con 10 o más intentos (debió quedar en DEAD). |
| OUTBOX_DEAD_EVENTS | warning | Eventos en DEAD por revisar (PROD-16). |
| ACCOUNT_DELETION_ATTENDED_BUT_ACTIVE | error | Eliminación atendida con la cuenta activa (D11). |
| SESSION_OPEN_FOR_DISABLED_ACCOUNT | error | Sesión vigente de una cuenta no activa. |
| COMPANY_ACTIVE_WITH_DISABLED_OWNER | warning | Empresa activa con propietario no activo. |

Lo que la base ya impone (una versión vigente y un borrador por periodo, citas sin solape por colaborador, una cita y una reseña por solicitud, estados válidos, montos no negativos) no se repite. Pagos y suscripciones quedan fuera por D06.
