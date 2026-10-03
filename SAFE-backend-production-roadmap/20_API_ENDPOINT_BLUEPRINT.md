# Blueprint de API REST `/api/v1`

**Estado:** propuesta de contrato para orientar implementación; no es autorización para asumir decisiones abiertas. Cada fase debe contrastar SRS + pantalla + DB antes de congelar request/response.

## Convenciones

- IDs UUID en path.
- Fechas/hora internas con timezone; mostrar Ecuador `America/Guayaquil` salvo disponibilidad profesional con zona explícita.
- Dinero como string decimal en JSON cuando sea necesario preservar precisión.
- Mutaciones sensibles soportan idempotency key cuando repetir la request pueda duplicar efectos.
- Errores usan código estable, mensaje humano, `field_errors` opcional y `request_id`.
- Nunca aceptar `user_id`, owner, price, commission, permission o derived totals como fuente autoritativa desde React.

## Public / legal / auth

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/public/plans` | UE-S3-01 | solo planes publicados/activos |
| GET | `/legal/documents/current` | UE-S1-01 | términos, privacidad, descargo por versión |
| POST | `/auth/register` | UE-S1-02 | rate limit, email normalizado, legal acceptance |
| POST | `/auth/verify-email` | UE-S1-03 | body `{token}`; p?blico; hash SHA-256 en `token_usuario`; single-use, TTL 30 min; 400 `EMAIL_TOKEN_INVALID` al vencer o repetir |
| POST | `/auth/login` | UE-S1-04 | opaque session cookie, generic failure |
| GET | `/auth/me` | UE-S1-04 | role, permissions, profile state, active company context |
| POST | `/auth/logout` | UE-S1-04 | revoke current session |
| POST | `/auth/password/forgot` | UE-S1-05 | anti-enumeration |
| POST | `/auth/password/reset` | UE-S1-05 | one-time token + revoke affected sessions policy |
| GET/PATCH | `/account` | UE-S1-05 | allowed editable fields only |
| POST | `/account/password/change` | UE-S1-05 | re-auth/old password |
| POST/DELETE | `/account/mfa/*` | UE-S1-05 | enrollment/verify/disable with step-up |
| GET/PATCH | `/account/preferences` | UE-S1-05 | typed preferences |

## Empresa

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/catalogs/company-onboarding` | UE-S2-01 | actividad, estructura, contribuyente, enums permitidos |
| POST | `/companies` | UE-S2-02 | server validates RUC and plan constraints |
| GET | `/companies` | UE-S2-03 | solo owned/authorized |
| GET/PATCH | `/companies/{company_id}` | UE-S2-02/03 | object-level auth on every access |
| POST | `/companies/{company_id}/activate` | UE-S2-03 | active context change; do not trust localStorage |
| GET | `/tour/company-demo` | UE-S2-04 | read-only demo explicit markers |

## Billing / subscription

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/plans` | UE-S3-01 | modules/limits/price presentation |
| GET | `/subscription` | UE-S3-02 | current state/renewal/entitlements |
| POST | `/me/subscription/checkout-intents` | UE-S3-04 | server-priced; idempotency key required |
| POST | `/subscription/change-plan` | UE-S3-02/04 | explicit effective-date/proration decision |
| POST | `/subscription/cancel-renewal` | UE-S3-02 | idempotent state transition |
| POST | `/subscription/reactivate` | UE-S3-02 | allowed states only |
| GET/POST/PATCH/DELETE | `/payment-methods...` | UE-S3-03 | only provider tokens; no PAN/CVV storage |
| GET | `/me/payments` | UE-S3-04 | authenticated, account-scoped history |
| POST | `/webhooks/payments/{provider}` | UE-S3-04/PROD-11 | signed provider event; dedupe + replay-safe |

## Finanzas e indicadores

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/companies/{company_id}/financial-schema` | UE-S4-01 | dynamic concepts for cluster/company |
| GET/POST | `/companies/{company_id}/financial-records` | UE-S4-02 | period/version filters; drafts |
| GET/PATCH | `/companies/{company_id}/financial-records/{record_id}` | UE-S4-02 | draft-only mutation rule |
| POST | `/companies/{company_id}/financial-records/{record_id}/confirm` | UE-S4-03 | atomic validation/version transition |
| GET | `/companies/{company_id}/financial-records/compare` | UE-S4-03 | explicit periods |
| GET | `/companies/{company_id}/indicators` | UE-S4-05 | period + availability reason |
| GET | `/companies/{company_id}/indicators/{indicator_id}` | UE-S4-05/06 | interpretation/history/benchmark |
| GET | `/companies/{company_id}/financial-record-comparison?record_a_id=&record_b_id=` | UE-S4-06 | owned confirmed periods, saved results, applicable dated benchmark and interpolated percentile |
| GET | `/companies/{company_id}/financial-indicator-history?limit=12` | UE-S4-06 | owned confirmed history, capped at 24 periods; returns immutable saved results |
| GET | `/companies/{company_id}/dashboard` | UE-S4-07 | aggregate read optimized for screen |

## Tax / notifications

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/companies/{company_id}/obligations` | UE-S4-09 | period/status filters |
| GET | `/companies/{company_id}/obligations/{id}` | UE-S4-09 | rule/norm provenance |
| POST | `/companies/{company_id}/obligations/{id}/complete` | UE-S4-09 | not an SRI validation; audit |
| PUT/DELETE | `/companies/{company_id}/obligations/{id}/reminder` | UE-S4-10 | preference + time validation |
| GET/PATCH | `/notifications...` | UE-S4-10 | recipient scoped; mark read |

## Diagnóstico / simulaciones

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/companies/{company_id}/diagnosis` | UE-S5-01 | evidence/version/provenance + advisory disclaimer |
| GET | `/simulation-scenarios` | UE-S5-02 | authenticated Empresa + SIMULADOR entitlement; only derived-published scenarios |
| GET | `/simulation-scenarios/{id}` | UE-S5-02 | same access; active variables and result validation metadata; formulas are never exposed |
| POST | `/companies/{company_id}/simulations` | UE-S5-03 | Empresa owner + CSRF + SIMULADOR + monthly quota; validated numeric inputs; bounded AST; atomic immutable snapshots; baseline `NOT_CONFIGURED` |
| GET | `/companies/{company_id}/simulations/{id}` | UE-S5-03 | Empresa owner + SIMULADOR; immutable input/result/formula provenance; historical snapshot survives source edits |
| GET | `/companies/{company_id}/exports/{kind}` | UE-S5-04 | authorization + generation policy |

## Marketplace — empresa

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| GET | `/marketplace/professionals` | UE-S6-01 | approved + visible only; pagination/filter whitelist |
| GET | `/marketplace/professionals/{id}` | UE-S6-02 | public-safe projection only |
| GET | `/marketplace/professionals/{id}/availability` | UE-S6-02 | timezone explicit |
| POST | `/marketplace/professionals/{id}/requests` | UE-S6-03 | active company from session; current server quote; exact slot revalidation; 10-minute hold; `Idempotency-Key` |
| POST | `/marketplace/requests/{id}/checkout-intents` | UE-S6-04 | active company from session; amount from saved quote; `Idempotency-Key`; SAFE_MOCK local/test only |
| GET | `/marketplace/requests/{id}/payment-status` | UE-S6-04 | own company only; server hold status and payment/fee snapshots |
| POST | `/me/mock-marketplace-payments/{payment_id}/events` | UE-S6-04 | CSRF + owner; local/test simulation through signed/deduplicated webhook path |
| GET | `/marketplace/requests?page=&page_size=&estado=` | UE-S6-05 | active company from session; state whitelist; read-only; latest payment/rejection; contact and appointment withheld before release |
| GET | `/marketplace/requests/{id}` | UE-S6-05 | own company only (foreign IDs return 404); appointment and contact projection gated by D48 |
| POST | `/companies/{company_id}/service-requests/{id}/reviews` | UE-S6-06 | only completed, one active review |

## Colaborador

| Método | Path candidato | Fase | Notas mínimas |
|---|---|---|---|
| POST | `/professional-applications` | COL-S6-01 | public but rate-limited, safe file references |
| GET/PATCH | `/collaborator/profile` | COL-S2-03 | approved collaborator only |
| GET/POST/PATCH/DELETE | `/collaborator/specialties...` | COL-S2-04 | duplicates/credential policy |
| GET/POST/PATCH/DELETE | `/collaborator/services...` | COL-S6-05 | own only, money Decimal |
| GET/POST/PATCH/DELETE | `/collaborator/availability...` | COL-S6-06 | exclusion overlap + timezone |
| GET | `/api/v1/collaborators/me/requests` | COL-S6-07 | own requests, bounded pagination, contact/appointment redacted until release |
| GET | `/api/v1/collaborators/me/requests/{request_id}` | COL-S6-07 | own visible request only; foreign/hidden IDs return generic 404 |
| POST | `/api/v1/collaborators/me/requests/{request_id}/accept` | COL-S6-08 | `ENVIADA` only; lock + UTC slot recheck + one confirmed appointment + contact release in one transaction |
| POST | `/api/v1/collaborators/me/requests/{request_id}/reject` | COL-S6-08 | normalized 10–500 char reason; atomic SAFE_MOCK refund when eligible; real provider remains gated by D06 |
| GET | `/api/v1/collaborators/me/appointments` | COL-S6-08 | own only |
| GET | `/api/v1/collaborators/me/notification-preferences` | COL-S6-09 | authenticated own collaborator; server defaults |
| PATCH | `/api/v1/collaborators/me/notification-preferences/{category}` | COL-S6-09 | CSRF; strict partial preference update; D03 |
| GET | `/api/v1/collaborators/me/notifications?limit=50` | COL-S6-09 | private inbox; limit 1-100; own rows only |
| PATCH | `/api/v1/collaborators/me/notifications/{id}/read` | COL-S6-09 | CSRF; own notification only; foreign ID returns 404 |
| GET | `/collaborator/dashboard` | COL-S6-10 | aggregated, no other collaborator data |

## Admin

Admin paths require role/permission **and** server-side object validation. High-impact actions should use step-up/MFA where policy D13 resolves it.

- `/admin/users`, `/admin/companies`, `/admin/collaborators`
- `/admin/professional-applications/{id}/approve|reject`
- `/admin/plans`, `/admin/modules`, `/admin/limits`, `/admin/permissions`
- `/admin/legal-norms`, `/admin/tax-obligations`, `/admin/tax-rules`, `/admin/normative-parameters`
- `/admin/financial-concepts`, `/admin/indicators`, `/admin/benchmarks`
- `/admin/simulation-scenarios`, `/admin/diagnostic-rules`
- `/admin/tutorials` — catalog + CRUD against `video_tutorial`; ADMIN_ACCESS for reads, step-up + CSRF and audit for writes.
- Admin communications/templates remain read-only under D04; no persistence, rendering, publication or sending endpoints in this phase.
- `/admin/incidents`, `/admin/audit`, `/admin/security-alerts` according to D05
- `/admin/metrics`

## Endpoints operacionales no públicos

- `/health/live` — process alive, no dependency leak.
- `/health/ready` — dependency readiness, protected from sensitive details.
- `/metrics` — internal/protected if enabled.

## Contrato que cada fase debe documentar antes de implementar

Para cada endpoint final registrar: method/path, authn, permission, object ownership, plan entitlement, request schema, response schema, field projection, pagination/filtering, state preconditions, idempotency, transaction boundary, stable errors, audit event, rate limit class y browser consumer.
