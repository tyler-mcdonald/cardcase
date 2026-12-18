from collections.abc import Callable, Sequence

import pytest
from django.core.cache import cache
from django.core.mail import EmailMessage
from django.core.mail.backends.locmem import EmailBackend
from django.test import Client

from tests.client import ClientFactory
from users.models import User


@pytest.fixture
def make_client() -> ClientFactory:
    """Return a factory for test clients with their own sessions."""

    def make(
        *, csrf_checks: bool = True, headers: dict[str, str] | None = None
    ) -> Client:
        """Make a client, enforcing CSRF checks unless `csrf_checks` is False."""
        return Client(enforce_csrf_checks=csrf_checks, headers=headers)

    return make


@pytest.fixture
def client(make_client: ClientFactory) -> Client:
    """A client that enforces CSRF checks."""
    return make_client()


@pytest.fixture
def other_client(make_client: ClientFactory) -> Client:
    """A second client with its own session, for comparing independent requests."""
    return make_client()


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    cache.clear()


@pytest.fixture
def user(db: None) -> User:
    return User.objects.create_user(email="owner@example.com")


@pytest.fixture
def other_user(db: None) -> User:
    return User.objects.create_user(email="other@example.com")


@pytest.fixture
def auth_client(client: Client, user: User) -> Client:
    client.force_login(user)
    return client


@pytest.fixture
def fail_email_send(monkeypatch: pytest.MonkeyPatch) -> Callable[[str | None], None]:
    """Return a function that makes sends to `recipient`, or every send, fail."""

    def fail_sends_to(recipient: str | None = None) -> None:
        """Make sends to `recipient`, or every send when it is None, raise."""
        original = EmailBackend.send_messages

        def send(self: EmailBackend, messages: Sequence[EmailMessage]) -> int:
            """Raise if a message goes to `recipient`, otherwise send as usual."""
            if recipient is None or any(recipient in m.to for m in messages):
                raise RuntimeError("send failed")
            return original(self, messages)

        monkeypatch.setattr(EmailBackend, "send_messages", send)

    return fail_sends_to
