# Matriz de pruebas de seguridad

Esta matriz complementa, no reemplaza, las fases. Se ejecuta incrementalmente y completa en `PROD-18`.

| Riesgo | Prueba mínima automatizada | Browser/manual | Fases |
|---|---|---|---|
| BOLA/IDOR empresa | usuario A intenta UUID empresa B en GET/PATCH/acciones | modificar URL/request en DevTools | UE-S2+, PROD-02/18 |
| BOLA colaborador | colaborador A intenta solicitud/cita B | deep-link ajeno | COL-S6-07/08 |
| Broken auth | sesión inválida, expirada, revocada; login brute-force class | cookie clear/replay | UE-S1, PROD-03/18 |
| Privilege escalation | Empresa llama Admin/Colaborador y viceversa | navegar URL admin manualmente | todos perfiles, PROD-02 |
| Mass assignment | enviar owner_id, role_id, price, commission, state, approved_at extras | editar payload | todos mutators |
| CSRF | mutación cross-site sin token/origin policy cuando cookies credentialed | request crafted | BOOT-06, PROD-03 |
| CORS | origen no permitido con credentials | DevTools/network | BOOT-06, PROD-03 |
| Session fixation/replay | rotate/revoke semantics; token hash only DB | relogin/logout/reload | UE-S1-04 |
| Password/token leakage | logs/responses never expose hashes/tokens | console/network review | UE-S1, PROD-06 |
| Injection | SQL params, search/filter, formula grammar rejects code | payload adversarial | BOOT+, UE-S4-04, PROD-18 |
| XSS stored/reflected | professional bio/review/tutorial/admin copy sanitized/encoded as appropriate | payload + render | marketplace/admin |
| File upload abuse | MIME sniff, extension mismatch, size, path, malware/quarantine policy | upload invalid samples | COL-S6-01, PROD-04 |
| SSRF | storage/import/provider URLs not arbitrary fetch destinations | crafted URL if feature exists | PROD-04/18 |
| Payment replay | duplicate webhook/idempotency key does not double activate/charge | replay request | UE-S3-04, UE-S6-04, PROD-11 |
| Race slot booking | two concurrent accepts/reservations cannot create overlap | parallel requests | UE-S6/COL-S6-08 |
| Resource exhaustion | page_size limits, body/upload caps, expensive simulations rate-controlled | oversized requests | PROD-03/08/18 |
| Sensitive data exposure | projections exclude financial/private/contact until allowed | inspect responses | all list/detail APIs |
| Audit tampering | audit/log immutable through app paths | admin attempt | BOOT-07, ADM-S6-10 |
| Formula execution | `__import__`, attribute access, huge expressions, unknown funcs rejected | N/A | UE-S4-04 |
| Open redirect/email abuse | reset/verify links from trusted base, no user-controlled redirect | crafted params | UE-S1 |
| Security headers | HSTS at prod proxy, CSP/frame/referrer/content type policy as decided | inspect headers | PROD-03/15 |

## Regla

Toda vulnerabilidad reproducible encontrada durante desarrollo exige:
1. test que la reproduzca;
2. fix mínimo en boundary correcto;
3. suite focal + completa;
4. verificar que el fix no dependa del frontend para seguridad;
5. registrar severidad/evidencia sin secretos.
