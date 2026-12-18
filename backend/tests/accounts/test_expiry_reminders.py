from collections.abc import Iterator
from datetime import UTC, date, datetime
from io import StringIO
from typing import Any

import pytest
import time_machine
from allauth.account.models import EmailAddress
from django.core import mail
from django.core.mail.backends.locmem import EmailBackend
from django.core.management import CommandError, call_command

from accounts.models import Account, ExpiryReminder
from accounts.reminders import ReminderRun, reminder_send_time, send_expiry_reminders
from tests.accounts.factories import create_account
from users.models import User

pytestmark = pytest.mark.django_db

NOW = datetime(2026, 3, 4, 19, 0, tzinfo=UTC)
TODAY = date(2026, 3, 4)


@pytest.fixture(autouse=True)
def _frozen_time() -> Iterator[None]:
    with time_machine.travel(NOW, tick=False):
        yield


def _verify(user: User) -> User:
    EmailAddress.objects.create(
        user=user, email=user.email, verified=True, primary=True
    )
    return user


@pytest.fixture
def owner(user: User) -> User:
    return _verify(user)


@pytest.fixture
def interleaved_due_accounts(owner: User, other_user: User) -> dict[str, set[str]]:
    """Due accounts of three users, mixed in creation order and due date."""
    _verify(other_user)
    third = _verify(User.objects.create_user(email="third@example.com"))
    for account_owner, name, day in [
        (owner, "Owner March 10", 10),
        (other_user, "Other March 5", 5),
        (third, "Third March 20", 20),
        (owner, "Owner March 6", 6),
        (other_user, "Other March 25", 25),
        (third, "Third March 7", 7),
        (owner, "Owner March 30", 30),
        (other_user, "Other March 8", 8),
    ]:
        create_account(account_owner, name=name, expires_on=date(2026, 3, day))
    return {
        owner.email: {"Owner March 6", "Owner March 10", "Owner March 30"},
        other_user.email: {"Other March 5", "Other March 8", "Other March 25"},
        third.email: {"Third March 7", "Third March 20"},
    }


def _reminded(account: Account) -> list[date]:
    return list(
        account.expiry_reminders.order_by("expires_on").values_list(
            "expires_on", flat=True
        )
    )


def _fail_sends(monkeypatch: pytest.MonkeyPatch, failing_email: str) -> None:
    original = EmailBackend.send_messages

    def send(self: EmailBackend, messages: Any) -> int:
        if any(failing_email in message.to for message in messages):
            raise RuntimeError("send failed")
        return original(self, messages)

    monkeypatch.setattr(EmailBackend, "send_messages", send)


def test_send_time_is_7pm(owner: User) -> None:
    assert reminder_send_time(owner).hour == 19
    assert reminder_send_time(owner).minute == 0


@pytest.mark.parametrize("expires_on", [TODAY, date(2026, 4, 3)])
def test_reminds_about_accounts_at_the_window_edges(
    owner: User, expires_on: date
) -> None:
    account = create_account(owner, expires_on=expires_on)

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)
    assert mail.outbox[0].to == [owner.email]
    assert _reminded(account) == [expires_on]


@pytest.mark.parametrize("expires_on", [date(2026, 3, 3), date(2026, 4, 4), None])
def test_skips_accounts_outside_the_window(
    owner: User, expires_on: date | None
) -> None:
    create_account(owner, expires_on=expires_on)

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)
    assert mail.outbox == []


def test_skips_deleted_accounts(owner: User) -> None:
    create_account(owner, expires_on=TODAY).soft_delete()

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)


def test_marks_every_reminded_account(owner: User) -> None:
    first = create_account(owner, expires_on=TODAY)
    second = create_account(owner, expires_on=date(2026, 3, 20))

    send_expiry_reminders()

    assert _reminded(first) == [TODAY]
    assert _reminded(second) == [date(2026, 3, 20)]


def test_reminds_once_per_expiry_date(owner: User) -> None:
    create_account(owner, expires_on=TODAY)

    send_expiry_reminders()

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)
    assert len(mail.outbox) == 1


def test_reminds_again_after_expiry_date_changes(owner: User) -> None:
    account = create_account(owner, expires_on=TODAY)
    send_expiry_reminders()
    account.expires_on = date(2026, 3, 10)
    account.save()

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)
    assert _reminded(account) == [TODAY, date(2026, 3, 10)]


def test_waits_until_the_users_local_send_time(owner: User) -> None:
    owner.time_zone = "America/Chicago"
    owner.save(update_fields=["time_zone"])
    create_account(owner, expires_on=TODAY)

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)

    with time_machine.travel(datetime(2026, 3, 5, 1, 0, tzinfo=UTC), tick=False):
        assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)


def test_uses_utc_when_no_time_zone_is_stored(owner: User) -> None:
    create_account(owner, expires_on=TODAY)

    with time_machine.travel(datetime(2026, 3, 4, 18, 59, tzinfo=UTC), tick=False):
        assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)


def test_uses_the_users_local_date_for_the_window(owner: User) -> None:
    owner.time_zone = "America/Chicago"
    owner.save(update_fields=["time_zone"])
    create_account(owner, name="Local today", expires_on=TODAY)
    create_account(owner, name="Past local window", expires_on=date(2026, 4, 4))

    with time_machine.travel(datetime(2026, 3, 5, 1, 0, tzinfo=UTC), tick=False):
        assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)

    assert "Local today" in mail.outbox[0].body
    assert "Past local window" not in mail.outbox[0].body


def test_sends_one_email_listing_accounts_soonest_first(owner: User) -> None:
    create_account(owner, name="Delta", expires_on=date(2026, 3, 20))
    create_account(owner, name="Amazon", expires_on=date(2026, 3, 6))

    send_expiry_reminders()

    assert len(mail.outbox) == 1
    assert mail.outbox[0].subject == "Some of your accounts expire soon"
    assert mail.outbox[0].body == (
        "You have 2 accounts that expire soon:\n"
        "\n- Amazon expires on March 6, 2026"
        "\n- Delta expires on March 20, 2026\n"
        "\nLog in to view your accounts: http://localhost:3000/\n"
    )


def test_uses_singular_wording_for_one_account(owner: User) -> None:
    create_account(owner, expires_on=TODAY)

    send_expiry_reminders()

    assert mail.outbox[0].subject == "One of your accounts expires soon"
    assert "You have 1 account that expires soon:" in mail.outbox[0].body


@pytest.mark.parametrize(
    "change",
    [{"is_demo": True}, {"is_active": False}],
)
def test_skips_ineligible_users(owner: User, change: dict[str, bool]) -> None:
    User.objects.filter(pk=owner.pk).update(**change)
    create_account(owner, expires_on=TODAY)

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)


def test_skips_users_with_unverified_email(user: User) -> None:
    EmailAddress.objects.create(user=user, email=user.email, verified=False)
    create_account(user, expires_on=TODAY)

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)


def test_skips_users_with_unverified_primary_email(user: User) -> None:
    """A verified secondary address doesn't make the main email remindable."""
    EmailAddress.objects.create(user=user, email=user.email, verified=False)
    EmailAddress.objects.create(
        user=user, email="secondary@example.com", verified=True, primary=True
    )
    create_account(user, expires_on=TODAY)

    assert send_expiry_reminders() == ReminderRun(sent=0, failed=0)


def test_sends_each_user_exactly_one_email(
    interleaved_due_accounts: dict[str, set[str]],
) -> None:
    """Interleaved accounts of several users still yield one email per user."""
    assert send_expiry_reminders() == ReminderRun(sent=3, failed=0)
    recipients = sorted(message.to for message in mail.outbox)
    assert len(mail.outbox) == len(interleaved_due_accounts)
    assert recipients == sorted([email] for email in interleaved_due_accounts)


def test_each_email_lists_only_its_users_accounts(
    interleaved_due_accounts: dict[str, set[str]],
) -> None:
    """Every due account appears only in its own user's email."""
    all_names = set().union(*interleaved_due_accounts.values())

    send_expiry_reminders()

    assert all(len(message.to) == 1 for message in mail.outbox)
    listed = {
        message.to[0]: {
            name for name in all_names if f"- {name} expires" in message.body
        }
        for message in mail.outbox
    }
    assert listed == interleaved_due_accounts


def test_failed_send_is_counted_and_does_not_stop_others(
    owner: User, other_user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    _verify(other_user)
    failing = create_account(owner, expires_on=TODAY)
    create_account(other_user, expires_on=TODAY)
    _fail_sends(monkeypatch, owner.email)

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=1)
    assert mail.outbox[0].to == [other_user.email]
    assert _reminded(failing) == []


def test_invalid_time_zone_is_skipped_and_does_not_stop_others(
    owner: User, other_user: User
) -> None:
    _verify(other_user)
    User.objects.filter(pk=owner.pk).update(time_zone="Not/AZone")
    failing = create_account(owner, expires_on=TODAY)
    create_account(other_user, expires_on=TODAY)

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)
    assert mail.outbox[0].to == [other_user.email]
    assert _reminded(failing) == []


def test_records_the_reminded_expiry_when_it_changes_during_send(
    owner: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    account = create_account(owner, expires_on=TODAY)
    original = EmailBackend.send_messages

    def send(self: EmailBackend, messages: Any) -> int:
        Account.objects.filter(pk=account.pk).update(expires_on=date(2026, 3, 10))
        return original(self, messages)

    monkeypatch.setattr(EmailBackend, "send_messages", send)

    assert send_expiry_reminders() == ReminderRun(sent=1, failed=0)
    assert _reminded(account) == [TODAY]


def test_records_an_email_reminder(owner: User) -> None:
    account = create_account(owner, expires_on=TODAY)

    send_expiry_reminders()

    reminder = account.expiry_reminders.get()
    assert reminder.channel == ExpiryReminder.Channel.EMAIL


def test_command_prints_counts(owner: User) -> None:
    create_account(owner, expires_on=TODAY)
    out = StringIO()

    call_command("send_expiry_reminders", stdout=out)

    assert out.getvalue().strip() == "Expiry reminders: 1 sent, 0 failed."


def test_command_fails_after_sending_the_rest_when_a_reminder_fails(
    owner: User, other_user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    _verify(other_user)
    create_account(owner, expires_on=TODAY)
    create_account(other_user, expires_on=TODAY)
    _fail_sends(monkeypatch, owner.email)
    out = StringIO()

    with pytest.raises(CommandError, match="1 expiry reminder emails failed"):
        call_command("send_expiry_reminders", stdout=out)

    assert out.getvalue().strip() == "Expiry reminders: 1 sent, 1 failed."
    assert mail.outbox[0].to == [other_user.email]
