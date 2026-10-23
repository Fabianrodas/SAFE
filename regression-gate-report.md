# Current-main frontend regression gate report

## Diagnosis

The login test still expected the combined login action after the server required MFA. The current approved flow switches to a dedicated **Verificación en dos pasos** screen with the **Verificar e ingresar** action. The test was updated to assert that screen and submit action; product behavior was not changed.

The Admin normative editor failure was a real shared-dialog focus race. Opening the dialog schedules focus on its title on the next animation frame. If the user starts typing before that frame runs, the delayed focus steals focus from the field, and subsequent typed characters are dropped. The obligation form test reproduced this: `ROADMAP_FRONTEND_TEST` appeared as `ROA` in the input and was sent as `ROA`. Other parameter forms exhibited the same issue.

The overlay now focuses the title only if focus has not already moved inside the dialog. This preserves initial dialog focus while avoiding interruption after the user has started interacting. The API payload and form validation were not changed.

## Files changed

- `frontend/src/components/LoginPage.test.tsx` — assert the dedicated MFA screen and its current submit action.
- `frontend/src/portal/admin/parametros/AdminParametersScreen.test.tsx` — assert the full obligation code is present in the field before save, in addition to the existing API payload assertion.
- `frontend/src/components/ui/overlay/useOverlay.ts` — prevent delayed initial focus from stealing focus from an active dialog field.

## Test results

Red confirmation after adding the obligation field assertion:

```text
npm run test:run -- src/components/LoginPage.test.tsx src/portal/admin/parametros/AdminParametersScreen.test.tsx
LoginPage.test.tsx: 3 passed
AdminParametersScreen.test.tsx: failed as expected; code field contained ROA instead of ROADMAP_FRONTEND_TEST.
```

Focused verification after the fix:

```text
npm run test:run -- src/components/LoginPage.test.tsx src/portal/admin/parametros/AdminParametersScreen.test.tsx
Test Files  2 passed (2)
Tests       13 passed (13)
```

The run emitted only existing React Router future-flag warnings. The full Vitest suite was not run, as requested by the gate brief.

## Self-review

- Login behavior remains unchanged; the test reflects the dedicated MFA UX.
- The Admin fix is limited to initial dialog focus and does not modify validation, submit handling, or API contract.
- Existing API-level obligation coverage now also catches truncated input before persistence.
- No dependencies or package manifests were changed.

## Concerns

The shared overlay behavior affects dialogs beyond the normative editor. The focused Admin and login tests pass, but broader overlay coverage is outside this gate and the full suite is reserved for the controller.
