# Mapa de fases

Total estimado: **86 fases**. La cantidad no es arbitraria: cada fase busca un entregable que pueda probarse, revisarse y rechazarse/aceptarse sin mezclar subsistemas grandes.

## Distribución

- Foundation/boot: 8
- Usuario Empresa: 34
- Colaborador: 12
- Administrador: 12
- Producción/cross-cutting: 20

## Orden

1. `BOOT-00` — Separar repo en frontend/ y preparar roadmap
2. `BOOT-01` — Reconnaissance y baseline reproducible
3. `BOOT-02` — Bootstrap FastAPI y configuración tipada
4. `BOOT-03` — PostgreSQL, SQLAlchemy y Alembic baseline
5. `BOOT-04` — API conventions, errors, request IDs y logging
6. `BOOT-05` — Testing infrastructure frontend/backend
7. `BOOT-06` — CORS, cookies, CSRF skeleton y security middleware
8. `BOOT-07` — Auditoría transversal y domain events base
9. `UE-S1-01` — Información pública dinámica y documentos legales
10. `UE-S1-02` — Registro de cuenta Empresa + aceptación legal
11. `UE-S1-03` — Verificación de correo y lifecycle de tokens
12. `UE-S1-04` — Login, sesión opaca, /auth/me y logout
13. `UE-S1-05` — Password reset, cuenta, preferencias y MFA
14. `UE-S2-01` — Catálogos empresariales y RUC validation
15. `UE-S2-02` — Registro guiado de empresa
16. `UE-S2-03` — Gestión multiempresa y empresa activa
17. `UE-S2-04` — Modo Tour sin empresa
18. `UE-S3-01` — Planes, módulos, límites y entitlements
19. `UE-S3-02` — Suscripción state machine y trial
20. `UE-S3-03` — Métodos de pago tokenizados + gateway mock
21. `UE-S3-04` — Pago de suscripción, idempotencia y webhook contract
22. `UE-S3-05` — Tutoriales para Usuario Empresa
23. `UE-S4-01` — Financial input schema y conceptos configurables
24. `UE-S4-02` — Borradores financieros por periodo
25. `UE-S4-03` — Cuadre, confirmación y versionamiento financiero
26. `UE-S4-04` — Parser seguro de fórmulas y AST
27. `UE-S4-05` — Cálculo y persistencia de indicadores
28. `UE-S4-06` — Benchmarks, percentiles y comparación histórica
29. `UE-S4-07` — Dashboard agregado de Empresa
30. `UE-S4-08` — Catálogo normativo, obligaciones y reglas
31. `UE-S4-09` — Generación/calendario/cumplimiento de obligaciones
32. `UE-S4-10` — Notificaciones y recordatorios tributarios
33. `UE-S5-01` — Diagnóstico empresarial trazable
34. `UE-S5-02` — Catálogo/publicación de escenarios
35. `UE-S5-03` — Ejecución y persistencia de simulaciones
36. `UE-S5-04` — Exportaciones de finanzas/diagnóstico/simulación
37. `UE-S6-01` — Búsqueda paginada de profesionales
38. `UE-S6-02` — Perfil, servicios, reseñas y disponibilidad
39. `UE-S6-03` — Crear intención de reserva y validar slot
40. `UE-S6-04` — Pago marketplace, comisión y trazabilidad
41. `UE-S6-05` — Seguimiento de solicitud y cita para Empresa
42. `UE-S6-06` — Reseña post-servicio
43. `COL-S6-01` — Postulación pública y uploads seguros
44. `COL-S6-02` — Lifecycle de postulación y activación de cuenta
45. `COL-S2-03` — Perfil profesional base
46. `COL-S2-04` — Especialidades y credenciales
47. `COL-S6-05` — Servicios profesionales
48. `COL-S6-06` — Disponibilidad y exclusión de solapamientos
49. `COL-S6-07` — Solicitudes pendientes y detalle seguro
50. `COL-S6-08` — Aceptar/rechazar y crear cita atómicamente
51. `COL-S6-09` — Preferencias y notificaciones colaborador
52. `COL-S6-10` — Dashboard y métricas de rendimiento
53. `COL-S3-11` — Tutoriales y configuración colaborador
54. `COL-S6-12` — Perfil público final y privacy review
55. `ADM-S2-01` — Admin authorization y step-up security
56. `ADM-S2-02` — Gestión de usuarios y empresas
57. `ADM-S6-03` — Revisión y aprobación de postulaciones
58. `ADM-S6-04` — Gestión de colaboradores
59. `ADM-S3-05` — Planes, módulos, límites y permisos
60. `ADM-S4-06` — Normativa, obligaciones y parámetros
61. `ADM-S4-07` — Indicadores, benchmarks y conceptos
62. `ADM-S5-08` — Escenarios y reglas de diagnóstico
63. `ADM-S6-09` — Tutoriales, comunicaciones y plantillas
64. `ADM-S6-10` — Incidencias, auditoría y security alerts
65. `ADM-S6-11` — Métricas administrativas agregadas
66. `ADM-S6-12` — Configuración y operación admin final
67. `PROD-01` — Cliente OpenAPI y retiro progresivo de mocks
68. `PROD-02` — Matriz de autorización completa
69. `PROD-03` — Rate limits, abuse controls, CORS/CSRF/headers
70. `PROD-04` — Pipeline de archivos seguro
71. `PROD-05` — Secrets y supply-chain security
72. `PROD-06` — Observabilidad: logs, metrics, traces, alerts
73. `PROD-07` — Query/index performance pass
74. `PROD-08` — Load/capacity tests contra RNF-01/02
75. `PROD-09` — Scheduler, worker y transactional outbox
76. `PROD-10` — Email reliability y templates
77. `PROD-11` — N/A por D06: usuario no autoriza cobros ni proveedor de pagos
78. `PROD-12` — Backups, restore y PITR
79. `PROD-13` — Privacidad, export/delete y retención
80. `PROD-14` — CI/CD y quality gates
81. `PROD-15` — Container, reverse proxy, HTTPS y runtime hardening
82. `PROD-16` — Disaster recovery y external outage drills
83. `PROD-17` — Browser E2E multi-perfil completo
84. `PROD-18` — Adversarial security verification
85. `PROD-19` — Data integrity and reconciliation audit
86. `PROD-20` — Release candidate, user acceptance y production checklist
