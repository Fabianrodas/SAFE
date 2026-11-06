# Roadmap pendiente

Las fases anteriores a PROD-12 se consideran entregadas por el agente. PROD-11 se excluyó por decisión D06: SAFE no cobrará ni moverá dinero. El detalle histórico y la evidencia por fase permanecen en `CURRENT_STATE.md` y en `plans/`.

Quedan nueve fases en el mapa original. PROD-14 está diferida por la decisión de no configurar CI todavía; las demás siguen pendientes o en curso. Ningún trabajo pendiente autoriza contratar servicios ni habilitar cobros.

## Fases pendientes

78. **PROD-12 — Backups, restore y PITR** — En curso. Ya pasó el ensayo con una base sintética local. Falta repetirlo con `safe_test` usando un rol dedicado con permisos de lectura, y demostrar PITR en la plataforma que finalmente se elija antes de declarar capacidad productiva.
79. **PROD-13 — Privacidad, exportación y retención** — Inventario iniciado. La exportación existente solo cubre datos de una empresa propia; el borrado actual no está conectado al backend. D11 requiere una política de negocio/legal antes de retención y borrado irreversible.
80. **PROD-14 — CI/CD y quality gates** — Diferida por D62. No configurar CI hasta que el usuario lo autorice; conservar verificaciones locales.
81. **PROD-15 — Contenedores, proxy, HTTPS y runtime** — Pendiente. El cierre productivo depende de definir hosting, dominio/orígenes y topología de proxies confiables (D21/D61). Preparación local sin servicios pagos sí puede avanzar.
82. **PROD-16 — Recuperación y fallos externos** — Pendiente tras PROD-12/15. Hacer ensayos locales de base de datos y correo; excluir escenarios de cobro/pagos por D06.
83. **PROD-17 — E2E de navegador multi-perfil** — Pendiente tras PROD-15; recorrer flujos principales en entorno local controlado.
84. **PROD-18 — Verificación adversarial de seguridad** — Pendiente tras PROD-15; completar la matriz de autorización, abuso y límites.
85. **PROD-19 — Integridad y reconciliación de datos** — Pendiente tras PROD-12. Auditar solicitudes, citas, resultados y versiones. La conciliación de pagos/suscripciones queda fuera por D06; preservar cualquier historial simulado como dato de prueba.
86. **PROD-20 — Release candidate y aceptación** — Pendiente tras PROD-16 a PROD-19, QA manual acumulada y checklist productivo. No declarar producción lista sin evidencias reales del entorno elegido.

## Pendientes transversales

- **QA manual acumulada:** varias fases entregadas por el agente aún no tienen una sesión de aceptación manual del usuario; `STATUS_BOARD.md` identifica los cierres técnicos y bloqueos actuales. La autorización previa para continuar no se cuenta como QA ejecutada.
- **Decisiones antes de producción:** D07 (proveedor de correo), D11 (retención/borrado), D21 (dominio/orígenes) y topología de hosting/proxy. No asumir proveedores, costos ni plazos legales.
- **Cobros:** D06 está cerrado fuera de alcance. No reabrir checkout, proveedor, reembolsos ni conciliación de cobros sin una nueva instrucción explícita.
