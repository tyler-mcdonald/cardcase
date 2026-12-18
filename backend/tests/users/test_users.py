from datetime import timedelta
from typing import Any

import pytest
import time_machine
from allauth.account import app_settings as allauth_settings
from allauth.account.models import EmailAddress
from django.core import mail
from django.core.mail import EmailMessage
from django.db import IntegrityError
from django.http import HttpRequest
from django.test import Client
from pytest_django import Settings

from tests.auth import (
    LOGIN_CODE_PATTERN,
    SIGNUP_CODE_PATTERN,
    code_from_last_email,
    confirm_login_code,
    log_in_by_code,
    request_login_code,
)
from tests.client import ApiResponse, ClientFactory, auth, get_session
from users.checks import check_frontend_url_configured_for_signup
from users.models import User
from users.services import create_verified_user

pytestmark = pytest.mark.django_db

NEW_USER_EMAIL = "new@example.com"
LOGIN_CODE_EMAIL_SUBJECT = "Your cardcase login code"
WELCOME_EMAIL_SUBJECT = "Your cardcase signup code"

# allauth hardcodes the confirm_email rate limit to "1/10s/key" when
# EMAIL_VERIFICATION_BY_CODE_ENABLED is True; it isn't exposed as a
# named Django setting we can read, so this mirrors that internal value.
EMAIL_VERIFICATION_RESEND_RATE_LIMIT_SECONDS = 10


def test_check_flags_signup_open_with_placeholder_frontend_url(
    settings: Settings,
) -> None:
    settings.DEBUG = False
    settings.ALLOW_SIGNUP = True
    settings.FRONTEND_URL = "http://localhost:3000"

    errors = check_frontend_url_configured_for_signup(None)

    assert [e.id for e in errors] == ["users.E001"]


@pytest.mark.parametrize(
    ("debug", "allow_signup", "frontend_url"),
    [
        (False, False, "http://localhost:3000"),
        (False, True, "https://app.cardcase.example"),
        (True, True, "http://localhost:3000"),
    ],
)
def test_check_passes_when_debug_signup_disabled_or_frontend_url_configured(
    settings: Settings, debug: bool, allow_signup: bool, frontend_url: str
) -> None:
    settings.DEBUG = debug
    settings.ALLOW_SIGNUP = allow_signup
    settings.FRONTEND_URL = frontend_url

    assert check_frontend_url_configured_for_signup(None) == []


def _logout(client: Client) -> ApiResponse:
    """Log the client out."""
    return auth.delete(client, "/auth/session")


def _resend_code(client: Client) -> ApiResponse:
    """Ask for the login code to be resent."""
    return auth.post(client, "/auth/code/resend", {})


def _email_contains_login_code(message: EmailMessage) -> bool:
    """Whether the email body holds a login code."""
    return LOGIN_CODE_PATTERN.search(str(message.body)) is not None


def _is_welcome_email(message: EmailMessage) -> bool:
    """Whether the email is the welcome email."""
    return message.subject == WELCOME_EMAIL_SUBJECT


def _is_login_code_email(message: EmailMessage) -> bool:
    """Whether the email is a login code email."""
    return message.subject == LOGIN_CODE_EMAIL_SUBJECT


def _signup(client: Client, email: str, **extra: Any) -> ApiResponse:
    """Sign up `email`, with any extra fields."""
    return auth.post(client, "/auth/signup", {"email": email, **extra})


def _verify_email(client: Client, key: str) -> ApiResponse:
    """Verify an email with the given key."""
    return auth.post(client, "/auth/email/verify", {"key": key})


def _resend_email_verification(client: Client) -> ApiResponse:
    """Ask for the verification email to be resent."""
    return auth.post(client, "/auth/email/verify/resend", {})


def _signup_and_verify(client: Client, email: str) -> ApiResponse:
    """Sign up `email` and verify it with the emailed key."""
    _signup(client, email)
    return _verify_email(client, code_from_last_email(SIGNUP_CODE_PATTERN))


def _new_user_exists() -> bool:
    return User.objects.filter(email=NEW_USER_EMAIL).exists()


def _count_users_with_email(email: str) -> int:
    return User.objects.filter(email__iexact=email).count()


@pytest.fixture
def existing_user(db: None) -> User:
    return create_verified_user("existing@example.com")


def test_request_code_for_unknown_email_does_not_create_user_or_send_code_when_signup_disabled(
    client: Client, settings: Settings
) -> None:
    settings.ALLOW_SIGNUP = False

    response = request_login_code(client, NEW_USER_EMAIL)

    assert not _new_user_exists()
    assert len(mail.outbox) == 1
    assert "code" not in mail.outbox[0].body.lower()
    assert response.status_code == 401


def test_request_code_for_new_email_creates_unverified_user_and_sends_welcome_code(
    client: Client,
) -> None:
    response = request_login_code(client, NEW_USER_EMAIL)

    assert response.status_code == 401
    assert _new_user_exists()
    assert not EmailAddress.objects.get(email=NEW_USER_EMAIL).verified
    assert len(mail.outbox) == 1
    assert _is_welcome_email(mail.outbox[0])
    assert _email_contains_login_code(mail.outbox[0])


def test_confirming_code_for_new_email_verifies_email_and_creates_session(
    client: Client,
) -> None:
    response = log_in_by_code(client, NEW_USER_EMAIL)

    assert response.status_code == 200
    assert response.json()["meta"]["is_authenticated"] is True
    assert EmailAddress.objects.get(email=NEW_USER_EMAIL).verified


def test_resending_code_for_new_email_sends_welcome_email(client: Client) -> None:
    request_login_code(client, NEW_USER_EMAIL)

    _resend_code(client)

    assert len(mail.outbox) == 2
    assert _is_welcome_email(mail.outbox[-1])


def test_request_code_for_new_email_in_mixed_case_sends_welcome_code(
    client: Client,
) -> None:
    request_login_code(client, "New@Example.com")

    assert _count_users_with_email(NEW_USER_EMAIL) == 1
    assert len(mail.outbox) == 1
    assert _is_welcome_email(mail.outbox[0])
    assert _email_contains_login_code(mail.outbox[0])


def test_unverified_user_gets_login_code_email_when_signup_disabled(
    client: Client, make_client: ClientFactory, settings: Settings
) -> None:
    """A pending signup that returns after signup is closed is sent an ordinary
    login code rather than a welcome to an account they can no longer create."""
    request_login_code(client, NEW_USER_EMAIL)
    mail.outbox.clear()
    settings.ALLOW_SIGNUP = False

    request_login_code(make_client(csrf_checks=False), NEW_USER_EMAIL)

    assert len(mail.outbox) == 1
    assert _is_login_code_email(mail.outbox[0])


def test_existing_user_gets_login_code_email(
    client: Client, existing_user: User
) -> None:
    request_login_code(client, existing_user.email)

    assert len(mail.outbox) == 1
    assert _is_login_code_email(mail.outbox[0])


def test_request_code_response_is_the_same_for_new_and_existing_emails(
    client: Client, other_client: Client, existing_user: User
) -> None:
    new_user_response = request_login_code(client, NEW_USER_EMAIL)
    existing_user_response = request_login_code(other_client, existing_user.email)

    assert new_user_response.status_code == existing_user_response.status_code
    assert new_user_response.json() == existing_user_response.json()


def test_code_requests_for_new_email_are_rate_limited(client: Client) -> None:
    for _ in range(3):
        request_login_code(client, NEW_USER_EMAIL)

    response = request_login_code(client, NEW_USER_EMAIL)

    assert response.status_code == 400
    assert response.json()["errors"][0]["code"] == "too_many_login_attempts"
    assert _count_users_with_email(NEW_USER_EMAIL) == 1


def test_request_code_for_deactivated_user_matches_new_email_response(
    client: Client, other_client: Client, existing_user: User
) -> None:
    existing_user.is_active = False
    existing_user.save(update_fields=["is_active"])

    new_user_response = request_login_code(client, NEW_USER_EMAIL)
    mail.outbox.clear()
    deactivated_user_response = request_login_code(other_client, existing_user.email)

    assert deactivated_user_response.status_code == new_user_response.status_code
    assert deactivated_user_response.json() == new_user_response.json()
    assert _count_users_with_email(existing_user.email) == 1
    assert not _email_contains_login_code(mail.outbox[-1])


def test_request_code_logs_in_existing_user_matched_case_insensitively(
    client: Client,
) -> None:
    User.objects.create_user(email="Alice@example.com")

    request_login_code(client, "alice@example.com")

    assert _count_users_with_email("alice@example.com") == 1
    assert len(mail.outbox) == 1
    assert mail.outbox[0].to == ["alice@example.com"]
    assert _email_contains_login_code(mail.outbox[0])


def test_request_code_when_user_creation_races_sends_code_to_winning_user(
    client: Client, other_client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two concurrent requests for the same new email can both find no user and
    both try to create one; the slower insert fails on the unique email. The
    losing request must still send a login code to the user the other request
    created, with the usual response, instead of erroring or sending nothing.
    """
    new_user_response = request_login_code(client, NEW_USER_EMAIL)

    def raise_integrity_error(request: HttpRequest, email: str) -> User:
        # Simulate losing the race: the other request's user lands first.
        User.objects.create_user(email=email)
        raise IntegrityError

    monkeypatch.setattr("users.views._create_unverified_user", raise_integrity_error)
    raced_user_response = request_login_code(other_client, "raced@example.com")

    assert raced_user_response.status_code == new_user_response.status_code
    assert raced_user_response.json() == new_user_response.json()
    assert mail.outbox[-1].to == ["raced@example.com"]
    assert _email_contains_login_code(mail.outbox[-1])


def test_verified_user_gets_login_code_email_when_another_user_has_unverified_address(
    client: Client, existing_user: User
) -> None:
    """An unverified copy of a verified user's address on another account must
    not make the verified owner look like a pending signup."""
    other = User.objects.create_user(email="other@example.com")
    EmailAddress.objects.create(
        user=other, email=existing_user.email, verified=False, primary=False
    )

    request_login_code(client, existing_user.email)

    assert len(mail.outbox) == 1
    assert _is_login_code_email(mail.outbox[0])


def test_login_for_existing_user_creates_session(
    client: Client, existing_user: User
) -> None:
    response = log_in_by_code(client, existing_user.email)

    assert response.status_code == 200
    payload = response.json()
    assert payload["data"]["user"]["id"]


def test_login_code_email_wording(client: Client, existing_user: User) -> None:
    request_login_code(client, existing_user.email)

    message = mail.outbox[-1]
    code = code_from_last_email(LOGIN_CODE_PATTERN)
    assert message.subject == LOGIN_CODE_EMAIL_SUBJECT
    assert message.body == (
        "Your cardcase login code is:\n"
        "\n"
        f"{code}\n"
        "\n"
        "If you didn't try to log in, you can ignore this email."
    )


def test_requesting_code_while_authenticated_returns_current_session(
    client: Client, existing_user: User
) -> None:
    log_in_by_code(client, existing_user.email)

    response = request_login_code(client, existing_user.email)

    assert response.status_code == 200
    assert response.json()["meta"]["is_authenticated"] is True


def test_new_code_request_invalidates_previous_code(
    client: Client, existing_user: User
) -> None:
    request_login_code(client, existing_user.email)
    stale_code = code_from_last_email(LOGIN_CODE_PATTERN)

    request_login_code(client, existing_user.email)

    response = confirm_login_code(client, stale_code)
    assert response.status_code == 400


def test_code_resend_issues_new_code_and_invalidates_previous(
    client: Client, existing_user: User
) -> None:
    request_login_code(client, existing_user.email)
    stale_code = code_from_last_email(LOGIN_CODE_PATTERN)

    response = _resend_code(client)

    assert response.status_code == 200
    assert code_from_last_email(LOGIN_CODE_PATTERN) != stale_code
    assert confirm_login_code(client, stale_code).status_code == 400


def test_fourth_code_request_in_one_minute_is_rate_limited(
    client: Client, existing_user: User
) -> None:
    for _ in range(3):
        request_login_code(client, existing_user.email)

    response = request_login_code(client, existing_user.email)

    assert response.status_code == 400
    assert response.json()["errors"][0]["code"] == "too_many_login_attempts"


def test_exceeding_max_login_attempts_locks_out_even_the_correct_code(
    client: Client, existing_user: User
) -> None:
    request_login_code(client, existing_user.email)
    real_code = code_from_last_email(LOGIN_CODE_PATTERN)

    for _ in range(allauth_settings.LOGIN_BY_CODE_MAX_ATTEMPTS + 1):
        response = confirm_login_code(client, "000000")

    assert response.status_code == 409
    assert confirm_login_code(client, real_code).status_code == 409


def test_code_expires_after_timeout(client: Client, existing_user: User) -> None:
    request_login_code(client, existing_user.email)
    code = code_from_last_email(LOGIN_CODE_PATTERN)

    with time_machine.travel(
        timedelta(seconds=allauth_settings.LOGIN_BY_CODE_TIMEOUT + 1), tick=True
    ):
        response = confirm_login_code(client, code)

    assert response.status_code == 409
    assert get_session(client).status_code != 200


def test_signup_endpoint_forbidden_when_signup_disabled(
    client: Client, settings: Settings
) -> None:
    settings.ALLOW_SIGNUP = False

    response = _signup(client, NEW_USER_EMAIL, password="a-strong-password-123")

    assert response.status_code == 403
    assert not _new_user_exists()


def test_signup_endpoint_creates_unverified_user_pending_email_verification(
    client: Client,
) -> None:
    response = _signup(client, NEW_USER_EMAIL)

    assert response.status_code == 401
    assert _new_user_exists()
    assert not EmailAddress.objects.get(email=NEW_USER_EMAIL).verified
    flow_ids = [f["id"] for f in response.json()["data"]["flows"]]
    assert "verify_email" in flow_ids


def test_signup_verification_email_wording(client: Client) -> None:
    _signup(client, NEW_USER_EMAIL)

    message = mail.outbox[-1]
    code = code_from_last_email(SIGNUP_CODE_PATTERN)
    assert message.subject == WELCOME_EMAIL_SUBJECT
    assert message.body == (
        "Welcome to cardcase!\n"
        "\n"
        f"Use this code to verify {NEW_USER_EMAIL} and finish signing up:\n"
        "\n"
        f"{code}\n"
        "\n"
        "If this wasn't you, you can ignore this email."
    )


def test_signup_code_email_does_not_escape_email(client: Client) -> None:
    request_login_code(client, "o'neil@example.com")

    assert "verify o'neil@example.com and" in mail.outbox[-1].body


def test_signup_then_verify_email_grants_session(client: Client) -> None:
    response = _signup_and_verify(client, NEW_USER_EMAIL)

    assert response.status_code == 200
    assert response.json()["meta"]["is_authenticated"] is True
    assert get_session(client).status_code == 200


def test_verify_email_with_wrong_code_is_rejected(client: Client) -> None:
    _signup(client, NEW_USER_EMAIL)

    response = _verify_email(client, "ZZZZ-ZZZZ")

    assert response.status_code == 400
    assert get_session(client).status_code == 401


def test_exceeding_max_verify_attempts_locks_out_even_the_correct_code(
    client: Client,
) -> None:
    _signup(client, NEW_USER_EMAIL)
    real_code = code_from_last_email(SIGNUP_CODE_PATTERN)

    for _ in range(allauth_settings.EMAIL_VERIFICATION_BY_CODE_MAX_ATTEMPTS + 1):
        response = _verify_email(client, "ZZZZ-ZZZZ")

    assert response.status_code == 409
    assert _verify_email(client, real_code).status_code == 409


def test_resend_email_verification_issues_new_code_and_invalidates_previous(
    client: Client,
) -> None:
    _signup(client, NEW_USER_EMAIL)
    stale_code = code_from_last_email(SIGNUP_CODE_PATTERN)

    with time_machine.travel(
        timedelta(seconds=EMAIL_VERIFICATION_RESEND_RATE_LIMIT_SECONDS + 1), tick=True
    ):
        response = _resend_email_verification(client)
        new_code = code_from_last_email(SIGNUP_CODE_PATTERN)

        assert response.status_code == 200
        assert new_code != stale_code
        assert _verify_email(client, stale_code).status_code == 400


def test_logout_invalidates_the_session(client: Client, existing_user: User) -> None:
    log_in_by_code(client, existing_user.email)
    assert get_session(client).status_code == 200

    response = _logout(client)

    assert response.status_code == 401
    assert response.json()["meta"]["is_authenticated"] is False
    assert get_session(client).status_code == 401


@pytest.mark.parametrize(
    "path",
    [
        "/auth/password/request",
        "/auth/password/reset",
        "/auth/login",
        "/auth/phone/verify",
        "/auth/phone/verify/resend",
        "/auth/reauthenticate",
        "/account/password/change",
        "/account/email",
        "/account/phone",
        "/tokens/refresh",
        "/config",
    ],
)
def test_unused_headless_routes_are_not_exposed(client: Client, path: str) -> None:
    assert auth.get(client, path).status_code == 404


def test_app_client_is_not_mounted(client: Client) -> None:
    response = client.get("/_allauth/app/v1/auth/session")

    assert response.status_code == 404


def test_django_admin_is_not_mounted(client: Client) -> None:
    response = client.get("/admin/")

    assert response.status_code == 404
