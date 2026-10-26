# PROD-01 OpenAPI Client and Empresa Dashboard Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Keep the user-requested review checkpoint between tasks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate reproducible TypeScript types from SAFE's FastAPI OpenAPI contract, introduce a compatible typed HTTP client, and migrate only Empresa Dashboard and Diagnostic to that client without changing their UX.

**Architecture:** FastAPI remains the source of truth and exports OpenAPI locally through an in-process app configured for tests, without connecting to a database or exposing `/openapi.json` in production. The frontend checks in generated schema/type artifacts and uses `openapi-fetch` behind a focused adapter while `public.ts` remains the domain facade. Only the two existing Empresa GET operations move in this pilot; later domains remain separate PROD-01 work.

**Tech Stack:** FastAPI, Python/pytest, TypeScript, `openapi-typescript`, `openapi-fetch`, Vitest, React Testing Library, Playwright.

## Global Constraints

- FastAPI/OpenAPI is the only source of API types; do not hand-edit generated artifacts.
- The exported schema uses local/test settings and does not open database connections.
- Keep production `/openapi.json` disabled.
- Preserve `credentials: 'include'`, current CSRF behavior for future mutations, empty-response support, and `ApiRequestError` message/code/status semantics.
- Preserve `public.ts` as the facade and migrate only `getCompanyDashboard` and `getCompanyDiagnostic` in this pilot.
- Preserve Tour seed data only when the server confirms `is_demo` and `read_only`; real company failures must never fall back to seeds.
- Do not change existing JSON wire behavior or the dashboard's visible behavior for code generation. User-approved PROD-01 update: add an explicit FastAPI response model for the dashboard's existing payload so OpenAPI can describe its actual fields.
- Multipart uploads, Blob downloads, and non-JSON transports stay on their explicit existing adapters.
- Run one task at a time, obtain an independent review before starting the next task, and make a focused commit after each accepted task.
- PROD-01 remains in progress after this pilot; this plan does not migrate all mock/context consumers or close the roadmap phase.

---

## File Map

- `backend/scripts/export_openapi.py`: deterministic local schema exporter using the configured FastAPI app factory.
- `backend/tests/test_openapi_export.py`: verifies schema version, API routes, deterministic output, and absence of database setup.
- `frontend/scripts/generate-openapi.mjs`: orchestrates backend schema export and TypeScript generation/checking.
- `frontend/src/api/generated/openapi.json`: checked-in exported API contract.
- `frontend/src/api/generated/schema.d.ts`: checked-in generated `paths` types.
- `frontend/src/api/client.ts`: typed fetch client, CSRF/cookie compatibility, and normalized errors.
- `frontend/src/api/client.test.ts`: typed client transport and error contract tests.
- `frontend/src/api/public.ts`: keeps public domain function signatures and redirects only the two pilot GET wrappers through the typed client.
- `frontend/src/api/public.test.ts`: verifies the two facade methods preserve paths, encoded IDs, caching behavior, and response contracts.
- `frontend/e2e/company-dashboard.spec.ts`: browser regression for persisted data, retry/error state, no seed fallback on real-company failure, and explicit server-confirmed Tour data.
- `frontend/package.json` and `frontend/package-lock.json`: generation dependencies/scripts.
- `SAFE-backend-production-roadmap/STATUS_BOARD.md` and `SAFE-backend-production-roadmap/CURRENT_STATE.md`: progress, QA, test evidence, next pilot/domain work.

## Task 1: Deterministic FastAPI OpenAPI Export

**Files:**
- Create: `backend/scripts/export_openapi.py`
- Create: `backend/tests/test_openapi_export.py`
- Inspect only: `backend/app/main.py`, app settings/factory, `backend/tests/conftest.py`

**Interfaces:**
- CLI: `python backend/scripts/export_openapi.py --output PATH`
- Function: `build_openapi_schema() -> dict[str, object]`
- The exporter invokes the existing app factory with test/local settings and serializes stable JSON. It must not call database initialization, lifespan startup, or network endpoints.

- [ ] **Step 1: Add failing exporter tests.** Verify the schema declares OpenAPI `3.1.0`, contains `/api/v1/companies/{company_id}/dashboard` and `/api/v1/companies/{company_id}/diagnostic`, returns the same serialized bytes on two exports, and that app construction does not invoke DB connection/setup functions.
- [ ] **Step 2: Run the new tests and confirm they fail** because the exporter does not exist yet.

  Run from repo root: `backend/.venv/bin/python -m pytest backend/tests/test_openapi_export.py -q`

  Expected: FAIL with the missing exporter/module or unimplemented interface.
- [ ] **Step 3: Implement the exporter** by reusing the existing settings and `create_app` factory. Generate schema in process and dump JSON with stable key ordering and a trailing newline. Do not enter the app lifespan.
- [ ] **Step 4: Run the focused tests.**

  Run: `backend/.venv/bin/python -m pytest backend/tests/test_openapi_export.py -q`

  Expected: PASS; the database sentinel remains untouched.
- [ ] **Step 5: Run formatting/lint for touched backend files** using the repository's Ruff command: `backend/.venv/bin/ruff check backend/scripts/export_openapi.py backend/tests/test_openapi_export.py`.
- [ ] **Step 6: Independent review.** Check that exporter settings cannot select production secrets or make a database connection; fix any finding and repeat focused verification.
- [ ] **Step 7: Commit the accepted task** as `build(prod-01): export FastAPI OpenAPI schema locally`.

## Task 2: Generated Contract Artifacts and Drift Check

**Files:**
- Create: `frontend/scripts/generate-openapi.mjs`
- Test: `frontend/src/api/generate-openapi.test.ts`
- Create: `frontend/src/api/generated/openapi.json`
- Create: `frontend/src/api/generated/schema.d.ts`
- Modify: `frontend/package.json`, `frontend/package-lock.json`
- Consume: `backend/scripts/export_openapi.py`

**Interfaces:**
- `npm run api:generate`: writes checked-in schema and types.
- `npm run api:check`: generates temporary schema/types and exits non-zero if either differs byte-for-byte from checked-in artifacts.
- Generated TypeScript exports `paths`, `components`, `operations` from `openapi-typescript` output.

- [ ] **Step 1: Add script tests at `src/api/generate-openapi.test.ts`** for argument handling, generated output paths, drift detection, and safe replacement failure using temporary fixture schema/output files. The check mode must not modify tracked files; generation must preserve the previous artifact pair if replacement fails.
- [ ] **Step 2: Run the new script tests and confirm failure** before adding the script.

  Run from `frontend`: `npm run test:run -- src/api/generate-openapi.test.ts`

  Expected: FAIL because the generator/tested interface is not implemented.
- [ ] **Step 3: Add `openapi-typescript` and `openapi-fetch` dependencies** using the package manager and lockfile already in use. Pin versions through the committed lockfile, not floating runtime fetches. Use the installed `openapi-typescript` CLI/library to generate declaration output from the local schema.
- [ ] **Step 4: Implement generation and check modes.** Resolve Python from `SAFE_BACKEND_PYTHON` if provided, otherwise `../backend/.venv/bin/python`, then `python3`/`python`; invoke the exporter without a shell; write temporary files for `api:check`; compare bytes; print a concise drift message and fail without changing generated artifacts. For `api:generate`, stage both artifacts in a temporary sibling directory and replace the generated directory with rollback to the previous directory if replacement fails.
- [ ] **Step 5: Generate and commit the schema and types** with `npm run api:generate`.
- [ ] **Step 6: Verify generation is clean and deterministic.**

  Run from `frontend`: `npm run api:check`

  Expected: PASS twice in succession with no tracked-file changes.
- [ ] **Step 7: Run generator tests and TypeScript compilation.**

  Run: `npm run test:run -- src/api/generate-openapi.test.ts && npm run build:ci`

  Expected: focused script tests and build PASS.
- [ ] **Step 8: Independent review** of production exposure, child-process handling, temp-file cleanup, and generated-diff logic. Resolve findings before the task commit.
- [ ] **Step 9: Commit the accepted task** as `build(prod-01): add generated OpenAPI contract types`.

## Task 3: Typed HTTP Client Adapter

**Files:**
- Create: `frontend/src/api/client.ts`
- Create: `frontend/src/api/client.test.ts`
- Modify only if necessary: `frontend/src/api/public.ts` to export/reuse the existing CSRF helper without changing callers.
- Consume: `frontend/src/api/generated/schema.d.ts`

**Interfaces:**
- Export `apiClient` typed as `Client<paths>` from `openapi-fetch`.
- Export `apiRequest<T>(path, init?)` only if a small adapter is needed for current domain facade compatibility; otherwise use typed `apiClient.GET` directly for pilot methods.
- Export/retain `ApiRequestError(message: string, code: string, status: number)` with the current public shape.
- Use `VITE_API_BASE_URL` behavior matching the existing `API_BASE_URL`; ensure request credentials include cookies.
- For non-GET/HEAD methods, acquire the current CSRF token through the same endpoint and attach `X-CSRF-Token`; do not acquire a token for GET requests.
- For 204/empty bodies, resolve to `undefined` without JSON parse failure. For JSON error envelopes use `error.message`/`error.code`; retain existing Spanish defaults and network error code/status.

- [ ] **Step 1: Write client behavior tests** for cookie credentials, no CSRF request on GET, CSRF header on POST, JSON success, 204 response, API error envelope, fallback error, and network failure.
- [ ] **Step 2: Run the focused tests and confirm failure.**

  Run from `frontend`: `npm run test:run -- src/api/client.test.ts`

  Expected: FAIL because the client adapter does not exist.
- [ ] **Step 3: Implement the smallest adapter using `openapi-fetch` middleware** and the already-existing CSRF token endpoint/parser. Keep file and Blob operations out of this adapter and retain their current code paths.
- [ ] **Step 4: Run focused tests and lint.**

  Run: `npm run test:run -- src/api/client.test.ts && npx eslint src/api/client.ts src/api/client.test.ts`

  Expected: PASS with all transport/error cases covered.
- [ ] **Step 5: Run `npm run build:ci`** to ensure `Client<paths>` and middleware types compile.
- [ ] **Step 6: Independent review** for cookies, CSRF replay behavior, error compatibility, and accidental behavior of existing APIs; fix findings before proceeding.
- [ ] **Step 7: Commit the accepted task** as `feat(prod-01): add typed HTTP client adapter`.

## Task 4: Migrate Empresa Dashboard and Diagnostic Facade Methods

**Files:**
- Modify: `backend/app/modules/finance/schemas.py`
- Modify: `backend/app/api/v1/companies.py`
- Test: `backend/tests/test_openapi_export.py`
- Modify: `frontend/src/api/public.ts`
- Modify: `frontend/src/api/public.test.ts`
- Regenerate: `frontend/src/api/generated/openapi.json`, `frontend/src/api/generated/schema.d.ts`
- Modify: `frontend/e2e/company-dashboard.spec.ts`
- Reuse: `frontend/src/api/client.ts`

**Interfaces:**
- Keep `getCompanyDashboard(companyId: string): Promise<CompanyDashboard>` and `getCompanyDiagnostic(companyId: string): Promise<CompanyDiagnostic>` signatures stable for all existing consumers.
- Use OpenAPI-generated response types at the HTTP boundary; if hand-written aliases remain exported for compatibility, prove assignability against the generated endpoint response and avoid duplicate hand-maintained fields.
- Keep company ID URL-encoded and preserve dashboard request deduplication semantics.

- [ ] **Step 1: Add failing facade tests** that verify each method calls the typed path with an encoded company ID, maps normalized errors without suppressing status/code, returns typed responses, and dashboard duplicate requests share the same pending promise.
- [ ] **Step 2: Run the focused tests and confirm they fail** against the old generic `request<T>` implementation.

  Run: `npm run test:run -- src/api/public.test.ts`

  Expected: FAIL for typed-client routing assertions.
- [ ] **Step 3: Add a Pydantic dashboard response model matching the existing JSON exactly** and set it as the FastAPI route's `response_model`. Keep the service query and runtime payload unchanged. Add exporter assertions proving the OpenAPI 200 response has the dashboard's real nested properties rather than an unconstrained object, run the backend contract test, then regenerate the schema and TypeScript declarations with `npm run api:generate`.
- [ ] **Step 4: Route only the two methods through `apiClient`** using generated path and response types. Keep every other `public.ts` method on its current code path.
- [ ] **Step 5: Extend the existing company dashboard browser test** for persisted response display, recoverable failure with retry, and no seed display after unrecovered real-company API failure. Verify the explicit server-confirmed Tour path still displays Tour data.
- [ ] **Step 6: Run focal tests, lint, and build.**

  From the repo root, run: `backend/.venv/bin/python -m pytest backend/tests/test_openapi_export.py -q` and `backend/.venv/bin/ruff check backend/app/modules/finance/schemas.py backend/app/api/v1/companies.py backend/tests/test_openapi_export.py`.

  From `frontend`, run: `npm run api:check`, `npm run test:run -- src/api/public.test.ts`, `npx eslint src/api/public.ts src/api/public.test.ts`, `npm run test:e2e -- e2e/company-dashboard.spec.ts`, and `npm run build:ci`.

  Run `backend/.venv/bin/python -m pytest backend/tests/integration/api/test_company_dashboard.py -q` when `SAFE_TEST_DATABASE_URL` is configured; otherwise record that the database-backed integration cases were skipped.

  Expected: all focused tests and build PASS; no visible copy/layout changes.
- [ ] **Step 7: Independent review** must confirm the response model matches existing JSON behavior, no real session can access Tour seed data after API failure, generated types drive both pilot HTTP boundaries, and no unrelated facade methods changed.
- [ ] **Step 8: Commit the accepted task** as `refactor(prod-01): type dashboard and diagnostic API calls`.

## Task 5: Browser Regression, Full Verification, and Roadmap State

**Files:**
- Modify if needed: `frontend/e2e/company-dashboard.spec.ts`
- Modify: `SAFE-backend-production-roadmap/STATUS_BOARD.md`
- Modify: `SAFE-backend-production-roadmap/CURRENT_STATE.md`
- Optionally update the roadmap procedure only if a concrete mismatch is found; do not rewrite unrelated phase plans.

- [x] **Step 1: Extend the existing browser test only if component/API tests cannot prove a real-company error never displays Tour seed values.** Keep the existing tour/browser fixture server-confirmed and read-only. The Task 4 E2E extension covers real-company failure/retry and server-confirmed Tour data.
- [x] **Step 2: Run the exact browser regression.**

  Run from `frontend`: `npm run test:e2e -- e2e/company-dashboard.spec.ts`

  Expected: PASS for retry/error recovery, company switch, and no mock fallback on real-company failure.
- [x] **Step 3: Run contract drift check, complete frontend suite, lint, and CI build.**

  Run from `frontend`: `npm run api:check && npm run test:run:ci && npm run lint && npm run build:ci`

  Expected: all PASS. If the test runner environment lacks the API token, use the repo's documented local test runner and record the exact result; do not omit suites silently.
- [x] **Step 4: Run backend exporter tests and backend quality gates** required by the repository. At minimum: `backend/.venv/bin/python -m pytest backend/tests/test_openapi_export.py -q`, `backend/.venv/bin/ruff check backend/scripts/export_openapi.py backend/tests/test_openapi_export.py`, and `backend/check.py` if the standard check script exists and can run without modifying shared data. `check.py --fast` passed all four non-database gates; the exporter suite passed 3/3. Database-backed tests and `alembic current` were not run because `SAFE_TEST_DATABASE_URL`/`SAFE_DATABASE_URL` are not configured in this worktree.
- [x] **Step 5: Run `git diff --check` and inspect the full task diff** for leaked local configuration, changed visual copy, production OpenAPI exposure, database initialization, and accidental generated-file edits.
- [x] **Step 6: Update the roadmap** to record PROD-01 pilot delivered, generated contract check command, pilot coverage/evidence, manual user QA as pending, and next action: inventory/select the next migratable domain. Do not mark PROD-01 done or user QA approved.
- [x] **Step 7: Independent final review** of the pilot and documentation; address all material findings and repeat affected checks.
- [x] **Step 8: Commit** as `docs(prod-01): registrar piloto y siguiente dominio`.
- [x] **Step 9: Prepare a concise manual QA checklist** for the user covering real-company dashboard, refresh, transient/recoverable error and retry, Tour mode, and confirmation that no data seeds appear for real-company failures. Record manual QA as pending. The next PROD-01 task is the inventory/select step described below.

## Scope Boundary After This Plan

This plan delivers the client foundation and one vertical pilot. Before selecting the next domain, inventory its data source, existing API operations, and mock/context consumers. Keep `PortalDataContext` and `AdminDataContext` until their real consumers have migrated; exclude explicit Tour, fixtures, display-only catalogs, and the read-only Admin communications templates from production-mock removal.
