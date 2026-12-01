from unittest.mock import Mock

import pytest
from django.test import Client
from pytest_django import Settings

from accounts import views
from accounts.reminders import ReminderRunResult
from tests.client import ApiResponse

URL = "/v1/expiry-reminders/run"
SECRET = "test-cron-secret"


@pytest.fixture
def run_reminders(monkeypatch: pytest.MonkeyPatch, settings: Settings) -> Mock:
    settings.CRON_SECRET = SECRET
    mock = Mock(return_value=ReminderRunResult(sent=2, failed=0))
    monkeypatch.setattr(views, "send_expiry_reminders", mock)
    return mock


def _post(
    client: Client, authorization: str | None = f"Bearer {SECRET}"
) -> ApiResponse:
    headers = {} if authorization is None else {"Authorization": authorization}
    return client.post(URL, headers=headers)


def test_runs_reminders_and_returns_counts(client: Client, run_reminders: Mock) -> None:
    response = _post(client)

    assert response.status_code == 200
    assert response.json() == {"sent": 2, "failed": 0}
    run_reminders.assert_called_once_with()


def test_accepts_lowercase_bearer_scheme(client: Client, run_reminders: Mock) -> None:
    response = _post(client, f"bearer {SECRET}")

    assert response.status_code == 200


def test_returns_error_when_any_reminder_fails(
    client: Client, run_reminders: Mock
) -> None:
    run_reminders.return_value = ReminderRunResult(sent=1, failed=1)

    response = _post(client)

    assert response.status_code == 500
    assert response.json() == {"sent": 1, "failed": 1}


@pytest.mark.parametrize(
    "authorization",
    [None, "", "Bearer ", "Bearer wrong-secret", SECRET, f"Token {SECRET}"],
)
def test_rejects_requests_without_the_secret(
    client: Client, run_reminders: Mock, authorization: str | None
) -> None:
    response = _post(client, authorization)

    assert response.status_code == 403
    run_reminders.assert_not_called()


@pytest.mark.parametrize("authorization", ["Bearer ", "Bearer anything"])
def test_rejects_every_request_when_no_secret_is_configured(
    client: Client,
    run_reminders: Mock,
    settings: Settings,
    authorization: str,
) -> None:
    settings.CRON_SECRET = ""

    response = _post(client, authorization)

    assert response.status_code == 403
    run_reminders.assert_not_called()


def test_rejects_get(client: Client, run_reminders: Mock) -> None:
    response = client.get(URL, headers={"Authorization": f"Bearer {SECRET}"})

    assert response.status_code == 405
    run_reminders.assert_not_called()
