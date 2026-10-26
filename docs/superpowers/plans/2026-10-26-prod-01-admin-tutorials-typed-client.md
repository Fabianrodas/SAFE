# PROD-01 Admin Tutorials Typed Client Implementation Plan

> **Execution note:** implement each task separately and stop for a review checkpoint before continuing.

**Goal:** Expose the existing Admin tutorial catalog response as an explicit OpenAPI schema and migrate its frontend CRUD facade to generated operations.

**Architecture:** Keep the existing FastAPI endpoints and `public.ts` facade signatures. Add Pydantic response models matching the current service payload, generate `paths`/`components`, and have the facade call the shared `apiClient` so cookie, CSRF and error behavior remain centralized.

**Tech Stack:** FastAPI, Pydantic, generated OpenAPI TypeScript, `openapi-fetch`, Vitest.

## Constraints

- Do not change endpoint paths, authorization, CSRF, step-up requirements, HTTP methods/status codes or business behavior.
- Keep exported frontend type/function names and compatibility for current callers.
- Retain encoded tutorial IDs in item routes.
- Keep roadmap manual QA pending.

## File Map

- `backend/app/modules/admin/tutorial_schemas.py`: explicit module, audit and aggregate response models.
- `backend/app/api/v1/admin.py`: attach aggregate response model to existing catalog GET.
- `backend/tests/integration/api/test_admin_tutorials.py` or existing focused route tests: validate catalog response shape when DB test prerequisites are available.
- `frontend/src/api/generated/openapi.json` and `schema.d.ts`: regenerate contract.
- `frontend/src/api/public.ts`: derive exported facade types from generated schemas and migrate tutorial operations.
- `frontend/src/api/public.test.ts`: verify operation paths, method/body, cookies, CSRF and normalized errors.
- `SAFE-backend-production-roadmap/CURRENT_STATE.md` and `STATUS_BOARD.md`: register evidence.

### Task 1: Add the catalog response contract

- [ ] Inspect the service serializer and existing tests to confirm nullability, literal values and timestamp representations.
- [ ] Add Pydantic models for modules, audits and the aggregate catalog. Keep snapshots JSON-compatible and nullable.
- [ ] Attach `response_model` to the existing GET catalog route without changing dependencies or service behavior.
- [ ] Regenerate OpenAPI and inspect the generated diff for the catalog response only.
- [ ] Run focused backend/schema checks and review the task before committing `feat(prod-01): publish admin tutorial catalog schema`.

### Task 2: Type the tutorial API facade

- [ ] Add/update API tests first for the catalog read and CRUD: expected paths, URL-encoded IDs, request bodies, cookies, CSRF and `ApiRequestError` preservation.
- [ ] Confirm the test fails against current handwritten facade behavior where it proves generated operation use/contracts.
- [ ] Define public aliases from generated `components['schemas']` for the write, response, catalog and literals; keep existing exported names.
- [ ] Migrate GET/POST/PUT/DELETE wrappers to `apiClient` operations, letting its middleware acquire CSRF once for mutations and preserving `void` result for 204 DELETE.
- [ ] Run focused frontend tests and lint; review operation typing and error handling before committing `feat(prod-01): use typed admin tutorial operations`.

### Task 3: Verify and register the roadmap checkpoint

- [ ] Run `npm run api:check`, focused Vitest, `npm run build:ci`, focal lint, and `backend/check.py --fast`.
- [ ] Run the backend integration test only if the configured test database is available; otherwise document the precise blocker.
- [ ] Review route authorization, response-model fidelity, generated contract, facade behavior and scope boundaries.
- [ ] Update `CURRENT_STATE.md` and `STATUS_BOARD.md`; PROD-01 remains open and manual QA remains pending.
- [ ] Commit the checkpoint as `docs(prod-01): record admin tutorial API slice` and push the authorized working branch.

## Self-Review

- The response schema reflects the current service aggregate; no new API or persistence behavior is introduced.
- All writes retain step-up plus CSRF, and reads retain Admin access authorization.
- Public TypeScript facade names remain stable while the contract source moves to generated OpenAPI types.
