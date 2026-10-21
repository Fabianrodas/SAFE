# Enrolamiento MFA por QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task with review checkpoints. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let administrators and collaborators add SAFE to a TOTP app by scanning a QR code, with the manual secret available as a fallback.

**Architecture:** Render the existing backend `otpauth_uri` locally as an inline SVG with `qrcode.react`. A shared frontend panel will display brief scan instructions, a manual-secret disclosure, and a safe fallback if the URI cannot be rendered. The existing TOTP setup/confirmation API and post-enrollment sign-out behavior stay in place.

**Tech Stack:** React 18, TypeScript, Vitest, Testing Library, `qrcode.react` 4.2.0 (`QRCodeSVG`, SVG output and React 18 peer support verified in the [upstream README](https://github.com/zpao/qrcode.react/blob/trunk/README.md) and [package metadata](https://raw.githubusercontent.com/zpao/qrcode.react/trunk/package.json)).

## Global Constraints

- Generate the QR in the browser from the existing backend-provided `otpauth_uri`.
- Do not send the TOTP secret to an external service, URL, telemetry, or log.
- Include the required administrator enrollment and optional collaborator enrollment; leave company MFA in `ConfiguracionScreen` unchanged.
- Keep the existing six-digit confirmation, cancellation, activation, sign-out, and next-login behavior.
- Keep the manual secret available behind a keyboard-accessible disclosure for users who cannot scan the QR or are setting up SAFE on the same phone.

---

## File Map

- `frontend/src/components/MfaEnrollmentQr.tsx` — shared QR, scan guidance, manual-key disclosure, and QR failure fallback.
- `frontend/src/components/MfaEnrollmentQr.test.tsx` — shared panel rendering, disclosure, accessibility, and invalid-URI fallback coverage.
- `frontend/src/components/MfaEnrollmentQr.failure.test.tsx` — verify recovery when the QR renderer throws.
- `frontend/src/portal/colaborador/configuracion/CollaboratorMfaSettings.tsx` — connect the shared panel to the existing MFA setup response; this component is also used by admin MFA.
- `frontend/src/portal/colaborador/configuracion/CollaboratorSettingsScreen.test.tsx` — preserve collaborator setup and confirmation behavior while checking the QR experience.
- `frontend/src/portal/admin/configuracion/AdminMfaSettings.test.tsx` — verify that the mandatory admin route also exposes the QR and manual fallback.
- `frontend/package.json` and `frontend/package-lock.json` — add the QR renderer dependency.

## Task 1: Add and test the shared MFA QR panel

**Files:**

- Create: `frontend/src/components/MfaEnrollmentQr.tsx`
- Create: `frontend/src/components/MfaEnrollmentQr.test.tsx`
- Create: `frontend/src/components/MfaEnrollmentQr.failure.test.tsx`
- Modify: `frontend/package.json`
- Modify: `frontend/package-lock.json`
- Modify: `frontend/src/portal/colaborador/configuracion/CollaboratorMfaSettings.tsx`
- Test: `frontend/src/portal/admin/configuracion/AdminMfaSettings.test.tsx`
- Test: `frontend/src/portal/colaborador/configuracion/CollaboratorSettingsScreen.test.tsx`

**Interface:**

```tsx
type MfaEnrollmentQrProps = {
  otpauthUri: string
  manualSecret: string
}

export function MfaEnrollmentQr(props: MfaEnrollmentQrProps): JSX.Element
```

The panel will use `<QRCodeSVG value={otpauthUri} size={208} level="M" marginSize={4} title="Código QR para configurar SAFE en la aplicación autenticadora" />`. It will render a `<details>` summary labeled `No puedo escanear el QR` containing `manualSecret`. Validate that the URI uses the `otpauth://totp/` scheme and has a `secret` query parameter before rendering. For invalid input or a QR rendering error, show an accessible alert, open the manual disclosure, and keep the six-digit confirmation available.

- [ ] **Step 1: Add an admin integration test that demonstrates the missing QR.**

  In `AdminMfaSettings.test.tsx`, mock `setupMfa`, fill the current-password field, click `Configurar 2FA`, and resolve setup with:

  ```ts
  {
    secret: 'JBSWY3DPEHPK3PXP',
    otpauth_uri: 'otpauth://totp/SAFE:admin%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=SAFE&algorithm=SHA1&digits=6&period=30',
  }
  ```

  Assert that the QR title is present, the manual secret is initially hidden, and clicking `No puedo escanear el QR` reveals the secret. Preserve the existing mandatory-MFA and no-disable assertions.

- [ ] **Step 2: Run the admin integration test and confirm the expected red result.**

  Run: `cd frontend && npm run test:run -- src/portal/admin/configuracion/AdminMfaSettings.test.tsx`

  Expected: the setup request succeeds, but the test fails because the QR and manual-secret disclosure do not exist yet.

- [ ] **Step 3: Add focused tests for the shared QR panel.**

  In `MfaEnrollmentQr.test.tsx`, cover a valid TOTP URI rendering an accessible SVG, the manual secret remaining hidden until its summary is activated, and malformed/non-TOTP input showing an alert while opening the manual fallback. Assert the URI is encoded by the QR component and never appears as visible text. In `MfaEnrollmentQr.failure.test.tsx`, mock `QRCodeSVG` to throw during rendering and verify the error boundary shows an alert and the manual secret remains available.

- [ ] **Step 4: Install the browser-compatible QR renderer.**

  Run: `cd frontend && npm install qrcode.react@4.2.0`

  Expected: `qrcode.react` is recorded in `dependencies`, and the lockfile is updated. It provides `QRCodeSVG`, TypeScript declarations, and a React peer range that includes React 18.

- [ ] **Step 5: Implement `MfaEnrollmentQr`.**

  Render the URI only when it passes the TOTP URI check. Give the SVG the accessible title above, include the four-module quiet zone via `marginSize={4}`, and keep a white background with a dark foreground for reliable scanning. Wrap the QR renderer with an error boundary that does not log the caught error; the fallback must show `role="alert"` and reveal the manual secret. Render manual fallback within semantic `<details>/<summary>` when QR rendering succeeds.

- [ ] **Step 6: Connect the shared panel to the enrollment state.**

  In `CollaboratorMfaSettings.tsx`, replace the always-visible `<code>{setupData.secret}</code>` with:

  ```tsx
  <MfaEnrollmentQr
    otpauthUri={setupData.otpauth_uri}
    manualSecret={setupData.secret}
  />
  ```

  Keep the existing six-digit field, activation button, error announcement, cancellation, and logout/navigation logic unchanged.

- [ ] **Step 7: Update collaborator setup tests for the shared QR and fallback.**

  Update the existing setup fixture in `CollaboratorSettingsScreen.test.tsx` to include a valid `otpauth_uri`. Assert that the QR appears after setup, the secret is initially hidden, the disclosure reveals it, a valid six-digit code still calls `enableMfa`, and a rejected confirmation leaves the panel available for retry.

- [ ] **Step 8: Run the component and enrollment tests.**

  Run: `cd frontend && npm run test:run -- src/components/MfaEnrollmentQr.test.tsx src/components/MfaEnrollmentQr.failure.test.tsx src/portal/admin/configuracion/AdminMfaSettings.test.tsx src/portal/colaborador/configuracion/CollaboratorSettingsScreen.test.tsx`

  Expected: all targeted tests pass; admin and collaborator enrollment show the QR; company settings remain unaffected.

- [ ] **Step 9: Commit the feature.**

  ```bash
  git add frontend/package.json frontend/package-lock.json frontend/src/components/MfaEnrollmentQr.tsx frontend/src/components/MfaEnrollmentQr.test.tsx frontend/src/portal/colaborador/configuracion/CollaboratorMfaSettings.tsx frontend/src/portal/colaborador/configuracion/CollaboratorSettingsScreen.test.tsx frontend/src/portal/admin/configuracion/AdminMfaSettings.test.tsx
  git commit -m "feat(frontend): facilitar enrolamiento MFA con QR"
  ```

## Task 2: Verify production build and the complete account flows

**Files:**

- Verify: all files listed in Task 1; modify only if verification finds a defect.

- [ ] **Step 1: Run the frontend build.**

  Run: `cd frontend && npm run build`

  Expected: TypeScript and Vite production build complete successfully.

- [ ] **Step 2: Run the frontend regression suite.**

  Run: `cd frontend && npm run test:run`

  Expected: all frontend tests pass.

- [ ] **Step 3: Perform manual local QA on both supported roles.**

  With the local SAFE app running, sign in as an administrator without MFA and scan the QR with an authenticator app; confirm with the generated six-digit code, then sign in again and submit a valid code. In collaborator account settings, repeat MFA setup and confirmation. For each flow, open `No puedo escanear el QR`, confirm the manual key is available, cancel one setup, and confirm activation errors leave the setup retryable. Do not activate the TOTP seed shown in the already-shared screenshot; generate a fresh seed.

- [ ] **Step 4: Review the diff and publish the verified commit.**

  Run `git diff --check`, inspect `git status --short`, then push the verified feature commit on `main` per the user's repository preference.

## Plan Self-Review

- **Spec coverage:** local QR, administrator and collaborator coverage, manual fallback, same-phone support, accessible label/alert, six-digit confirmation, retry, cancellation, and unchanged post-enrollment sign-out/login are covered in Task 1. Task 2 covers build, regression tests, and local browser QA. Company MFA and backend/API changes stay out of scope.
- **Placeholder scan:** no `TBD`, `TODO`, or unspecified implementation steps remain.
- **Type consistency:** the existing API response is `MfaSetupResponse { secret: string; otpauth_uri: string }`; those exact fields flow to `MfaEnrollmentQrProps`.
