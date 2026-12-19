ACCOUNT_PAYLOAD: dict[str, str] = {
    "name": "Amazon",
    "type": "gift_card",
    "initial_balance": "0",
}

TRANSACTION_PAYLOAD: dict[str, str] = {"amount": "10.00", "occurred_on": "2026-01-01"}

MALFORMED_IDS: list[str] = [
    "not-a-uuid",
    "12345",
    "11111111-1111-1111-1111-11111111111",
]


def without(payload: dict[str, str], key: str) -> dict[str, str]:
    """Return a copy of `payload` with `key` removed."""
    return {k: v for k, v in payload.items() if k != key}
