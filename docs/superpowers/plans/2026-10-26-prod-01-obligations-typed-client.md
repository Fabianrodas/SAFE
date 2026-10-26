# PROD-01 Obligations Typed Client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the four active Empresa Obligations HTTP operations to the generated OpenAPI client without changing the public facade or product behavior.

**Architecture:** Keep `public.ts` as the compatibility facade and route only obligations list, generation, completion, and reminder updates through `apiClient`. Derive response and request types from `schema.d.ts`; the existing client supplies cookies, CSRF for mutations, and normalized errors. Leave `PortalDataContext`, backend routes, Tour seed behavior, and the unused applicability operation unchanged.

**Tech Stack:** TypeScript, `openapi-fetch`, generated `openapi-typescript` declarations, Vitest, Playwright.

## Global Constraints

- Keep the existing public function signatures and HTTP wire behavior unchanged.
- Use generated OpenAPI operations as the source of request and response types.
- Preserve company and obligation IDs, date filters, JSON request bodies, cookies, CSRF, and normalized error status/code.
- Preserve server-confirmed Tour behavior and keep Tour mutations local.
- Do not migrate unrelated methods, alter UI copy, add endpoints, or modify backend files.

---

## Inventory

The approved scope and candidate comparison are recorded in `docs/superpowers/specs/2026-10-26-prod-01-obligations-typed-client.md`. The implementation changes only four methods in `frontend/src/api/public.ts` and their facade tests. Existing `frontend/e2e/obligations.spec.ts` is the browser regression; generated artifacts need no changes because every operation is already present and typed.

## Task 1: Migrate the Obligations API Facade

**Files:**
- Modify: `frontend/src/api/public.ts`
- Test: `frontend/src/api/public.test.ts`
- Verify only: `frontend/e2e/obligations.spec.ts`, `frontend/src/api/client.ts`, `frontend/src/api/generated/schema.d.ts`

**Interfaces:**
- Keep `getCompanyObligations(companyId, periodoDesde, periodoHasta, asOf): Promise<CompanyObligations>`.
- Keep `generateCompanyObligations(companyId, periodoDesde, periodoHasta): Promise<ObligationGeneration>`.
- Keep `completeCompanyObligation(companyId, obligationId, notas?): Promise<ObligationCompletion>`.
- Keep `updateCompanyObligationReminder(companyId, obligationId, activo, diasAnticipacion = 7): Promise<ReminderPreference>`.
- Derive those return types and operation bodies from the corresponding generated OpenAPI `paths` operations. Keep exported aliases if consumers import them, but alias the generated schemas rather than copying their fields.

- [x] **Step 1: Add failing facade tests** in `public.test.ts` for the four operations. Mock `apiClient` using the established `public.test.ts` pattern and assert:
  - `getCompanyObligations` calls GET `/api/v1/companies/{company_id}/obligations` with the exact `company_id`, `periodo_desde`, `periodo_hasta`, and `as_of` values.
  - `generateCompanyObligations` calls POST `/api/v1/companies/{company_id}/obligations/generate` with `{ periodo_desde, periodo_hasta }`.
  - `completeCompanyObligation` calls PATCH `/api/v1/companies/{company_id}/obligations/{obligation_id}/complete` with `{ notas: notas ?? null }`.
  - `updateCompanyObligationReminder` calls PATCH `/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder` with `{ activo, dias_anticipacion }`, including the default value 7.
  - One failed operation preserves `ApiRequestError.status` and `.code` from the API envelope.

- [x] **Step 2: Run the focused tests and confirm they fail** because the methods still use the legacy generic `request` helper. The red run failed the two new tests before implementation because the old mutations attempted their legacy CSRF/fetch path.

  Run from `frontend`: `npm run test:run -- src/api/public.test.ts`

  Expected: the new typed-client call assertions fail while existing facade tests remain green.

- [x] **Step 3: Replace only the four legacy implementations** with `apiClient.GET`, `.POST`, and `.PATCH` calls using the generated route operations. Reuse `getCompanyOpenApiResponse` to normalize result/error responses. Do not manually add CSRF headers: the client middleware already obtains the token for mutations.

- [x] **Step 4: Derive the public response aliases** from generated operation `responses[200].content['application/json']` and derive mutation request bodies from the generated operation request-body schemas. Remove the duplicate hand-maintained field definitions only when no remaining consumer requires a distinct compatibility type.

- [x] **Step 5: Run focused verification.** Vitest **71/71**, ESLint, `api:check`, and `build:ci` all PASS.

  From `frontend`: `npm run test:run -- src/api/public.test.ts && npx eslint src/api/public.ts src/api/public.test.ts && npm run api:check && npm run build:ci`.

  Expected: all tests, lint, schema drift check, and TypeScript build pass.

- [x] **Step 6: Run the Obligations browser regression.** Production Playwright passed **5/5**. A first dev-server run reproduced the StrictMode double-effect count mismatch; production build verification confirms no behavior regression.

  From `frontend`: `npm run test:e2e -- e2e/obligations.spec.ts` using the repository's external-server switch and installed Chrome when running on macOS.

  Expected: the existing persisted-company read, generate, complete, and reminder behaviors pass unchanged. `frontend/e2e/company-tour.spec.ts` remains the general Tour marker/read-only regression; it does not open the Obligations screen.

- [x] **Step 7: Independent review** of typed operation correspondence, request bodies, error status/code, cookie/CSRF handling, Tour behavior, and the exact diff. Resolve material findings and repeat affected checks. Reviewer verdict: PASS.

- [x] **Step 8: Commit the accepted task** as `refactor(prod-01): type obligations API operations` (`e9a4421`).

## Scope After This Task

PROD-01 remains open. After this slice, inventory the next domain from remaining API-backed data consumers before selecting another migration; do not remove either context wholesale.
