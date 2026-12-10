"""Check the preview workflow's inputs, and pass its minutes on to later steps as a plain number."""

import os
import sys

MAX_MINUTES = 60


def fail(message: str) -> None:
    """Show the message as a workflow error and stop."""
    print(f"::error::{message}")
    sys.exit(1)


def check(allowed_email: str, minutes: str) -> int:
    """The preview's minutes, if the inputs are usable."""
    if not allowed_email:
        fail("PREVIEW_ALLOWED_EMAIL is not set; refusing to open an unprotected tunnel")
    if not minutes.isdigit() or not 1 <= int(minutes) <= MAX_MINUTES:
        fail(f"minutes must be a whole number from 1 to {MAX_MINUTES}, got '{minutes}'")
    return int(minutes)


if __name__ == "__main__":
    minutes = check(*sys.argv[1:3])
    with open(os.environ["GITHUB_ENV"], "a") as env:
        env.write(f"PREVIEW_MINUTES={minutes}\n")
