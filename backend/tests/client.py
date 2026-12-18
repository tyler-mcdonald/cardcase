import json
from functools import partial
from typing import Any, Protocol, cast

from django.conf import settings
from django.db.models import Model
from django.test import Client


def page_size() -> int:
    """The API's default page size."""
    return cast(int, settings.REST_FRAMEWORK["PAGE_SIZE"])


class ClientFactory(Protocol):
    """Makes a test client, enforcing CSRF checks unless told not to."""

    def __call__(
        self, *, csrf_checks: bool = True, headers: dict[str, str] | None = None
    ) -> Client: ...


class ApiResponse(Protocol):
    """The parts of a test client response the API tests read."""

    status_code: int

    def json(self) -> Any: ...


AUTH_BASE = "/_allauth/browser/v1"
API_BASE = "/v1"


def _get(client: Client, path: str, base: str) -> ApiResponse:
    return client.get(f"{base}{path}")


def csrf_token(client: Client) -> str:
    if "csrftoken" not in client.cookies:
        get_session(client)
    return client.cookies["csrftoken"].value


def _post(client: Client, path: str, data: dict[str, Any], base: str) -> ApiResponse:
    return client.post(
        f"{base}{path}",
        data=json.dumps(data),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=csrf_token(client),
    )


def _patch(client: Client, path: str, data: dict[str, Any], base: str) -> ApiResponse:
    return client.patch(
        f"{base}{path}",
        data=json.dumps(data),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=csrf_token(client),
    )


def _delete(client: Client, path: str, base: str) -> ApiResponse:
    return client.delete(
        f"{base}{path}",
        HTTP_X_CSRFTOKEN=csrf_token(client),
    )


def results(response: ApiResponse) -> list[dict[str, Any]]:
    return cast(list[dict[str, Any]], response.json()["results"])


def result_ids(response: ApiResponse) -> list[str]:
    return [result["id"] for result in results(response)]


def ids(*objects: Model) -> list[str]:
    return [str(obj.pk) for obj in objects]


def get_session(client: Client) -> ApiResponse:
    return _get(client, "/auth/session", base=AUTH_BASE)


class ScopedClient:
    def __init__(self, base: str) -> None:
        self.get = partial(_get, base=base)
        self.post = partial(_post, base=base)
        self.patch = partial(_patch, base=base)
        self.delete = partial(_delete, base=base)


def scoped(base: str) -> ScopedClient:
    return ScopedClient(base)


api = scoped(API_BASE)
auth = scoped(AUTH_BASE)
