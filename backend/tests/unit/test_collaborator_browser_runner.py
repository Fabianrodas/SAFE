"""Browser target selection must build production assets before testing them."""

from tests.e2e.run_collaborator_browser import plan_browser_commands


def test_production_browser_run_builds_fresh_assets_before_the_full_suite() -> None:
    assert plan_browser_commands("npm.cmd", all_tests=True, production=True) == [
        ["npm.cmd", "run", "build"],
        ["npm.cmd", "run", "test:e2e"],
    ]


def test_development_browser_run_retains_the_existing_full_suite_command() -> None:
    assert plan_browser_commands("npm.cmd", all_tests=True, production=False) == [
        ["npm.cmd", "run", "test:e2e"],
    ]


def test_focal_production_run_includes_all_collaborator_flows() -> None:
    commands = plan_browser_commands("npm.cmd", all_tests=False, production=True)
    assert commands[0] == ["npm.cmd", "run", "build"]
    assert commands[1] == [
        "npm.cmd",
        "run",
        "test:e2e",
        "--",
        "e2e/collaborator-profile.spec.ts",
        "e2e/collaborator-activation.spec.ts",
        "e2e/collaborator-services.spec.ts",
    ]
