# PROD-02 — Matriz de autorización

## Reglas por perfil

| Perfil | Sesión | Recursos permitidos | Límites que se prueban |
|---|---|---|---|
| Anónimo | No | Rutas públicas de información, registro, login, callbacks firmados y emisión de CSRF | Las rutas privadas responden `401 UNAUTHENTICATED`; las rutas de escritura protegidas exigen CSRF además de sesión. |
| EMPRESA | Sí | Empresas propias, finanzas y obligaciones propias, solicitudes y operaciones iniciadas por la empresa | ID de otra empresa oculto como `404`; no accede a superficies exclusivas de Colaborador o Admin. |
| COLABORADOR | Sí | Su perfil, servicios, disponibilidad, solicitudes, citas y preferencias | ID de otro colaborador/solicitud oculto como `404`; no accede a recursos de Empresa ni Admin. El perfil no aprobado queda bloqueado. |
| ADMIN | Sí, con MFA | Funciones cubiertas por permisos activos de rol | Los permisos se leen de DB por solicitud. Los cambios sensibles requieren CSRF y step-up TOTP; quitar permiso o desactivar MFA tiene efecto inmediato. |

## Cobertura de rutas Admin

`tests/integration/api/test_admin_authorization.py::test_admin_read_matrix_rejects_anonymous_and_non_admin_roles` recorre las 18 lecturas Admin del router: métricas, catálogos, auditoría, alertas, tutoriales, planes, permisos, postulaciones, gestión y solicitudes de eliminación (PROD-13). Comprueba `401` para anónimo y `403 ADMIN_REQUIRED` para EMPRESA y COLABORADOR, incluidos IDs de tutorial, postulación y archivo.

Las rutas Admin con escritura verifican además step-up y CSRF en sus suites de dominio. `test_admin_authorization.py` cubre MFA obligatorio, refresco de permisos DB por solicitud, TOTP replay/lockout y la prohibición de retirar MFA por la API general.

## Cobertura BOLA/IDOR por recurso

| Recurso/ID | Pruebas de ownership/visibilidad |
|---|---|
| Empresa, borrador y registro financiero, obligaciones, exportación y simulación | `test_company_management.py`, `test_company_dashboard.py`, `test_financial_drafts.py`, `test_financial_confirmation.py`, `test_financial_comparisons.py`, `test_obligation_applicability.py`, `test_obligation_generation.py`, `test_company_exports.py`, `test_simulations.py` |
| Servicios, disponibilidad, solicitudes y respuestas de Colaborador | `test_collaborator_services.py`, `test_collaborator_availability.py`, `test_collaborator_requests.py`, `test_collaborator_responses.py`, `test_marketplace_company_requests.py` |
| Perfil público, reserva, pago y reseña de marketplace | `test_marketplace_profiles.py`, `test_marketplace_reservations.py`, `test_marketplace_payments.py`, `test_marketplace_company_reviews.py`, `test_marketplace_search.py` |
| Método de pago propio | `test_payment_methods.py` |
| Gestión Admin, postulaciones/archivos, planes y catálogos normativos/de simulación | `test_admin_user_management.py`, `test_admin_applications.py`, `test_admin_plans.py`, `test_admin_normative.py`, `test_admin_financial_catalog.py`, `test_admin_simulation_catalog.py`, `test_admin_operations_audit.py` |

## Campos y propiedades protegidos

Los schemas de escritura rechazan campos administrados por servidor o ajenos al caso de uso: registro de Empresa, drafts financieros, simulaciones, checkout y precios, métodos/tokenización de pago, postulaciones, solicitudes de Colaborador, notificaciones, tutoriales Admin y catálogos Admin. Casos representativos: `test_company_registration.py`, `test_financial_drafts.py`, `test_simulations.py`, `test_subscription_checkout.py`, `test_payment_methods.py`, `test_professional_applications.py`, `test_collaborator_notifications.py`, `test_admin_tutorials.py` y `test_admin_simulation_catalog.py`.

## Resultado de validación

La matriz consolidada no sustituye los tests transaccionales de cada dominio. Se apoya en esas pruebas para las combinaciones ID/propiedad y añade una pasada común sobre cada lectura Admin para cerrar cobertura cross-role. La ejecución completa queda registrada en `CURRENT_STATE.md`.

## Solicitudes de eliminación de cuenta (PROD-13 / D11)

| Ruta | Quién | Reglas probadas |
|---|---|---|
| `GET/POST /api/v1/account/deletion-request`, `POST .../cancel` | EMPRESA y COLABORADOR titulares | `401` anónimo; CSRF obligatorio en escrituras; ADMIN recibe `403 DELETION_REQUEST_ROLE_FORBIDDEN`; payload con `estado`/`usuario_id` extra se rechaza (`422`); solo se opera sobre la cuenta de la sesión, sin ID en la ruta. |
| `GET /api/v1/admin/deletion-requests` | ADMIN con MFA | Incluida en la matriz de lecturas Admin (`401`/`403 ADMIN_REQUIRED`); paginación acotada a 100. |
| `POST /api/v1/admin/deletion-requests/{id}/resolve` | ADMIN con step-up | Sin step-up `403`; CSRF; nota obligatoria; ID inexistente `404`; solicitud ya resuelta `409`. `tests/integration/api/test_account_deletion_requests.py`. |
