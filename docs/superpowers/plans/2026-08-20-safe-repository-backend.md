# SAFE Repository and Backend Documentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the existing SAFE React application intact into `frontend/` and create a code-derived, implementation-ready documentation set for the future backend.

**Architecture:** The repository becomes a two-part layout with an unchanged Vite frontend and a documentation-only backend. The backend design is a modular monolith whose API contract follows existing screens and use cases; mocks remain in place until later vertical migrations replace them through a generated API client.

**Tech Stack:** React 18, TypeScript 5.6, Vite 5, Python (planned), FastAPI (planned), Pydantic 2 (planned), SQLAlchemy 2 (planned), Alembic (planned), PostgreSQL (planned), Markdown.

**Spec:** `docs/superpowers/specs/2026-08-20-safe-repository-backend-design.md`

## Global Constraints

- Do not implement backend code or create backend files other than Markdown.
- Do not add Python dependencies, endpoints, database configuration, migrations, containers, environment files, or backend tests.
- Preserve all current frontend behavior, routes, styling, assets, mocks, calculations, and configuration.
- Do not refactor frontend code or remove mocks.
- Move the existing root `.gitignore` unchanged to `frontend/.gitignore`; create a separate repository-wide `.gitignore` at the root.
- Derive documentation from current frontend code; record contradictions instead of resolving unsupported product decisions.
- Do not commit or push any change.
- Run installation and build commands from `frontend/` after the move.

---

### Task 1: Relocate the frontend without changing it

**Files:**
- Move: `.gitignore` → `frontend/.gitignore`
- Move: `src/` → `frontend/src/`
- Move: `public/` → `frontend/public/`
- Move: `favicon.ico` → `frontend/favicon.ico`
- Move: `index.html` → `frontend/index.html`
- Move: `package.json` → `frontend/package.json`
- Move: `package-lock.json` → `frontend/package-lock.json`
- Move: `tsconfig.json` → `frontend/tsconfig.json`
- Move: `vite.config.ts` → `frontend/vite.config.ts`

**Interfaces:**
- Consumes: the clean standalone Vite application at the repository root.
- Produces: the same Vite application rooted at `frontend/`, with its existing ignore rules unchanged.

- [ ] **Step 1: Record the pre-move tracked inventory**

Run:

```powershell
git status --short --branch
git ls-files src public | Measure-Object -Line
git hash-object .gitignore
```

Expected: clean `main...origin/main`; 241 tracked files under `src/` and `public/`; retain the reported `.gitignore` hash for comparison.

- [ ] **Step 2: Create the destination and move tracked content with Git**

Run from the repository root:

```powershell
New-Item -ItemType Directory -Path frontend
git mv .gitignore frontend/.gitignore
git mv src frontend/src
git mv public frontend/public
git mv favicon.ico frontend/favicon.ico
git mv index.html frontend/index.html
git mv package.json frontend/package.json
git mv package-lock.json frontend/package-lock.json
git mv tsconfig.json frontend/tsconfig.json
git mv vite.config.ts frontend/vite.config.ts
```

Expected: every command succeeds and no source file is edited.

The baseline build created ignored frontend artifacts at the old root. Resolve and verify that each existing source path is inside the repository root, then move `node_modules/`, `dist/`, and `tsconfig.tsbuildinfo` into `frontend/` when present. These are generated, untracked artifacts; do not add them to Git.

- [ ] **Step 3: Verify the move before writing documentation**

Run:

```powershell
git hash-object frontend/.gitignore
git ls-files frontend/src frontend/public | Measure-Object -Line
Test-Path frontend/src/main.tsx
Test-Path frontend/public/auth/login-panel.webp
Test-Path frontend/node_modules
Test-Path frontend/dist/index.html
```

Expected: the `.gitignore` hash matches Step 1; 241 tracked source/public files; all path checks return `True` after the successful baseline install/build.

- [ ] **Step 4: Inspect rename status without committing**

Run:

```powershell
git status --short
git diff --cached --summary
```

Expected: Git reports moves/deletions/additions consistent with relocation; no commit is created.

---

### Task 2: Establish root repository metadata and backend entry point

**Files:**
- Create: `.gitignore`
- Modify: `README.md`
- Create: `backend/README.md`

**Interfaces:**
- Consumes: the new `frontend/` location and the approved backend stack.
- Produces: truthful repository instructions and a navigation entry point for backend documentation.

- [ ] **Step 1: Create the repository-wide `.gitignore`**

Create the root file with these exact rule families:

```gitignore
# Editors and operating systems
.vscode/
.idea/
.DS_Store
Thumbs.db

# Logs
*.log

# Local environment and secrets
.env
.env.*
!.env.example

# Python caches and virtual environments
__pycache__/
*.py[cod]
.venv/
.pytest_cache/
.mypy_cache/
.ruff_cache/

# Coverage
.coverage
coverage.xml
htmlcov/
```

Do not duplicate or alter `frontend/.gitignore`.

- [ ] **Step 2: Rewrite the root README**

Include sections `SAFE`, `Estructura`, `Frontend`, `Backend`, and `Estado actual`. State React/TypeScript/Vite commands exactly as:

```bash
cd frontend
npm install
npm run dev
npm run build
```

State explicitly that the backend is not implemented and that `backend/` contains only its design documentation. List the planned Python/FastAPI/Pydantic 2/SQLAlchemy 2/Alembic/PostgreSQL stack.

- [ ] **Step 3: Create `backend/README.md`**

Include `Estado actual`, `Objetivo`, `Stack previsto`, `Arquitectura`, `Módulos`, `Principios`, `Documentación`, and `Qué no existe todavía`. Link to `ARCHITECTURE.md`, `API_CONTRACT.md`, and `IMPLEMENTATION_PLAN.md`. State that frontend screens define UX needs while backend rules become authoritative.

- [ ] **Step 4: Validate truthful status**

Run:

```powershell
rg -n "no está implementado|datos mock|npm run build|FastAPI|PostgreSQL" README.md backend/README.md
```

Expected: both documents distinguish current frontend capability from planned backend capability.

---

### Task 3: Write the backend architecture and migration inventories

**Files:**
- Create: `backend/ARCHITECTURE.md`
- Read for evidence: `frontend/src/App.tsx`
- Read for evidence: `frontend/src/auth/AuthContext.tsx`
- Read for evidence: `frontend/src/portal/PortalDataContext.tsx`
- Read for evidence: `frontend/src/portal/admin/data/AdminDataContext.tsx`
- Read for evidence: calculation, catalog, seed, and type files under `frontend/src/portal/`

**Interfaces:**
- Consumes: existing screen/state behavior and approved modular-monolith constraints.
- Produces: architectural rules and path-specific inventories used by the API contract and phased plan.

- [ ] **Step 1: Define architecture and module ownership**

Document `Presentation/API → Application → Domain → Infrastructure`, the planned `app/` tree, and responsibilities for `identity`, `company`, `billing`, `finance`, `tax`, `diagnostics`, `marketplace`, and `notifications`. Explain that admin is a permissioned application surface over owning modules, not a generic table domain.

- [ ] **Step 2: Define cross-cutting policies**

Cover opaque HttpOnly sessions, Argon2id, password recovery, MFA, rate limiting, server authorization, active-company/IDOR checks, Decimal/NUMERIC/rounding, financial versions, controlled formula AST, atomic transactions, adapters, idempotency, API/worker/scheduler evolution, Outbox, audit fields/redaction, and unit/integration/contract/E2E testing.

- [ ] **Step 3: Add the frontend logic migration inventory**

Use one row per real file or cohesive file group with columns `Archivo actual`, `Responsabilidad actual`, `Módulo futuro`, `Parte que permanece en frontend`, and `Notas de migración`. At minimum cover auth/route guards, `PortalDataContext`, finance/indicator/obligation/simulation/marketplace/collaborator/plan calculations, admin workflows/metrics/export, and presentation-only helpers.

- [ ] **Step 4: Add the mock-data inventory**

Cover `semilla-portal.ts`, collaborator seed, admin `semilla.json`, marketplace and tax catalogs, plan data, company form catalogs, tutorial catalogs, Context state, demo identities, hard-coded clocks, and TypeScript contracts. Explain the progressive replacement path and retain mocks until API parity.

- [ ] **Step 5: Record contradictions and deferred decisions**

Include role names, plan identifiers, marketplace payment/state transitions, financial replacement semantics, tutorial audiences, camelCase/snake_case projections, false operational admin status, contact persistence, and file-upload policies.

- [ ] **Step 6: Validate evidence and forbidden implementation**

Run:

```powershell
rg -n "Frontend logic migration inventory|Mock data migration inventory|AuthContext|PortalDataContext|AdminDataContext|IDOR|Decimal|Outbox" backend/ARCHITECTURE.md
```

Expected: every named concern is present with concrete frontend paths.

---

### Task 4: Write the screen-driven API contract

**Files:**
- Create: `backend/API_CONTRACT.md`
- Read for evidence: `frontend/src/App.tsx`
- Read for evidence: screens, Context methods, types, seeds, and catalogs under `frontend/src/`

**Interfaces:**
- Consumes: architecture/module boundaries and actual frontend routes.
- Produces: `/api/v1` conventions, DTO catalog, and endpoint inventory consumed by the future backend implementation.

- [ ] **Step 1: Define global API conventions**

Document authentication cookies, CSRF posture, request IDs, success payloads, the stable error envelope, HTTP status meanings, pagination metadata, `page/page_size/search/sort`, filtering, ISO-8601 dates, Decimal money serialization, idempotency keys, concurrency/version fields, and OpenAPI-generated TypeScript clients.

- [ ] **Step 2: Define DTOs and frontend type mapping**

Create reusable request/response DTO definitions and map every major frontend concept: auth user, company, finance records/results, indicators/health, obligations, simulations, marketplace professionals/services/availability/reviews/requests/appointments, plans/subscriptions/payments, preferences/legal documents/tutorials/notifications, and admin projections.

- [ ] **Step 3: Document public and identity endpoints**

Cover login/logout/me, registration, recovery/reset, MFA lifecycle, current profile/preferences, legal documents/acceptances, professional applications with file metadata/upload workflow, and contact submission only as a decision-gated contract.

- [ ] **Step 4: Document company portal endpoints**

Cover company list/create/read/update/active context, dashboard aggregate, financial drafts/versions/detail/comparison, indicators/selection/comparison, obligations/reminders/completion, scenarios/simulation execution/history, marketplace discovery/reservation request, subscription/plan/payment methods/history, tutorials, alerts, and notifications.

- [ ] **Step 5: Document collaborator endpoints**

Cover collaborator dashboard, profile, specialties, services, availability, public preview/reviews, service requests, atomic accept/reject, appointments, settings, tutorials, and notifications.

- [ ] **Step 6: Document admin endpoints**

Cover dashboard aggregates, users/applications/status actions, module-owned catalogs and rules, plans/modules/limits, communications/templates, tutorials, incidents, security alerts, logs/audits, platform settings, and admin profile. Avoid exposing a generic arbitrary collection endpoint.

- [ ] **Step 7: Verify every endpoint record is complete**

Run searches for domain headings and required per-endpoint fields:

```powershell
rg -n "METHOD|PATH|Rol permitido|Permiso requerido|Request|Response|Errores principales|Pantalla" backend/API_CONTRACT.md
rg -n "/api/v1/(auth|companies|finance|indicators|obligations|simulations|marketplace|collaborator|notifications|admin)" backend/API_CONTRACT.md
```

Expected: all domains have screen-linked entries; schemas and error conventions are centrally defined and referenced consistently.

---

### Task 5: Write the dependency-ordered backend implementation roadmap

**Files:**
- Create: `backend/IMPLEMENTATION_PLAN.md`
- Read: `backend/ARCHITECTURE.md`
- Read: `backend/API_CONTRACT.md`

**Interfaces:**
- Consumes: architecture, endpoint dependencies, mock inventories, and deferred decisions.
- Produces: an executable future roadmap that does not implement backend code now.

- [ ] **Step 1: Define roadmap rules and phase template**

For every phase include `Objetivo`, `Dependencias`, `Backend work`, `Frontend integration`, `Mocks reemplazados`, `Pruebas`, and `Definition of Done`. Explain vertical replacement and the rule that mocks remain until equivalent API coverage passes tests.

- [ ] **Step 2: Document phases 0–5**

Cover repository preparation, backend foundation, identity, company/active-company authorization, finance/versioning/formulas, and the company dashboard. Tie each phase to concrete frontend files and API areas.

- [ ] **Step 3: Document phases 6–10**

Cover tax, diagnostics/simulations, billing, marketplace, and notifications/jobs. State the product decisions that must close before each affected phase begins.

- [ ] **Step 4: Document phases 11–13**

Cover admin integration, final mock removal, and hardening for IDOR, rate limits, concurrency, payment/webhook idempotency, performance, backups, observability, and E2E tests.

- [ ] **Step 5: Cross-check dependency direction**

Confirm identity precedes company authorization, company and finance precede dashboard, finance precedes diagnostics, billing precedes paid marketplace flows, and notification/job infrastructure follows core transactional flows.

---

### Task 6: Verify the reorganized repository end to end

**Files:**
- Verify: all files under `frontend/`
- Verify: `.gitignore`, `README.md`, and all Markdown under `backend/` and `docs/`

**Interfaces:**
- Consumes: completed relocation and documentation.
- Produces: evidence that the frontend still builds and the backend remains documentation-only.

- [ ] **Step 1: Install frontend dependencies from the new root**

Run:

```powershell
npm install
```

Working directory: `frontend/`. Expected: exit code 0 and lockfile remains valid.

- [ ] **Step 2: Build and typecheck the frontend**

Run:

```powershell
npm run build
```

Working directory: `frontend/`. Expected: `tsc -b` and Vite both exit 0 and `frontend/dist/` is produced. No separate lint/typecheck script exists.

- [ ] **Step 3: Validate package and repository shape**

Run:

```powershell
node -e "JSON.parse(require('fs').readFileSync('frontend/package.json','utf8')); console.log('package.json válido')"
Get-ChildItem -Force
Get-ChildItem -Recurse -File backend
```

Expected: package parsing succeeds; root contains the planned directories/files; every backend file ends in `.md`.

- [ ] **Step 4: Confirm no backend implementation exists**

Run:

```powershell
Get-ChildItem backend -Recurse -File | Where-Object { $_.Extension -ne '.md' }
Get-ChildItem backend -Recurse -File -Include *.py,pyproject.toml,requirements.txt,Dockerfile
```

Expected: both commands return no files.

- [ ] **Step 5: Validate assets, source counts, and documentation consistency**

Run:

```powershell
git ls-files frontend/src frontend/public | Measure-Object -Line
Test-Path frontend/src/assets/safe-logo-light.png
Test-Path frontend/public/auth/login-panel.webp
rg -n "monolito modular|/api/v1|Frontend logic migration inventory|Phase 13|backend.*no está implementado" README.md backend/*.md
```

Expected: 241 tracked frontend source/public files; both assets exist; cross-document concepts are present.

- [ ] **Step 6: Review the final diff**

Run:

```powershell
git diff --check
git diff --cached --check
git status --short
git diff --stat
git diff --cached --stat
git diff --cached --summary
```

Expected: no whitespace errors, no missing frontend assets, documentation-only backend additions, and no commit or push.
