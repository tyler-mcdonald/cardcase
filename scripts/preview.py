"""Start or stop the branch preview from a checkout, and run the preview workflow's steps."""

import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, NoReturn

WORKFLOW = "repos/{owner}/{repo}/actions/workflows/preview.yml"
RUNS = "repos/{owner}/{repo}/actions/runs"
JOB_SECONDS = 60

MAX_MINUTES = 60
APP_URL = "http://localhost:3000"
CLOUDFLARED = Path("/usr/local/bin/cloudflared")
CLOUDFLARED_URL = (
    "https://github.com/cloudflare/cloudflared/releases/latest/download/"
    "cloudflared-linux-amd64"
)
TUNNEL_LOG = Path("tunnel.log")
TUNNEL_SECONDS = 60
TUNNEL_BANNER = re.compile(r"\|\s+(https://[a-z0-9-]+\.trycloudflare\.com)")


def gh_api(*args: str) -> Any:
    """The JSON response of a `gh api` call, or None when it has no body."""
    result = subprocess.run(
        ["gh", "api", *args], check=False, capture_output=True, text=True
    )
    if result.returncode:
        sys.exit(result.stderr.strip() or result.stdout.strip())
    return json.loads(result.stdout) if result.stdout.strip() else None


def current_branch() -> str:
    """The checked-out branch."""
    return subprocess.run(
        ["git", "branch", "--show-current"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def branch_runs(branch: str) -> list[dict[str, Any]]:
    """The branch's most recent preview runs, newest first."""
    response = gh_api(
        "-X", "GET", f"{WORKFLOW}/runs", "-f", f"branch={branch}", "-F", "per_page=20"
    )
    runs: list[dict[str, Any]] = response["workflow_runs"]
    return runs


def job_page(run: dict[str, Any]) -> str:
    """The page of the run's preview job, once the job has started."""
    deadline = time.monotonic() + JOB_SECONDS
    while time.monotonic() < deadline:
        if jobs := gh_api(f"{RUNS}/{run['workflow_run_id']}/jobs")["jobs"]:
            page: str = jobs[0]["html_url"]
            return page
        time.sleep(2)
    sys.exit(f"the preview job didn't start in time; see {run['html_url']}")


def start(minutes: str | None) -> None:
    """Start a preview of the current branch and print its job's page."""
    inputs = ["-f", f"inputs[minutes]={minutes}"] if minutes else []
    run = gh_api(
        "-X",
        "POST",
        f"{WORKFLOW}/dispatches",
        "-f",
        f"ref={current_branch()}",
        "-F",
        "return_run_details=true",
        *inputs,
    )
    print(job_page(run))


def stop() -> None:
    """Cancel the current branch's running previews and print their pages."""
    running = [r for r in branch_runs(current_branch()) if r["status"] != "completed"]
    for run in running:
        gh_api("-X", "POST", f"{RUNS}/{run['id']}/cancel")
        print(run["html_url"])
    if not running:
        print("no preview running")


def fail(message: str) -> NoReturn:
    """Show the message as a workflow error and stop."""
    print(f"::error::{message}")
    sys.exit(1)


def append_line(env_file: str, line: str) -> None:
    """Append a line to one of the workflow's command files."""
    with open(os.environ[env_file], "a") as f:
        f.write(f"{line}\n")


def validate_inputs(allowed_email: str, minutes: str) -> None:
    """Stop unless the inputs are usable."""
    if not allowed_email:
        fail("PREVIEW_ALLOWED_EMAIL is not set; refusing to open an unprotected tunnel")
    if not minutes.isdigit() or not 1 <= int(minutes) <= MAX_MINUTES:
        fail(f"minutes must be a whole number from 1 to {MAX_MINUTES}, got '{minutes}'")


def install_cloudflared() -> None:
    """Install the latest cloudflared, stopping if it can't restrict access by email."""
    with urllib.request.urlopen(CLOUDFLARED_URL) as download:
        CLOUDFLARED.write_bytes(download.read())
    CLOUDFLARED.chmod(0o755)
    subprocess.run([CLOUDFLARED, "--version"], check=True)
    usage = subprocess.run(
        [CLOUDFLARED, "tunnel", "--help"], check=True, capture_output=True, text=True
    ).stdout
    if "--allowed-mail" not in usage:
        fail(
            "this cloudflared has no --allowed-mail flag; "
            "refusing to open an unprotected tunnel"
        )


def open_tunnel(allowed_email: str) -> None:
    """Open a quick tunnel to the app that only the email can use; pass its URL on."""
    with TUNNEL_LOG.open("w") as log:
        tunnel = subprocess.Popen(
            [
                CLOUDFLARED,
                "tunnel",
                "--no-autoupdate",
                "--url",
                APP_URL,
                "--allowed-mail",
                allowed_email,
            ],
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )

    deadline = time.monotonic() + TUNNEL_SECONDS
    while time.monotonic() < deadline and tunnel.poll() is None:
        if banner := TUNNEL_BANNER.search(TUNNEL_LOG.read_text()):
            append_line("GITHUB_ENV", f"PREVIEW_URL={banner[1]}")
            return
        time.sleep(1)
    fail("the tunnel did not report its URL")


def print_preview_link(url: str, minutes: str) -> None:
    """Show the preview's link on the run's page, with when it stops."""
    stop_at = (datetime.now(UTC) + timedelta(minutes=int(minutes))).strftime("%H:%M")
    print(f"::notice title=Preview ready::{url} (stops at {stop_at} UTC)")
    append_line(
        "GITHUB_STEP_SUMMARY",
        f"## Preview ready\n\n{url}\n\n"
        f"Sign in with the allowed email to open it. "
        f"It stops at {stop_at} UTC, or when this run is cancelled.",
    )


def add_command(
    commands: "argparse._SubParsersAction[argparse.ArgumentParser]",
    func: Callable[..., None],
    *arguments: str,
) -> argparse.ArgumentParser:
    """Add a subcommand, named after func, that calls it with the given arguments."""
    command = commands.add_parser(func.__name__.replace("_", "-"), help=func.__doc__)
    for argument in arguments:
        command.add_argument(argument)
    command.set_defaults(func=func)
    return command


def parser() -> argparse.ArgumentParser:
    """The command-line parser: start and stop for people, the rest for the workflow."""
    p = argparse.ArgumentParser(description=__doc__)
    commands = p.add_subparsers(required=True)
    add_command(commands, start).add_argument("minutes", nargs="?")
    add_command(commands, stop)
    add_command(commands, validate_inputs, "allowed_email", "minutes")
    add_command(commands, install_cloudflared)
    add_command(commands, open_tunnel, "allowed_email")
    add_command(commands, print_preview_link, "url", "minutes")
    return p


if __name__ == "__main__":
    args = vars(parser().parse_args())
    args.pop("func")(**args)
