# Skills y tooling para agentes

## Superpowers

El roadmap está diseñado para trabajar con:
- `using-superpowers`
- `brainstorming` cuando aparezca una decisión arquitectónica nueva
- `writing-plans` para ampliar/reformular una fase
- `test-driven-development`
- `systematic-debugging`
- `verification-before-completion`
- `executing-plans` o `subagent-driven-development`

## awesome-codex-skills

El catálogo revisado no contiene actualmente un skill dedicado específicamente a FastAPI/PostgreSQL. Los más útiles para este proyecto son:

### `webapp-testing`
Úsalo para QA automatizado de la app local. El roadmap prioriza Chrome DevTools MCP y permite Playwright headless como fallback.

Instalación Codex:
```bash
python3 ~/.codex/skills/.system/skill-installer/scripts/install-skill-from-github.py   --repo ComposioHQ/awesome-codex-skills --path webapp-testing
```

### `codebase-migrate`
Útil para la mudanza inicial a `frontend/`, migración progresiva de mocks y cambios multiarchivo por batches. Mantener transformaciones revisables y regresión completa al final de cada batch.

```bash
python3 ~/.codex/skills/.system/skill-installer/scripts/install-skill-from-github.py   --repo ComposioHQ/awesome-codex-skills --path codebase-migrate
```

### `codebase-recon`
Está listado por awesome-codex-skills y sirve para entender hotspots/historia si el repo real contiene `.git`.

### `brooks-lint`
Está listado por awesome-codex-skills y puede utilizarse como auditoría de arquitectura/test quality antes de release.

## Chrome DevTools MCP

Preferido para browser QA porque permite inspeccionar DOM/accesibilidad, consola y network. No usar automatización de navegador como sustituto de tests por consola; es un gate adicional.

## Regla de instalación

Un agente no debe perder tiempo instalando tools externos si el entorno no tiene red o si no son necesarios para la fase. Debe documentar la limitación y continuar con los gates equivalentes disponibles, salvo que la herramienta sea requisito explícito de esa fase.
