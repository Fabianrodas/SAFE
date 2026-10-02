"""Browser target selection must build production assets before testing them."""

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
        "e2e/admin-user-management.spec.ts",
        "e2e/admin-application-review.spec.ts",
        "e2e/collaborator-dashboard.spec.ts",
        "e2e/collaborator-activation.spec.ts",
        "e2e/collaborator-services.spec.ts",
        "e2e/collaborator-availability.spec.ts",
        "e2e/collaborator-requests.spec.ts",
        "e2e/collaborator-responses.spec.ts",
        "e2e/collaborator-notifications.spec.ts",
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
