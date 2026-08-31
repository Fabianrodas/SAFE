# Plantilla de handoff entre chats/agentes

Copiar/actualizar este bloque en `CURRENT_STATE.md` al cerrar cada fase o antes de cambiar de agente.

```markdown
## Handoff — <fecha/hora>

### Repo
- branch:
- HEAD commit:
- git status:

### Fase
- active phase ID:
- status: PENDING | IN_PROGRESS | BLOCKED_DECISION | WAITING_USER_QA | QA_APPROVED | DONE
- plan path:
- prompt path:
- dependencies confirmed:

### Qué quedó implementado
- ...

### Contratos creados/modificados
- endpoints:
- Pydantic/OpenAPI:
- frontend client/hooks:
- DB migrations:

### Tests ejecutados exactamente
- command → result
- command → result

### Browser QA
- Chrome DevTools MCP available: yes/no
- routes tested:
- console findings:
- network findings:
- screenshots/notes if applicable:

### User QA
- requested steps:
- user result:

### Decisiones
- resolved:
- still open:

### Known issues / risks
- ...

### Próxima acción exacta
- ...
```

## Regla para agente receptor

No confiar ciegamente en el handoff. Validar `git status`, `git log`, archivos citados y al menos baseline mínimo antes de editar.
