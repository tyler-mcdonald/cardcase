from decimal import Decimal, DefaultContext
from typing import Any, ClassVar

from rest_framework import serializers

from .models import MAX_ACCOUNTS_PER_USER, MAX_TRANSACTION_AMOUNT, Account, Transaction

_AMOUNT_FIELD = Transaction._meta.get_field("amount")


class AccountSerializer(serializers.ModelSerializer[Account]):
    balance = serializers.DecimalField(
        max_digits=DefaultContext.prec, decimal_places=2, required=False
    )
    initial_balance = serializers.DecimalField(
        max_digits=_AMOUNT_FIELD.max_digits,
        decimal_places=_AMOUNT_FIELD.decimal_places,
        min_value=Decimal(0),
        default=Decimal(0),
        write_only=True,
    )

    class Meta:
        model = Account
        fields: ClassVar[list[str]] = [
            "id",
            "name",
            "description",
            "type",
            "brand_domain",
            "expires_on",
            "balance",
            "initial_balance",
            "created_at",
            "updated_at",
        ]
        read_only_fields: ClassVar[list[str]] = ["id", "created_at", "updated_at"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Return fake errors for QA."""
        if attrs.get("description") == "qa-fail":
            raise serializers.ValidationError(
                {"amount": ["QA: bad amount."], "description": ["QA: bad description."]}
            )
        return attrs

    def _create_only[T](self, value: T) -> T:
        if self.instance is not None:
            raise serializers.ValidationError(
                "This field cannot be changed after creation."
            )
        return value

    validate_type = _create_only
    validate_initial_balance = _create_only

    def validate_brand_domain(self, value: str) -> str:
        return value.lower()

    def validate_balance(self, value: Decimal) -> Decimal:
        if self.instance is None:
            raise serializers.ValidationError(
                "Use initial_balance to set the balance when creating an account."
            )
        change = value - self._current_balance(self.instance)
        if abs(change) > MAX_TRANSACTION_AMOUNT:
            raise serializers.ValidationError(
                f"Ensure the balance changes by no more than {MAX_TRANSACTION_AMOUNT}."
            )
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        name = attrs.get("name", "")
        if name == "qa-domain":
            raise serializers.ValidationError({"brand_domain": ["QA: bad brand domain."]})
        if name == "qa-unknown":
            raise serializers.ValidationError({"mystery_field": ["QA: error on an unshown field."]})
        if name == "qa-limit" or (self.instance is None and self._at_account_limit()):
            raise serializers.ValidationError(
                f"You can only have up to {MAX_ACCOUNTS_PER_USER} accounts."
            )
        return attrs

    def create(self, validated_data: dict[str, Any]) -> Account:
        initial_balance = validated_data.pop("initial_balance")
        account = super().create(validated_data)
        account.record_initial_balance(initial_balance)
        return account

    def update(self, instance: Account, validated_data: dict[str, Any]) -> Account:
        balance = validated_data.pop("balance", None)
        account = super().update(instance, validated_data)
        if balance is not None:
            account.adjust_balance(balance - self._current_balance(account))
        return account

    def _current_balance(self, account: Account) -> Decimal:
        return account.balance  # type: ignore[attr-defined, no-any-return]

    def _at_account_limit(self) -> bool:
        user = self.context["request"].user
        return Account.objects.filter(user=user).count() >= MAX_ACCOUNTS_PER_USER


class TransactionAccountSerializer(AccountSerializer):
    class Meta(AccountSerializer.Meta):
        fields: ClassVar[list[str]] = ["id", "name", "type"]


class TransactionSerializer(serializers.ModelSerializer[Transaction]):
    account = TransactionAccountSerializer(read_only=True)

    class Meta:
        model = Transaction
        fields: ClassVar[list[str]] = [
            "id",
            "account",
            "amount",
            "description",
            "occurred_on",
            "created_at",
            "updated_at",
        ]
        read_only_fields: ClassVar[list[str]] = ["id", "created_at", "updated_at"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Return fake errors for QA."""
        if attrs.get("description") == "qa-fail":
            raise serializers.ValidationError(
                {"amount": ["QA: bad amount."], "description": ["QA: bad description."]}
            )
        return attrs
