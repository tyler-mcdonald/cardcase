import re

from django.core import mail
from django.test import Client

from tests.client import ApiResponse, auth

LOGIN_CODE_PATTERN = re.compile(r"\d{6}")
SIGNUP_CODE_PATTERN = re.compile(r"[A-Z0-9]{4}-[A-Z0-9]{4}")


def request_login_code(client: Client, email: str) -> ApiResponse:
    """Ask for a login code to be emailed to `email`."""
    return auth.post(client, "/auth/code/request", {"email": email})


def confirm_login_code(client: Client, code: str) -> ApiResponse:
    """Submit a login code."""
    return auth.post(client, "/auth/code/confirm", {"code": code})


def code_from_last_email(pattern: re.Pattern[str]) -> str:
    """Return the first code matching `pattern` in the most recently sent email."""
    match = pattern.search(str(mail.outbox[-1].body))
    assert match is not None
    return match.group()


def log_in_by_code(client: Client, email: str) -> ApiResponse:
    """Request a login code for `email`, read it from the sent email, and confirm it."""
    request_login_code(client, email)
    return confirm_login_code(client, code_from_last_email(LOGIN_CODE_PATTERN))
