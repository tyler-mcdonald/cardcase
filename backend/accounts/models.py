import uuid
from decimal import Decimal
from typing import ClassVar, Self

from django.conf import settings
from django.core.validators import DomainNameValidator
from django.db import models
from django.db.models.functions import Coalesce
from django.utils import timezone

MAX_ACCOUNTS_PER_USER = 250
MAX_TRANSACTION_AMOUNT = Decimal("99_999_999.99")


class AccountQuerySet(models.QuerySet["Account"]):
    def with_balance(self) -> Self:
        """Annotate each account with `balance`, the sum of its transactions."""
        transactions_total = (
            Transaction.objects.filter(account=models.OuterRef("pk"))
            .order_by()
            .values("account")
            .annotate(total=models.Sum("amount"))
            .values("total")
        )
        return self.annotate(
            balance=Coalesce(
                models.Subquery(transactions_total),
                models.Value(0, output_field=models.DecimalField()),
            )
        )


_AccountManagerBase = models.Manager.from_queryset(AccountQuerySet)


class AccountManager(_AccountManagerBase["Account"]):
    def get_queryset(self) -> models.QuerySet["Account"]:
        return super().get_queryset().filter(deleted_at__isnull=True)


class Account(models.Model):
    class Type(models.TextChoices):
        GIFT_CARD = "gift_card", "Gift card"
        FLIGHT_CREDIT = "flight_credit", "Flight credit"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="accounts"
    )
    name = models.CharField(max_length=255)
    description = models.CharField(max_length=1000, blank=True, default="")
    type = models.CharField(max_length=20, choices=Type.choices)
    # 253 is the longest a domain name can be in text form (RFC 1035).
    brand_domain = models.CharField(
        max_length=253, blank=True, default="", validators=[DomainNameValidator()]
    )
    expires_on = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    objects: ClassVar[AccountManager] = AccountManager()
    all_objects: ClassVar[models.Manager["Account"]] = models.Manager()

    class Meta:
        ordering: ClassVar[list[str]] = ["-created_at", "-id"]

    def __str__(self) -> str:
        return self.name

    def soft_delete(self) -> None:
        self.deleted_at = timezone.now()
        self.save(update_fields=["deleted_at", "updated_at"])

    def record_initial_balance(self, amount: Decimal) -> None:
        self._record_transaction(amount, "Initial balance")

    def adjust_balance(self, change: Decimal) -> None:
        self._record_transaction(change, "Manual Balance Adjustment")

    def _record_transaction(self, amount: Decimal, description: str) -> None:
        """Record a transaction dated today, skipping zero amounts."""
        if amount != 0:
            Transaction.objects.create(
                account=self,
                amount=amount,
                description=description,
                occurred_on=timezone.localdate(),
            )


class ExpiryReminder(models.Model):
    """A reminder sent about an account's expiry date."""

    class Kind(models.TextChoices):
        THIRTY_DAYS = "30_days", "30 days before"

    class Channel(models.TextChoices):
        EMAIL = "email", "Email"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        Account, on_delete=models.CASCADE, related_name="expiry_reminders"
    )
    expires_on = models.DateField()
    kind = models.CharField(max_length=20, choices=Kind.choices)
    channel = models.CharField(max_length=20, choices=Channel.choices)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(
                fields=["account", "expires_on", "kind", "channel"],
                name="unique_expiry_reminder",
            )
        ]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.channel} reminder for {self.account}"


class Transaction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        Account, on_delete=models.CASCADE, related_name="transactions"
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    description = models.CharField(max_length=1000, blank=True, default="")
    occurred_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering: ClassVar[list[str]] = ["-occurred_on", "-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.amount} on {self.account}"
