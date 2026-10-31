#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
sbom_dir="$repo_root/artifacts/sbom"
python_env="${TMPDIR:-/tmp}/safe-security-check-$$"
python_requirements="${TMPDIR:-/tmp}/safe-backend-runtime-requirements-$$.txt"

trap 'rm -rf "$python_env" "$python_requirements"' EXIT
export UV_PROJECT_ENVIRONMENT="$python_env"
mkdir -p "$sbom_dir"

printf '%s\n' '== Frontend dependency audit =='
(cd "$repo_root/frontend" && npm audit --audit-level=moderate)

printf '%s\n' '== Backend lock and dependency audit =='
uv lock --project "$repo_root/backend" --check
uv sync --project "$repo_root/backend" --locked --extra security
uv run --project "$repo_root/backend" --locked --extra security pip-audit

printf '%s\n' '== Scan staged changes for secrets =='
python3 "$repo_root/scripts/staged_secret_scan.py" "$repo_root"

printf '%s\n' '== Generate CycloneDX SBOMs =='
(cd "$repo_root/frontend" && npm sbom --omit=dev --sbom-format=cyclonedx > "$sbom_dir/frontend.cdx.json")
uv export --project "$repo_root/backend" --locked --no-dev --no-emit-project --format requirements.txt --output-file "$python_requirements" > /dev/null
uv run --project "$repo_root/backend" --locked --extra security cyclonedx-py requirements "$python_requirements" --of JSON --output-file "$sbom_dir/backend.cdx.json"

printf 'SBOMs written to %s\n' "$sbom_dir"
