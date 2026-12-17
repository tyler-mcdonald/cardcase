from typing import Any

import pytest
from django.core.exceptions import ValidationError
from django.test import Client

from tests.client import ApiResponse, api, get_session
from users.models import User, validate_time_zone

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("time_zone", ["America/Chicago", "Europe/London", "UTC"])
def test_validate_time_zone_accepts_iana_names(time_zone: str) -> None:
    validate_time_zone(time_zone)


@pytest.mark.parametrize(
    "time_zone", ["Not/AZone", "", "america/chicago", "CST", "Local", "localtime"]
)
def test_validate_time_zone_rejects_non_iana_names(time_zone: str) -> None:
    with pytest.raises(ValidationError):
        validate_time_zone(time_zone)


def _patch_me(client: Client, data: dict[str, Any]) -> ApiResponse:
    return api.patch(client, "/me", data)


def test_new_user_has_no_time_zone(auth_client: Client) -> None:
    assert get_session(auth_client).json()["data"]["user"]["time_zone"] is None


def test_session_returns_the_stored_time_zone(auth_client: Client, user: User) -> None:
    user.time_zone = "America/Chicago"
    user.save(update_fields=["time_zone"])

    session = get_session(auth_client)

    assert session.json()["data"]["user"]["time_zone"] == "America/Chicago"


def test_patch_sets_the_time_zone(auth_client: Client, user: User) -> None:
    response = _patch_me(auth_client, {"time_zone": "Europe/London"})

    assert response.status_code == 200
    assert response.json() == {"time_zone": "Europe/London"}
    user.refresh_from_db()
    assert user.time_zone == "Europe/London"


def test_patch_leaves_other_users_time_zone_untouched(
    auth_client: Client, other_user: User
) -> None:
    _patch_me(auth_client, {"time_zone": "Europe/London"})

    other_user.refresh_from_db()
    assert other_user.time_zone is None


@pytest.mark.parametrize(
    "time_zone", ["Not/AZone", "", "america/chicago", "CST", "Local"]
)
def test_patch_rejects_an_invalid_time_zone(
    auth_client: Client, user: User, time_zone: str
) -> None:
    response = _patch_me(auth_client, {"time_zone": time_zone})

    assert response.status_code == 400
    assert "time_zone" in response.json()
    user.refresh_from_db()
    assert user.time_zone is None


def test_patch_requires_authentication(client: Client) -> None:
    response = _patch_me(client, {"time_zone": "Europe/London"})

    assert response.status_code == 403


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("is_staff", True),
        ("is_superuser", True),
        ("is_demo", True),
        ("email", "attacker@example.com"),
        ("is_active", False),
    ],
)
def test_patch_ignores_protected_fields(
    auth_client: Client, user: User, field: str, value: object
) -> None:
    original = getattr(user, field)

    response = _patch_me(auth_client, {"time_zone": "Europe/London", field: value})

    assert response.status_code == 200
    user.refresh_from_db()
    assert user.time_zone == "Europe/London"
    assert getattr(user, field) == original
