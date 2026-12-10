"""Start or stop the branch preview from a checkout, and run the preview workflow's steps."""

import argparse
import json
import os
import re
import stat
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

WORKFLOW = "repos/{owner}/{repo}/actions/workflows/preview.yml"
RUNS = "repos/{owner}/{repo}/actions/runs"
FIND_RUN_SECONDS = 60
CLOCK_SKEW = timedelta(seconds=30)
MAX_MINUTES = 60
CLOUDFLARED = Path("/usr/local/bin/cloudflared")
CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
TUNNEL_LOG = Path("tunnel.log")
TUNNEL_SECONDS = 60
TUNNEL_BANNER = re.compile(r"\|\s+(https://[a-z0-9-]+\.trycloudflare\.com)")
APP_URL = "http://localhost:3000"


def fail(message: str) -> None:
    """Show the message as a workflow error and stop."""
    print(f"::error::{message}")
    sys.exit(1)


def set_job_env(name: str, value: str) -> None:
    """Pass a variable on to the job's later steps."""
    with open(os.environ["GITHUB_ENV"], "a") as env:
        env.write(f"{name}={value}\n")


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


def start(minutes: str | None) -> None:
    """Start a preview of the current branch and print its run's page."""
    branch = current_branch()
    started = datetime.now(timezone.utc) - CLOCK_SKEW
    args = ["-X", "POST", f"{WORKFLOW}/dispatches", "-f", f"ref={branch}"]
    if minutes:
        args += ["-f", f"inputs[minutes]={minutes}"]
    gh_api(*args)
    deadline = time.monotonic() + FIND_RUN_SECONDS
    while time.monotonic() < deadline:
        for run in branch_runs(branch):
            if datetime.fromisoformat(run["created_at"]) >= started:
                print(run["html_url"])
                return
        time.sleep(2)
    sys.exit("the preview started, but its run didn't show up in time")


def stop() -> None:
    """Cancel the current branch's running previews and print their pages."""
    cancelled = []
    for run in branch_runs(current_branch()):
        if run["status"] != "completed":
            gh_api("-X", "POST", f"{RUNS}/{run['id']}/cancel")
            cancelled.append(run["html_url"])
    print("\n".join(cancelled) or "no preview running")


def check_inputs(allowed_email: str, minutes: str) -> None:
    """Stop unless the inputs are usable, and pass the minutes on as a plain number."""
    if not allowed_email:
        fail("PREVIEW_ALLOWED_EMAIL is not set; refusing to open an unprotected tunnel")
    if not minutes.isdigit() or not 1 <= int(minutes) <= MAX_MINUTES:
        fail(f"minutes must be a whole number from 1 to {MAX_MINUTES}, got '{minutes}'")
    set_job_env("PREVIEW_MINUTES", str(int(minutes)))


def install_cloudflared() -> None:
    """Install the latest cloudflared, stopping if it can't restrict a tunnel by email."""
    urllib.request.urlretrieve(CLOUDFLARED_URL, CLOUDFLARED)
    CLOUDFLARED.chmod(CLOUDFLARED.stat().st_mode | stat.S_IEXEC)
    subprocess.run([CLOUDFLARED, "--version"], check=True)
    help_text = subprocess.run(
        [CLOUDFLARED, "tunnel", "--help"], check=True, capture_output=True, text=True
    ).stdout
    if "--allowed-mail" not in help_text:
        fail("this cloudflared has no --allowed-mail flag; refusing to open an unprotected tunnel")


def open_tunnel(allowed_email: str) -> None:
    """Open a quick tunnel to the app that only the email can use, and pass its URL on."""
    with TUNNEL_LOG.open("w") as log:
        tunnel = subprocess.Popen(
            [CLOUDFLARED, "tunnel", "--no-autoupdate", "--url", APP_URL, "--allowed-mail", allowed_email],
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    deadline = time.monotonic() + TUNNEL_SECONDS
    while time.monotonic() < deadline and tunnel.poll() is None:
        if match := TUNNEL_BANNER.search(TUNNEL_LOG.read_text()):
            set_job_env("PREVIEW_URL", match[1])
            return
        time.sleep(1)
    fail("the tunnel did not report its URL")


def show_link(url: str, minutes: str) -> None:
    """Show the preview's link on the run's page, with when it stops."""
    stop_at = (datetime.now(timezone.utc) + timedelta(minutes=int(minutes))).strftime("%H:%M")
    print(f"::notice title=Preview ready::{url} (stops at {stop_at} UTC)")
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        summary.write(
            f"## Preview ready\n\n{url}\n\n"
            f"Sign in with the allowed email to open it. It stops at {stop_at} UTC, or when this run is cancelled.\n"
        )


def parser() -> argparse.ArgumentParser:
    """The command-line parser, one subcommand per step."""
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("start", help="start a preview of the current branch").add_argument("minutes", nargs="?")
    sub.add_parser("stop", help="cancel the current branch's previews")
    check = sub.add_parser("check-inputs", help="workflow: check its inputs")
    check.add_argument("allowed_email")
    check.add_argument("minutes")
    sub.add_parser("install-cloudflared", help="workflow: install cloudflared")
    sub.add_parser("open-tunnel", help="workflow: open the tunnel").add_argument("allowed_email")
    link = sub.add_parser("show-link", help="workflow: show the preview's link")
    link.add_argument("url")
    link.add_argument("minutes")
    return p


COMMANDS = {
    "start": start,
    "stop": stop,
    "check-inputs": check_inputs,
    "install-cloudflared": install_cloudflared,
    "open-tunnel": open_tunnel,
    "show-link": show_link,
}

if __name__ == "__main__":
    args = vars(parser().parse_args())
    COMMANDS[args.pop("command")](**args)
