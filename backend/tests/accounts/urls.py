from uuid import UUID

ACCOUNTS_URL = "/accounts"
TRANSACTIONS_URL = "/transactions"


def account_url(account_id: UUID | str) -> str:
    """Path of one account."""
    return f"{ACCOUNTS_URL}/{account_id}"


def transaction_list_url(account_id: UUID | str) -> str:
    """Path of an account's transactions collection."""
    return f"{account_url(account_id)}/transactions"


def transaction_detail_url(account_id: UUID | str, transaction_id: UUID | str) -> str:
    """Path of one transaction on an account."""
    return f"{transaction_list_url(account_id)}/{transaction_id}"
