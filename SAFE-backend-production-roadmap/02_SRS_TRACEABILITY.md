# Trazabilidad SRS → roadmap

Este archivo impide que una fase se implemente solo porque existe una pantalla. El agente debe poder rastrear cada cambio a requerimientos, UI existente o una necesidad transversal de producción.

## Epics

| Epic | Dominio | RF |
|---|---|---|
| E1 | Identidad y acceso | RF-01..RF-04 |
| E2 | Usuarios, empresas y perfiles | RF-05, RF-06, RF-07, RF-21, RF-25 |
| E3 | Planes y suscripciones | RF-08, RF-09 |
| E4 | Finanzas e indicadores | RF-10, RF-11, RF-12 |
| E5 | Obligaciones y notificaciones | RF-13, RF-14 |
| E6 | Diagnóstico y simulación | RF-15, RF-16 |
| E7 | Marketplace y citas | RF-17..RF-20, RF-22, RF-23 |
| E8 | Configuración/administración | RF-24, RF-26..RF-30 |

## Requerimientos no funcionales como gates

- RNF-01/02: rendimiento y capacidad → `PROD-07`, `PROD-08`.
- RNF-03: disponibilidad → `PROD-13`, `PROD-16`.
- RNF-04: integridad/backup → `BOOT-03`, `PROD-12`, `PROD-13`.
- RNF-05: exactitud → fases financieras/tributarias/simulaciones + golden tests.
- RNF-07: manejo de errores → `BOOT-04`, todos los endpoints.
- RNF-08/09: credenciales, sesiones, control de acceso → Sprint 1 + `PROD-02/03/18`.
- RNF-11: Ecuador, USD, America/Guayaquil → configuración global y tests.
- RNF-12: modularidad/configuración → arquitectura + Admin.
- RNF-13: trazabilidad → `BOOT-07`, Admin y production.
- RNF-14: privacidad → cuenta, export/delete, retención.
- RNF-15: recomendaciones orientativas → diagnóstico/simulación.
- RNF-16: tolerancia a fallos externos → pagos/email/outbox.
- RNF-17: accesibilidad → browser QA regresiva; el backend no debe romper semántica/errores accesibles del front.

## Regla

Si una pantalla del frontend contradice al SRS o al modelo de datos, **no asumir**. Registrar el conflicto en `CURRENT_STATE.md`, consultar `04_DATABASE_RECONCILIATION.md` y preguntar al usuario antes de consolidar el contrato.
