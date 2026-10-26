# PROD-01 Admin Recent Activity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` or `subagent-driven-development` to implement this plan task-by-task. Each task ends at a review checkpoint.

**Goal:** Replace seeded Admin dashboard recent-company and recent-application rows with the existing typed API reads.

**Architecture:** Keep `AdminRecentActivity` as the UI boundary. The existing management lists remain prioritized by default; an additive `orden=recientes` option exposes descending creation order for the dashboard. Both card reads use generated OpenAPI operations and each card owns its loading, empty, error, and retry behavior.

**Tech Stack:** FastAPI, SQLAlchemy, React, TypeScript, `openapi-fetch`, Vitest, Testing Library, Playwright.

## Global Constraints

- Preserve the public signatures of `getAdminManagedCompanies` and `getAdminApplications`.
- Preserve the current default ordering of the Admin applications list; `orden=recientes` is opt-in.
- Use the generated `paths` contract and the existing `getCompanyOpenApiResponse` error adapter.
- Do not use `AdminDataContext` as fallback for either dashboard card.
- Request at most four rows with `page: 1, pageSize: 4`; use the dashboard-only recent order for applications.
- Do not add endpoints, change database schema or authorization, or migrate other Admin screens.
- Keep manual user QA pending; record automated evidence only.

---

## File Map

- `backend/app/api/v1/admin.py`: add optional `orden` query parameter to the existing applications read operation, defaulting to priority.
- `backend/app/modules/admin/applications.py`: support the optional sort value in the bounded SQL list query.
- `backend/tests/integration/api/test_admin_applications.py`: verify default and recent order through the existing API integration setup.
- `frontend/src/api/generated/openapi.json` and `schema.d.ts`: regenerate the OpenAPI contract from FastAPI.
- `frontend/src/api/public.ts`: type the two existing reads and accept optional application ordering without breaking callers.
- `frontend/src/api/public.test.ts`: verify operation paths/query mapping, cookies, response and error normalization.
- `frontend/src/portal/admin/dashboard/AdminRecentActivity.tsx`: replace seed context rows with independent API states.
- `frontend/src/portal/admin/dashboard/AdminRecentActivity.test.tsx`: cover successful rows, no seed fallback, loading, empty, independent errors and retry.
- `SAFE-backend-production-roadmap/CURRENT_STATE.md` and `STATUS_BOARD.md`: record reviewed evidence.

### Task 1: Add a backward-compatible recent sort and type the reads

**Interfaces:**
- Existing list behavior remains available as `GET /api/v1/admin/applications` or `?orden=prioridad`.
- New option: `GET /api/v1/admin/applications?orden=recientes`, returning the existing `AdminApplicationsPage` DTO ordered by `created_at DESC, postulacion_id`.
- Frontend wrappers remain compatible; add optional `order?: 'prioridad' | 'recientes'` to `AdminApplicationsQuery` and map it to `orden` only when supplied.

- [ ] **Step 1: Add backend integration coverage first.** Add a focused sibling test that creates three applications with two statuses: an older PENDIENTE and a newer APROBADA, plus a second PENDIENTE with a still later timestamp. Assert the default request keeps both pending rows ahead of the approved row and sorts those pending rows by `created_at ASC`; assert `orden=recientes` returns all three by `created_at DESC`. Clean all three fixtures using the existing cleanup helper in `finally`.
- [ ] **Step 2: Run the focused integration test** with the repo's configured backend check command and confirm the recent-order assertion fails before implementation.
- [ ] **Step 3: Implement optional ordering.** In the route, declare `orden: Annotated[Literal['prioridad', 'recientes'], Query()] = 'prioridad'`. Pass it into `list_admin_applications`. In SQL, preserve the current priority/date sort for `prioridad`; for `recientes`, order by `p.created_at DESC, p.postulacion_id`. Use CASE expressions so the SQL remains static and values remain parameters.
- [ ] **Step 4: Add frontend contract coverage.** In `public.test.ts`, assert `getAdminManagedCompanies({ page: 1, pageSize: 4 })` sends generated query `{ page: 1, page_size: 4 }`, and `getAdminApplications({ page: 1, pageSize: 4, order: 'recientes' })` sends `{ page: 1, page_size: 4, orden: 'recientes' }`. Also assert a non-2xx response preserves status/code as `ApiRequestError`.
- [ ] **Step 5: Implement typed reads.** Migrate the two wrappers to generated `apiClient.GET` calls. Include `orden` only if `input.order` is set, so existing consumers retain their previous default. Keep existing response types/signatures.
- [ ] **Step 6: Regenerate and verify.** Run `npm run api:generate`, inspect generated diff for only the optional enum query, then run the focused backend/API/frontend contract tests and lint.
- [ ] **Step 7: Review Task 1 and commit.** Confirm both list orders, API auth and response shape remain unchanged; commit as `feat(prod-01): add typed recent admin list reads`.

### Task 2: Render Admin recent activity from API

**Interfaces:**
- Each card calls its corresponding facade with `{ page: 1, pageSize: 4 }`; applications also use `order: 'recientes'`.
- Company display uses `nombre_comercial`, `ciudad`, `plan`, and `subscription_state`; applications display names, specialization, date, and state.

- [ ] **Step 1: Write component tests first.** Mock both API functions and render inside `MemoryRouter` and `AdminDataProvider` with identifiable seed rows. Verify each card starts in loading, replaces seeds with resolved API data, shows a clear empty message for `items: []`, and handles errors independently. Reject one API function while resolving the other; assert only the failed card displays its error. Click its Reintentar button and assert only that function is called a second time and its new row appears. Verify calls use page 1, page size 4, and recent order for applications.
- [ ] **Step 2: Run the component test and confirm it fails** because the current component reads seed context.
- [ ] **Step 3: Implement independent card state.** Keep separate `items`, `status`, and retry count for companies and applications. Use one effect per card with an `active` cleanup guard. On each retry set loading, clear any previous error state, fetch the same page, then store rows; on failure store error and never show seed rows. Use `role=status` for loading and `role=alert` for errors; provide a card-specific Reintentar button. For empty data show “No hay empresas recientes.” and “No hay solicitudes recientes.” respectively.
- [ ] **Step 4: Run focal tests and lint.** Run the new component test with `AdminDashboardScreen.test.tsx`, then lint the touched UI and test files.
- [ ] **Step 5: Review Task 2 and commit.** Verify independent retry, no seed references in the component, preserved links/badges/formatting, and screen-reader states; commit as `feat(prod-01): load admin recent activity from API`.

### Task 3: Verify and register the roadmap checkpoint

- [ ] **Step 1: Run verification.** Run the focused backend integration test, `SAFE_BACKEND_PYTHON=... npm run api:check`, `npm run test:run:ci`, `npm run lint`, and `npm run build:ci`. Run the dashboard Playwright spec against production preview only if its configured API/database prerequisites are available; record exact results and limitations.
- [ ] **Step 2: Review the completed slice independently.** Check the optional ordering default, generated operation query types, per-card recovery and no-fallback rule, automated evidence, and out-of-scope boundaries against the spec.
- [ ] **Step 3: Update roadmap state.** Record exact verification evidence in `CURRENT_STATE.md` and point `STATUS_BOARD.md` to the new activity slice. PROD-01 remains open and manual user QA remains pending.
- [ ] **Step 4: Commit the checkpoint.** Commit as `docs(prod-01): record admin activity slice`.

## Self-Review

- The review finding is addressed by adding a new opt-in ordering value while preserving the API's old default ordering.
- Backend API test covers both ordering modes; frontend API test covers the generated query; component tests cover all UI states and no-seed behavior.
- No new endpoint or schema migration is required.
- Other management consumers retain their existing wrapper calls and order semantics.
