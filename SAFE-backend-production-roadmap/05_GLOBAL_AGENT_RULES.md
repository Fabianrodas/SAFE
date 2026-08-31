# Reglas globales del agente

1. **No asumir decisiones de producto.** Si SRS, frontend y DB discrepan y la respuesta cambia datos/UX/contrato, pregunta.
2. Antes de tocar código: `git status --short`, `git status -sb`, `git log -12 --oneline`.
3. Una fase por vez. No “aprovechar” para implementar la siguiente.
4. Baseline primero. Si ya hay tests rotos, no mezclar la reparación con la fase sin autorización.
5. TDD para reglas y bugs: test que falla → implementación mínima → regresión.
6. Cada endpoint con ID debe probar propiedad/autorización (BOLA/IDOR).
7. Frontend es manipulable. Nunca confiar en role guards, botones ocultos, IDs o totals calculados en React.
8. No secretos en repo/frontend/logs.
9. No tokens de auth en localStorage/sessionStorage al finalizar Sprint 1.
10. Cookie de sesión: HttpOnly + Secure en producción + SameSite definido; CSRF en mutaciones si el diseño usa cookies.
11. Password hashing: Argon2id o alternativa aprobada; jamás reversible.
12. Datos monetarios: Decimal/NUMERIC.
13. Tiempo: almacenar UTC/TIMESTAMPTZ; mostrar contexto Ecuador `America/Guayaquil` donde aplique.
14. API externa nunca modifica estado definitivo sin verificar respuesta/webhook/idempotencia.
15. Upload = hostil hasta validación. No confiar en extensión/MIME del navegador.
16. Fórmulas: parser/AST allowlist; nunca `eval`/`exec`.
17. Cada fase termina con tests de lo existente + nuevo, QA de navegador si hay integración visible, commit y STOP.
18. El agente no marca QA de usuario como aprobada.
19. No hacer push salvo instrucción explícita del usuario.
20. No introducir dependencia SaaS/pago sin preguntar; mantener adapter y fallback cuando sea posible.
21. No optimizar sin medición. Crear baseline y demostrar efecto con EXPLAIN/bench/load test.
22. No eliminar mocks hasta que el flujo equivalente tenga backend + contrato + pruebas + QA de usuario.
23. Actualizar `STATUS_BOARD.md` y `CURRENT_STATE.md` en cada checkpoint significativo.
24. Si el chat se compacta, reconstruir desde Git + roadmap, no desde memoria.
