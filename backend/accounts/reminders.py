import logging
from dataclasses import dataclass
from datetime import date, time, timedelta
from decimal import Decimal
from itertools import groupby
from zoneinfo import ZoneInfo

from allauth.account.models import EmailAddress
from django.conf import settings
from django.core.mail import send_mail
from django.db.models import F, QuerySet
from django.template.loader import render_to_string
from django.utils import timezone

from users.models import User

from .models import Account

logger = logging.getLogger(__name__)

REMINDER_WINDOW = timedelta(days=30)
# In each user's local time zone, not UTC.
REMINDER_SEND_TIME = time(19, 0)
# A user's local date is at most a day either side of the UTC date, so the query
# widens its window by this much and each user's exact window is applied later.
MAX_TIME_ZONE_DATE_SHIFT = timedelta(days=1)


@dataclass(frozen=True)
class ReminderRun:
    """Counts of reminder emails sent and failed in one run."""

    sent: int
    failed: int


def reminder_send_time(user: User) -> time:
    """Local time of day at which the user's reminders send."""
    return REMINDER_SEND_TIME


def send_expiry_reminders() -> ReminderRun:
    """Email each eligible user about their accounts expiring soon."""
    sent = failed = 0
    for user, accounts in groupby(_candidate_accounts(), key=lambda a: a.user):
        outcome = _remind_user(user, list(accounts))
        sent += outcome is True
        failed += outcome is False
    return ReminderRun(sent=sent, failed=failed)


def _remind_user(user: User, accounts: list[Account]) -> bool | None:
    """Send the user's due reminder; True if sent, False if failed, None if not due."""
    try:
        local_now = timezone.now().astimezone(ZoneInfo(user.time_zone or "UTC"))
        if local_now.time() < reminder_send_time(user):
            return None
        due = _due_accounts(accounts, local_now.date())
        if not due:
            return None
        _send_reminder(user, due)
    except Exception:
        logger.exception("Failed to send expiry reminder to user %s", user.pk)
        return False
    _mark_reminded(due)
    return True


def _candidate_accounts() -> QuerySet[Account]:
    """Unreminded accounts of eligible users that may be due in any time zone."""
    utc_today = timezone.now().date()
    verified_users = EmailAddress.objects.filter(
        verified=True, email__iexact=F("user__email")
    ).values("user")
    return (
        Account.objects.with_balance()
        .filter(
            user__is_active=True,
            user__is_demo=False,
            user__in=verified_users,
            expires_on__range=(
                utc_today - MAX_TIME_ZONE_DATE_SHIFT,
                utc_today + REMINDER_WINDOW + MAX_TIME_ZONE_DATE_SHIFT,
            ),
        )
        .exclude(reminded_expires_on=F("expires_on"))
        .select_related("user")
        .order_by("user_id", "expires_on", "name")
    )


def _due_accounts(accounts: list[Account], local_today: date) -> list[Account]:
    return [
        account
        for account in accounts
        if account.expires_on is not None
        and local_today <= account.expires_on <= local_today + REMINDER_WINDOW
    ]


def _send_reminder(user: User, accounts: list[Account]) -> None:
    context = {
        "accounts": [
            {
                "name": account.name,
                "expires_on": account.expires_on,
                "balance": _format_usd(account.balance),  # type: ignore[attr-defined]
            }
            for account in accounts
        ],
        "accounts_url": f"{settings.FRONTEND_URL}/",
    }
    send_mail(
        subject=render_to_string(
            "accounts/email/expiry_reminder_subject.txt", context
        ).strip(),
        message=render_to_string("accounts/email/expiry_reminder_message.txt", context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
    )


def _format_usd(amount: Decimal) -> str:
    sign = "-" if amount < 0 else ""
    return f"{sign}${abs(amount):,.2f}"


def _mark_reminded(accounts: list[Account]) -> None:
    for account in accounts:
        Account.objects.filter(pk=account.pk, expires_on=account.expires_on).update(
            reminded_expires_on=account.expires_on
        )
