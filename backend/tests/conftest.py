from collections.abc import Callable, Sequence

import pytest
from django.core.cache import cache
from django.core.mail import EmailMessage
from django.core.mail.backends.locmem import EmailBackend
from django.test import Client

from users.models import User


@pytest.fixture
def client() -> Client:
    return Client(enforce_csrf_checks=True)


@pytest.fixture
def other_client() -> Client:
    """A second client with its own session, for comparing independent requests."""
    return Client(enforce_csrf_checks=True)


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
