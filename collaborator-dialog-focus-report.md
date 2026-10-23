# Collaborator service dialog focus regression

## Cause and fix

The dialog scheduled a title focus in `requestAnimationFrame` unconditionally. If someone began typing before that callback ran, the callback moved focus away from the field. It now focuses the title only while focus remains outside the dialog.

## Verification

- RED: `cd frontend && npm run test:run:ci -- src/portal/colaborador/perfil/ServiciosEditor.test.tsx -t 'keeps focus in the service name when the delayed initial focus runs'` failed as expected: after the deferred callback the title, rather than the name field, had focus.
- GREEN: `cd frontend && npm run test:run:ci -- src/portal/colaborador/perfil/ServiciosEditor.test.tsx` passed, **12/12 tests**.
- Full frontend regression is being rerun by the parent task after this fix.
- No API, data contract, or dashboard files changed.
