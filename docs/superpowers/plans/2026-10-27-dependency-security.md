# Dependency Security Implementation Plan

> **For agentic workers:** Use this plan task-by-task with verification at each checkpoint.

**Goal:** Resolve the dependency advisories currently reported for SAFE without forcing unnecessary runtime upgrades.

**Architecture:** Update vulnerable direct dependency floors and regenerate the JavaScript lockfile. Lift the Pillow upper bound to the fixed major release and audit the resolved Python requirements. Keep application behavior unchanged and run the existing project gates.

**Tech Stack:** npm, Vite 6, Vitest 4, React Router 7, Python 3.13, uv, pip-audit.

## Global Constraints

- Keep Vite on the 6.x line at or above 6.4.4 and Vitest on the 4.x line at or above 4.1.12.
- Keep the Node requirement compatible with Node 20.
- Set Pillow to `>=13,<14`.
- Preserve existing lockfile-based npm installs and avoid adding a Python lockfile in this change.

### Task 1: Patch frontend dependency tree

- [x] Raise Vite, Vitest, React Router and their Vite plugin to patched compatible releases.
- [x] Apply compatible transitive npm security updates and refresh `frontend/package-lock.json`.
- [x] Run npm audit, frontend tests, build, lint, and API contract check.

### Task 2: Patch Python Pillow dependency

- [x] Change the Pillow range to `>=13,<14`.
- [x] Resolve and audit Python runtime and development dependencies.
- [x] Run backend tests, lint, and type checks.

### Task 3: Integration gate

- [x] Review the full diff and confirm no application behavior was changed accidentally.
- [ ] Run the repository's relevant checks and reconcile the remaining GitHub alert count.
- [x] Commit the verified changes on the isolated security branch.

**Verification:** npm audit found 0 vulnerabilities; pip-audit found no known vulnerabilities. Frontend: 376 tests passed, production build passed, API contract check passed, ESLint exited successfully with 57 existing warnings and no errors. Backend: 262 passed, 293 skipped, Ruff passed, mypy passed. React Router 7 required changing the unknown portal route redirect to an absolute path; the existing MFA-related test wrappers no longer pass obsolete v7 future flags.

**Pending:** GitHub's push response still reports 27 alerts on the default branch. The repository contains only the npm lockfile and Python project manifest, both clean under local audits. The exact remaining Dependabot alert records require authenticated GitHub access to reconcile.
