import pytest
from django.core.management import CommandError, call_command
from django.test import Client
from pytest_django import Settings

from accounts.models import Account, Transaction
from devtools.dataset import DEV_DATASET
from tests.auth import log_in_by_code
from tests.client import get_session
from users.models import User

EMAIL = "dev@example.com"

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def debug(settings: Settings) -> None:
    settings.DEBUG = True


def test_seed_dev_creates_user_and_accounts() -> None:
    call_command("seed_dev", email=EMAIL)

    user = User.objects.get(email=EMAIL)
    assert Account.objects.filter(user=user).exists()


def test_seed_dev_uses_existing_user(user: User) -> None:
    call_command("seed_dev", email=user.email)

    assert User.objects.count() == 1
    assert Account.objects.filter(user=user).count() == len(DEV_DATASET)


def test_seed_dev_is_idempotent() -> None:
    call_command("seed_dev", email=EMAIL)
    call_command("seed_dev", email=EMAIL)

    assert User.objects.count() == 1
    assert Account.objects.count() == len(DEV_DATASET)


def test_seed_dev_creates_more_than_one_page_of_transactions(
    settings: Settings,
) -> None:
    call_command("seed_dev", email=EMAIL)

    page_size = settings.REST_FRAMEWORK["PAGE_SIZE"]
    assert Transaction.objects.filter(account__user__email=EMAIL).count() > page_size


def test_seed_dev_does_not_duplicate_transactions() -> None:
    call_command("seed_dev", email=EMAIL)
    seeded_count = Transaction.objects.count()

    call_command("seed_dev", email=EMAIL)

    assert Transaction.objects.count() == seeded_count


def test_seed_dev_requires_debug(settings: Settings) -> None:
    settings.DEBUG = False

    with pytest.raises(CommandError):
        call_command("seed_dev", email=EMAIL)

    assert not User.objects.exists()


def test_seed_dev_user_can_log_in_by_code(client: Client) -> None:
    call_command("seed_dev", email=EMAIL)

    log_in_by_code(client, EMAIL)

    assert get_session(client).status_code == 200
