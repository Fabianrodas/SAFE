# PROD-11 — excluida por D06

Por decisión explícita del usuario del 2026-11-06, SAFE no tendrá proveedor externo de pagos ni procesará cobros. Esta fase no debe ejecutarse ni pedir credenciales. `SAFE_MOCK` se conserva solamente como simulación local/test; staging y production deben configurar `SAFE_PAYMENT_PROVIDER=NONE`.

La fila de PROD-11 está marcada N/A en `STATUS_BOARD.md`. El roadmap continúa en PROD-12. Reabrir PROD-11 solo si el usuario cambia expresamente esta decisión.
