"""Browser target selection must build production assets before testing them."""

from contextlib import nullcontext

import pytest

import tests.e2e.run_collaborator_browser as browser_runner
from tests.e2e.run_collaborator_browser import (
    plan_browser_commands,
    plan_browser_server_commands,
)


def test_production_browser_run_builds_fresh_assets_before_the_full_suite() -> None:
    assert plan_browser_commands("npm.cmd", all_tests=True, production=True) == [
        ["npm.cmd", "run", "build:ci"],
        ["npm.cmd", "run", "test:e2e"],
    ]


def test_development_browser_run_retains_the_existing_full_suite_command() -> None:
    assert plan_browser_commands("npm.cmd", all_tests=True, production=False) == [
        ["npm.cmd", "run", "test:e2e"],
    ]


def test_focal_production_run_includes_admin_and_collaborator_flows() -> None:
    commands = plan_browser_commands("npm.cmd", all_tests=False, production=True)
    assert commands[0] == ["npm.cmd", "run", "build:ci"]
    assert commands[1] == [
        "npm.cmd",
        "run",
        "test:e2e",
        "--",
        "e2e/collaborator-profile.spec.ts",
        "e2e/admin-mfa-authorization.spec.ts",
        "e2e/admin-simulation-catalog.spec.ts",
        "e2e/admin-tutorials.spec.ts",
        "e2e/admin-operations-audit.spec.ts",
        "e2e/admin-dashboard-metrics.spec.ts",
        "e2e/admin-user-management.spec.ts",
        "e2e/admin-application-review.spec.ts",
        "e2e/collaborator-dashboard.spec.ts",
        "e2e/collaborator-activation.spec.ts",
        "e2e/collaborator-services.spec.ts",
        "e2e/collaborator-availability.spec.ts",
        "e2e/collaborator-requests.spec.ts",
        "e2e/collaborator-responses.spec.ts",
        "e2e/collaborator-notifications.spec.ts",
        "e2e/company-obligation-notification.spec.ts",
    ]


def test_dashboard_only_browser_run_targets_only_the_admin_dashboard() -> None:
    assert plan_browser_commands(
        "npm.cmd", all_tests=False, production=True, dashboard_only=True
    ) == [
        ["npm.cmd", "run", "build:ci"],
        ["npm.cmd", "run", "test:e2e", "--", "e2e/admin-dashboard-metrics.spec.ts"],
    ]


def test_settings_only_browser_run_targets_only_admin_settings() -> None:
    assert plan_browser_commands(
        "npm.cmd", all_tests=False, production=True, settings_only=True
    ) == [
        ["npm.cmd", "run", "build:ci"],
        ["npm.cmd", "run", "test:e2e", "--", "e2e/admin-settings.spec.ts"],
    ]


def test_production_servers_launch_as_direct_children_without_npm_wrappers() -> None:
    api_command, frontend_command = plan_browser_server_commands(
        "python.exe", "node", api_port="18000"
    )

    assert api_command == [
        "python.exe",
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        "localhost",
        "--port",
        "18000",
    ]
    assert frontend_command == ["node", "scripts/preview-vite-api.mjs"]


def test_production_browser_run_refuses_to_reuse_an_occupied_local_port(monkeypatch) -> None:
    monkeypatch.setattr(browser_runner.shutil, "which", lambda _: "node")
    monkeypatch.setattr(browser_runner.subprocess, "Popen", lambda *args, **kwargs: object())
    monkeypatch.setattr(browser_runner, "_wait_for_browser_server", lambda *args: None)
    monkeypatch.setattr(
        browser_runner.socket,
        "create_connection",
        lambda *_args, **_kwargs: nullcontext(),
    )

    with pytest.raises(RuntimeError, match="API browser port .* already in use"):
        browser_runner._start_production_browser_servers(
            {
                "PATH": "",
                "SAFE_PLAYWRIGHT_API_PORT": "18000",
                "SAFE_PLAYWRIGHT_FRONTEND_PORT": "15182",
            }
        )


def test_explicit_specs_run_only_the_requested_files() -> None:
    assert plan_browser_commands(
        "npm",
        all_tests=False,
        production=True,
        specs=["e2e/multi-profile-routes.spec.ts", "e2e/admin-tutorials.spec.ts"],
    ) == [
        ["npm", "run", "build:ci"],
        [
            "npm",
            "run",
            "test:e2e",
            "--",
            "e2e/multi-profile-routes.spec.ts",
            "e2e/admin-tutorials.spec.ts",
        ],
    ]


def test_explicit_specs_reject_paths_outside_the_e2e_folder() -> None:
    with pytest.raises(ValueError, match="e2e/"):
        plan_browser_commands(
            "npm", all_tests=False, production=False, specs=["../backend/x.spec.ts"]
        )
