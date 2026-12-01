import logging
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from functools import reduce
from itertools import groupby
from operator import or_
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.mail import send_mail
from django.db.models import F, Q, QuerySet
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
    accounts_by_user = groupby(_candidate_accounts(), key=lambda a: a.user)
    for user, accounts in accounts_by_user:
        accounts_to_remind = _accounts_to_remind_now(user, list(accounts))
        if not accounts_to_remind:
            continue
        if _send_reminder_to(user, accounts_to_remind):
            sent += 1
        else:
            failed += 1
    return ReminderRun(sent=sent, failed=failed)


def _send_reminder_to(user: User, accounts: list[Account]) -> bool:
    """Send the reminder and mark the accounts reminded; False if sending failed."""
    try:
        _send_reminder_email(user, accounts)
    except Exception:
        logger.exception("Failed to send expiry reminder to user %s", user.pk)
        return False
    _mark_reminded(accounts)
    return True


def _send_reminder_email(user: User, accounts: list[Account]) -> None:
    """Email the user a reminder listing the accounts."""
    context = _reminder_context(accounts)
    send_mail(
        subject=render_to_string(
            "accounts/email/expiry_reminder_subject.txt", context
        ).strip(),
        message=render_to_string("accounts/email/expiry_reminder_message.txt", context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
    )


def _candidate_accounts() -> QuerySet[Account]:
    """Unreminded accounts of eligible users that may be in the window in any time zone."""
    utc_today = timezone.now().date()
    return (
        Account.objects.filter(
            user__in=User.objects.emailable(),
            expires_on__range=(
                utc_today - MAX_TIME_ZONE_DATE_SHIFT,
                utc_today + REMINDER_WINDOW + MAX_TIME_ZONE_DATE_SHIFT,
            ),
        )
        .exclude(reminded_expires_on=F("expires_on"))
        .select_related("user")
        .order_by("user_id", "expires_on", "name")
    )


def _accounts_to_remind_now(user: User, accounts: list[Account]) -> list[Account]:
    """Accounts expiring within the window by the user's local date, once past send time."""
    local_now = _local_now(user)
    if local_now is None:
        return []
    is_before_send_time = local_now.time() < reminder_send_time(user)
    if is_before_send_time:
        return []
    local_today = local_now.date()
    return [
        account
        for account in accounts
        if account.expires_on is not None
        and local_today <= account.expires_on <= local_today + REMINDER_WINDOW
    ]


def _local_now(user: User) -> datetime | None:
    """Current time in the user's time zone, or None if it's invalid."""
    try:
        return timezone.now().astimezone(ZoneInfo(user.time_zone or "UTC"))
    except (ValueError, ZoneInfoNotFoundError):
        logger.exception("Invalid time zone for user %s", user.pk)
        return None


def _reminder_context(accounts: list[Account]) -> dict[str, Any]:
    """Template context for a reminder email about the given accounts."""
    return {
        "accounts": accounts,
        "window_days": REMINDER_WINDOW.days,
        "accounts_url": f"{settings.FRONTEND_URL}/",
    }


def _mark_reminded(accounts: list[Account]) -> None:
    """Mark the accounts reminded, skipping any whose expiry changed since loading."""
    unchanged = reduce(
        or_, (Q(pk=account.pk, expires_on=account.expires_on) for account in accounts)
    )
    Account.objects.filter(unchanged).update(reminded_expires_on=F("expires_on"))
