import pytest
from django.db import DatabaseError

from accounts.models import Transaction


@pytest.fixture
def fail_transaction_create(monkeypatch: pytest.MonkeyPatch) -> None:
    """Make every transaction write raise a database error."""

    def fail(*args: object, **kwargs: object) -> None:
        """Raise a database error."""
        raise DatabaseError("boom")

    monkeypatch.setattr(Transaction.objects, "create", fail)
