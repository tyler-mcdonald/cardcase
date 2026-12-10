"""Start or stop the branch preview workflow for the current branch: `preview.py start [minutes]` or `preview.py stop`."""

import json
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

WORKFLOW = "repos/{owner}/{repo}/actions/workflows/preview.yml"
RUNS = "repos/{owner}/{repo}/actions/runs"
FIND_RUN_SECONDS = 60
CLOCK_SKEW = timedelta(seconds=30)


def gh_api(*args: str) -> dict:
    """The JSON response of a `gh api` call, or {} when it has no body."""
    result = subprocess.run(["gh", "api", *args], capture_output=True, text=True)
    if result.returncode:
        sys.exit(result.stderr.strip() or result.stdout.strip())
    return json.loads(result.stdout) if result.stdout.strip() else {}


def current_branch() -> str:
    """The checked-out branch."""
    return subprocess.run(
        ["git", "branch", "--show-current"], check=True, capture_output=True, text=True
    ).stdout.strip()


def branch_runs(branch: str) -> list[dict]:
    """The branch's most recent preview runs, newest first."""
    return gh_api(f"{WORKFLOW}/runs?branch={branch}&per_page=20")["workflow_runs"]


def start(branch: str, minutes: str | None) -> str:
    """Start a preview of the branch; the run's page."""
    started = datetime.now(timezone.utc) - CLOCK_SKEW
    args = ["-X", "POST", f"{WORKFLOW}/dispatches", "-f", f"ref={branch}"]
    if minutes:
        args += ["-f", f"inputs[minutes]={minutes}"]
    gh_api(*args)
    deadline = time.monotonic() + FIND_RUN_SECONDS
    while time.monotonic() < deadline:
        for run in branch_runs(branch):
            if datetime.fromisoformat(run["created_at"]) >= started:
                return run["html_url"]
        time.sleep(2)
    sys.exit("the preview started, but its run didn't show up in time")


def stop(branch: str) -> list[str]:
    """Cancel the branch's running previews; their pages."""
    cancelled = []
    for run in branch_runs(branch):
        if run["status"] != "completed":
            gh_api("-X", "POST", f"{RUNS}/{run['id']}/cancel")
            cancelled.append(run["html_url"])
    return cancelled


if __name__ == "__main__":
    command, *rest = sys.argv[1:] or ["help"]
    if command == "start":
        print(start(current_branch(), rest[0] if rest else None))
    elif command == "stop":
        print("\n".join(stop(current_branch())) or "no preview running")
    else:
        sys.exit(__doc__)
