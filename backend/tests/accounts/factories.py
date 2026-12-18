from accounts.models import Account, Transaction
from tests.accounts.payloads import TRANSACTION_PAYLOAD
from users.models import User


def create_account(owner: User, **overrides: object) -> Account:
    defaults: dict[str, object] = {"name": "Amazon", "type": Account.Type.GIFT_CARD}
    defaults.update(overrides)
    return Account.objects.create(user=owner, **defaults)


def create_accounts(owner: User, count: int) -> list[Account]:
    return Account.objects.bulk_create(
        [
            Account(user=owner, name=f"Account {i}", type=Account.Type.GIFT_CARD)
            for i in range(count)
        ]
    )


def create_transaction(account: Account, **overrides: object) -> Transaction:
    defaults: dict[str, object] = {**TRANSACTION_PAYLOAD}
    defaults.update(overrides)
    return Transaction.objects.create(account=account, **defaults)


def create_transactions(account: Account, count: int) -> list[Transaction]:
    """Bulk-create `count` transactions on `account`."""
    return Transaction.objects.bulk_create(
        [
            Transaction(account=account, **{**TRANSACTION_PAYLOAD, "amount": "1.00"})
            for _ in range(count)
        ]
    )
