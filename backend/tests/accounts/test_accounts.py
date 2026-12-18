import threading
import time
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

import pytest
import time_machine
from django.db import DatabaseError, connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from accounts.models import (
    MAX_ACCOUNTS_PER_USER,
    MAX_TRANSACTION_AMOUNT,
    Account,
    Transaction,
)
from tests.accounts.client import delete, get, patch, post, post_account
from tests.accounts.factories import (
    create_account,
    create_accounts,
    create_transaction,
)
from tests.client import ApiResponse, csrf_token
from users.models import User

SLOW_QUERY_SECONDS = 0.02


def _slow_query(execute: Callable[..., Any], *args: Any) -> Any:
    """Run a query after a short delay, so concurrent requests overlap."""
    time.sleep(SLOW_QUERY_SECONDS)
    return execute(*args)


def send_concurrently(
    user: User, requests: Sequence[Callable[[Client], ApiResponse]]
) -> list[ApiResponse]:
    """Send each request as the user from its own thread and DB connection at once."""
    clients = [Client(enforce_csrf_checks=True) for _ in requests]
    for client in clients:
        client.force_login(user)
        csrf_token(client)
    barrier = threading.Barrier(len(requests))
    responses: list[ApiResponse | None] = [None] * len(requests)

    def send(index: int) -> None:
        """Wait for the other threads, then send this thread's request."""
        try:
            with connection.execute_wrapper(_slow_query):
                barrier.wait()
                responses[index] = requests[index](clients[index])
        finally:
            connection.close()

    threads = [threading.Thread(target=send, args=(i,)) for i in range(len(requests))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return [response for response in responses if response is not None]


@pytest.mark.django_db
def test_create_account_success(auth_client: Client, user: User) -> None:
    response = post(
        auth_client,
        "/accounts",
        {
            "name": "Amazon",
            "description": "Birthday gift",
            "type": "gift_card",
            "expires_on": "2027-01-01",
            "initial_balance": "0",
        },
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["name"] == "Amazon"
    assert payload["description"] == "Birthday gift"
    assert payload["type"] == "gift_card"
    assert payload["expires_on"] == "2027-01-01"
    assert payload["id"]

    account = Account.objects.get(id=payload["id"])
    assert account.user == user


@pytest.mark.django_db
def test_create_account_defaults_expires_on_to_null(
    auth_client: Client,
) -> None:
    response = post(
        auth_client,
        "/accounts",
        {"name": "Delta", "type": "gift_card", "initial_balance": "0"},
    )

    assert response.status_code == 201
    assert response.json()["expires_on"] is None


@pytest.mark.django_db
@pytest.mark.parametrize(
    "payload",
    [
        {"type": "gift_card", "initial_balance": "0"},
        {"name": "Amazon", "initial_balance": "0"},
        {"name": "Amazon", "type": "not_a_real_type", "initial_balance": "0"},
        {"name": "Amazon", "type": "gift_card", "initial_balance": "-0.01"},
        {"name": "Amazon", "type": "gift_card", "initial_balance": "1.001"},
        {"name": "Amazon", "type": "gift_card", "initial_balance": "100000000.00"},
        {"name": "Amazon", "type": "gift_card", "initial_balance": "abc"},
    ],
)
def test_create_account_validation_errors(
    auth_client: Client, user: User, payload: dict[str, str]
) -> None:
    response = post(auth_client, "/accounts", payload)
    assert response.status_code == 400
    assert not Account.objects.filter(user=user).exists()


@pytest.mark.django_db
def test_create_account_with_initial_balance_creates_transaction(
    auth_client: Client,
) -> None:
    with time_machine.travel(datetime(2026, 3, 4, 12, tzinfo=UTC), tick=False):
        response = post(
            auth_client,
            "/accounts",
            {"name": "Amazon", "type": "gift_card", "initial_balance": "100.00"},
        )

    assert response.status_code == 201
    payload = response.json()
    assert payload["balance"] == "100.00"
    assert "initial_balance" not in payload
    transactions = Transaction.objects.filter(account_id=payload["id"])
    assert [(t.amount, t.description, t.occurred_on) for t in transactions] == [
        (Decimal("100.00"), "Initial balance", date(2026, 3, 4))
    ]


@pytest.mark.django_db
@pytest.mark.parametrize("extra", [{}, {"initial_balance": "0"}])
def test_create_account_with_zero_or_omitted_initial_balance_creates_no_transaction(
    auth_client: Client, extra: dict[str, str]
) -> None:
    response = post(
        auth_client, "/accounts", {"name": "Amazon", "type": "gift_card", **extra}
    )

    assert response.status_code == 201
    assert response.json()["balance"] == "0.00"
    assert not Transaction.objects.filter(account_id=response.json()["id"]).exists()


@pytest.mark.django_db
def test_create_account_is_rolled_back_when_initial_transaction_fails(
    auth_client: Client, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*args: object, **kwargs: object) -> None:
        raise DatabaseError("boom")

    monkeypatch.setattr(Transaction.objects, "create", fail)

    with pytest.raises(DatabaseError):
        post(
            auth_client,
            "/accounts",
            {"name": "Amazon", "type": "gift_card", "initial_balance": "10.00"},
        )

    assert not Account.objects.filter(user=user).exists()


@pytest.mark.django_db
def test_update_rejects_initial_balance(auth_client: Client, user: User) -> None:
    account = create_account(user)

    response = patch(
        auth_client, f"/accounts/{account.id}", {"initial_balance": "50.00"}
    )

    assert response.status_code == 400
    assert get(auth_client, f"/accounts/{account.id}").json()["balance"] == "0.00"


@pytest.mark.django_db
def test_initial_balance_transaction_can_be_edited_and_deleted(
    auth_client: Client,
) -> None:
    account_id = post(
        auth_client,
        "/accounts",
        {"name": "Amazon", "type": "gift_card", "initial_balance": "100.00"},
    ).json()["id"]
    transaction = Transaction.objects.get(account_id=account_id)
    path = f"/accounts/{account_id}/transactions/{transaction.id}"

    assert patch(auth_client, path, {"amount": "80.00"}).status_code == 200
    assert get(auth_client, f"/accounts/{account_id}").json()["balance"] == "80.00"

    assert delete(auth_client, path).status_code == 204
    assert get(auth_client, f"/accounts/{account_id}").json()["balance"] == "0.00"


@pytest.mark.django_db
def test_create_account_below_limit_succeeds(auth_client: Client, user: User) -> None:
    create_accounts(user, MAX_ACCOUNTS_PER_USER - 1)

    response = post_account(auth_client)

    assert response.status_code == 201
    assert Account.objects.filter(user=user).count() == MAX_ACCOUNTS_PER_USER


@pytest.mark.django_db
def test_create_account_at_limit_is_rejected(auth_client: Client, user: User) -> None:
    create_accounts(user, MAX_ACCOUNTS_PER_USER)

    response = post_account(auth_client)

    assert response.status_code == 400
    assert response.json() == {
        "non_field_errors": [
            f"You can only have up to {MAX_ACCOUNTS_PER_USER} accounts."
        ]
    }
    assert Account.objects.filter(user=user).count() == MAX_ACCOUNTS_PER_USER


@pytest.mark.django_db(transaction=True)
def test_concurrent_creates_do_not_exceed_limit(user: User) -> None:
    create_accounts(user, MAX_ACCOUNTS_PER_USER - 1)

    responses = send_concurrently(user, [post_account, post_account])

    assert sorted(response.status_code for response in responses) == [201, 400]
    assert Account.objects.filter(user=user).count() == MAX_ACCOUNTS_PER_USER


@pytest.mark.django_db
def test_soft_deleted_accounts_do_not_count_toward_limit(
    auth_client: Client, user: User
) -> None:
    accounts = create_accounts(user, MAX_ACCOUNTS_PER_USER)
    accounts[0].soft_delete()

    response = post_account(auth_client)

    assert response.status_code == 201


@pytest.mark.django_db
def test_other_users_accounts_do_not_count_toward_limit(
    auth_client: Client, other_user: User
) -> None:
    create_accounts(other_user, MAX_ACCOUNTS_PER_USER)

    response = post_account(auth_client)

    assert response.status_code == 201


@pytest.mark.django_db
def test_update_account_at_limit_succeeds(auth_client: Client, user: User) -> None:
    accounts = create_accounts(user, MAX_ACCOUNTS_PER_USER)

    response = patch(auth_client, f"/accounts/{accounts[0].id}", {"name": "Renamed"})

    assert response.status_code == 200


@pytest.mark.django_db
def test_list_only_returns_own_accounts(
    auth_client: Client, user: User, other_user: User
) -> None:
    mine = create_account(user, name="Mine")
    create_account(other_user, name="Not mine")

    response = get(auth_client, "/accounts")

    assert response.status_code == 200
    results = response.json()["results"]
    assert [r["id"] for r in results] == [str(mine.id)]


@pytest.mark.django_db
def test_retrieve_own_account(auth_client: Client, user: User) -> None:
    account = create_account(user)

    response = get(auth_client, f"/accounts/{account.id}")

    assert response.status_code == 200
    assert response.json()["id"] == str(account.id)


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("field", "api_value", "model_attr", "model_value"),
    [
        ("name", "Amazon.com", "name", "Amazon.com"),
        ("description", "Updated description", "description", "Updated description"),
        ("expires_on", "2028-06-15", "expires_on", date(2028, 6, 15)),
    ],
)
def test_update_account_fields(
    auth_client: Client,
    user: User,
    field: str,
    api_value: str,
    model_attr: str,
    model_value: object,
) -> None:
    account = create_account(user, name="Amazon")

    response = patch(auth_client, f"/accounts/{account.id}", {field: api_value})

    assert response.status_code == 200
    assert response.json()[field] == api_value
    account.refresh_from_db()
    assert getattr(account, model_attr) == model_value


BRAND_ACCOUNT = {"name": "Amazon", "type": "gift_card", "initial_balance": "0"}


@pytest.mark.django_db
def test_create_account_saves_lowercased_brand_domain(
    auth_client: Client, user: User
) -> None:
    response = post(
        auth_client, "/accounts", {**BRAND_ACCOUNT, "brand_domain": "Amazon.COM"}
    )

    assert response.status_code == 201
    assert response.json()["brand_domain"] == "amazon.com"
    assert Account.objects.get(user=user).brand_domain == "amazon.com"


@pytest.mark.django_db
def test_update_account_saves_lowercased_brand_domain(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)

    response = patch(
        auth_client, f"/accounts/{account.id}", {"brand_domain": "Delta.com"}
    )

    assert response.status_code == 200
    assert response.json()["brand_domain"] == "delta.com"
    account.refresh_from_db()
    assert account.brand_domain == "delta.com"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "brand_domain",
    [
        "not a domain",
        "https://amazon.com",
        "amazon.com/path",
        "-amazon.com",
        "amazon",
        "a" * 64 + ".com",
    ],
)
def test_create_account_rejects_invalid_brand_domain(
    auth_client: Client, user: User, brand_domain: str
) -> None:
    response = post(
        auth_client, "/accounts", {**BRAND_ACCOUNT, "brand_domain": brand_domain}
    )

    assert response.status_code == 400
    assert "brand_domain" in response.json()
    assert not Account.objects.filter(user=user).exists()


@pytest.mark.django_db
def test_update_account_rejects_invalid_brand_domain(
    auth_client: Client, user: User
) -> None:
    account = create_account(user, brand_domain="amazon.com")

    response = patch(
        auth_client, f"/accounts/{account.id}", {"brand_domain": "not a domain"}
    )

    assert response.status_code == 400
    account.refresh_from_db()
    assert account.brand_domain == "amazon.com"


@pytest.mark.django_db
@pytest.mark.parametrize("payload", [{}, {"brand_domain": ""}])
def test_create_account_allows_empty_brand_domain(
    auth_client: Client, user: User, payload: dict[str, str]
) -> None:
    response = post(auth_client, "/accounts", {**BRAND_ACCOUNT, **payload})

    assert response.status_code == 201
    assert response.json()["brand_domain"] == ""
    assert Account.objects.get(user=user).brand_domain == ""


@pytest.mark.django_db
def test_update_account_clears_brand_domain(auth_client: Client, user: User) -> None:
    account = create_account(user, brand_domain="amazon.com")

    response = patch(auth_client, f"/accounts/{account.id}", {"brand_domain": ""})

    assert response.status_code == 200
    assert response.json()["brand_domain"] == ""
    account.refresh_from_db()
    assert account.brand_domain == ""


@pytest.mark.django_db
@pytest.mark.parametrize("new_type", ["flight_credit", "gift_card"])
def test_update_rejects_type_field(
    auth_client: Client, user: User, new_type: str
) -> None:
    account = create_account(user, type=Account.Type.GIFT_CARD)

    response = patch(auth_client, f"/accounts/{account.id}", {"type": new_type})

    assert response.status_code == 400
    account.refresh_from_db()
    assert account.type == Account.Type.GIFT_CARD


@pytest.mark.django_db
def test_put_is_not_allowed(auth_client: Client, user: User) -> None:
    account = create_account(user)

    response = auth_client.put(
        f"/v1/accounts/{account.id}",
        data='{"name": "Amazon", "type": "gift_card"}',
        content_type="application/json",
        HTTP_X_CSRFTOKEN=csrf_token(auth_client),
    )

    assert response.status_code == 405


@pytest.mark.django_db
def test_delete_soft_deletes_and_hides_account(auth_client: Client, user: User) -> None:
    account = create_account(user)

    response = delete(auth_client, f"/accounts/{account.id}")

    assert response.status_code == 204
    assert get(auth_client, f"/accounts/{account.id}").status_code == 404

    account.refresh_from_db()
    assert account.deleted_at is not None
    assert Account.all_objects.filter(id=account.id).exists()


@pytest.mark.django_db
def test_soft_deleted_account_excluded_from_list(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)
    account.soft_delete()

    response = get(auth_client, "/accounts")

    assert response.json()["results"] == []


@pytest.mark.django_db
def test_cannot_retrieve_another_users_account(
    auth_client: Client, other_user: User
) -> None:
    account = create_account(other_user)

    response = get(auth_client, f"/accounts/{account.id}")

    assert response.status_code == 404


@pytest.mark.django_db
def test_cannot_update_another_users_account(
    auth_client: Client, other_user: User
) -> None:
    account = create_account(other_user)

    response = patch(auth_client, f"/accounts/{account.id}", {"name": "Hijacked"})

    assert response.status_code == 404
    account.refresh_from_db()
    assert account.name != "Hijacked"


@pytest.mark.django_db
def test_cannot_delete_another_users_account(
    auth_client: Client, other_user: User
) -> None:
    account = create_account(other_user)

    response = delete(auth_client, f"/accounts/{account.id}")

    assert response.status_code == 404
    account.refresh_from_db()
    assert account.deleted_at is None


@pytest.mark.django_db
def test_create_account_ignores_user_in_body(
    auth_client: Client, user: User, other_user: User
) -> None:
    response = post(
        auth_client,
        "/accounts",
        {
            "name": "Amazon",
            "type": "gift_card",
            "initial_balance": "0",
            "user": str(other_user.id),
        },
    )

    assert response.status_code == 201
    assert Account.objects.get(id=response.json()["id"]).user == user
    assert not Account.objects.filter(user=other_user).exists()


@pytest.mark.django_db
def test_update_account_ignores_user_in_body(
    auth_client: Client, user: User, other_user: User
) -> None:
    account = create_account(user)

    response = patch(
        auth_client,
        f"/accounts/{account.id}",
        {"name": "Renamed", "user": str(other_user.id)},
    )

    assert response.status_code == 200
    account.refresh_from_db()
    assert account.name == "Renamed"
    assert account.user == user


@pytest.mark.django_db
def test_cannot_update_soft_deleted_account(auth_client: Client, user: User) -> None:
    account = create_account(user, name="Original")
    account.soft_delete()

    response = patch(auth_client, f"/accounts/{account.id}", {"name": "Edited"})

    assert response.status_code == 404
    account.refresh_from_db()
    assert account.name == "Original"


@pytest.mark.django_db
def test_cannot_change_soft_deleted_account_balance(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)
    account.soft_delete()

    response = patch(auth_client, f"/accounts/{account.id}", {"balance": "50.00"})

    assert response.status_code == 404
    assert not Transaction.objects.filter(account=account).exists()


@pytest.mark.django_db
def test_cannot_delete_soft_deleted_account_again(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)
    account.soft_delete()
    deleted_at = account.deleted_at

    response = delete(auth_client, f"/accounts/{account.id}")

    assert response.status_code == 404
    account.refresh_from_db()
    assert account.deleted_at == deleted_at


def test_post_without_csrf_token_is_rejected(client: Client, user: User) -> None:
    client.force_login(user)

    response = client.post(
        "/v1/accounts",
        data='{"name": "Amazon", "type": "gift_card"}',
        content_type="application/json",
    )

    assert response.status_code == 403


def test_trailing_slash_urls_are_not_routed(client: Client) -> None:
    assert get(client, "/accounts/").status_code == 404


@pytest.mark.django_db
def test_list_pagination_covers_all_accounts_without_duplicates(
    auth_client: Client, user: User
) -> None:
    accounts = Account.objects.bulk_create(
        [
            Account(user=user, name=f"Account {i}", type=Account.Type.GIFT_CARD)
            for i in range(55)
        ]
    )
    # Force identical created_at across every row so the list ordering has to
    # rely on the -id tiebreaker instead of natural timestamp variance.
    Account.objects.filter(id__in=[a.id for a in accounts]).update(
        created_at=timezone.now()
    )

    page_1 = get(auth_client, "/accounts").json()
    assert page_1["count"] == 55
    assert len(page_1["results"]) == 50
    assert page_1["previous"] is None
    assert page_1["next"] is not None

    page_2 = get(auth_client, "/accounts?page=2").json()
    assert len(page_2["results"]) == 5
    assert page_2["next"] is None
    assert page_2["previous"] is not None

    seen_ids = [r["id"] for r in page_1["results"] + page_2["results"]]
    assert len(seen_ids) == len(set(seen_ids)) == 55
    assert set(seen_ids) == {str(a.id) for a in accounts}

    expected_ids = [
        str(a.id) for a in sorted(accounts, key=lambda a: a.id, reverse=True)
    ]
    assert seen_ids == expected_ids


@pytest.mark.django_db
def test_list_page_size_at_limit_returns_all_accounts(
    auth_client: Client, user: User
) -> None:
    create_accounts(user, MAX_ACCOUNTS_PER_USER)

    page = get(auth_client, f"/accounts?page_size={MAX_ACCOUNTS_PER_USER}").json()

    assert page["count"] == MAX_ACCOUNTS_PER_USER
    assert len(page["results"]) == MAX_ACCOUNTS_PER_USER
    assert page["next"] is None


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("page_size", "expected_results"),
    [
        ("", 50),
        ("2", 2),
        ("1000", MAX_ACCOUNTS_PER_USER),
        ("0", 50),
        ("-1", 50),
        ("abc", 50),
    ],
)
def test_list_page_size(
    auth_client: Client,
    user: User,
    page_size: str,
    expected_results: int,
) -> None:
    create_accounts(user, MAX_ACCOUNTS_PER_USER + 1)

    page = get(auth_client, f"/accounts?page_size={page_size}").json()

    assert len(page["results"]) == expected_results


@pytest.mark.django_db
def test_deleting_user_cascades_to_soft_deleted_accounts(user: User) -> None:
    account = create_account(user)
    account.soft_delete()

    user.delete()

    assert not Account.all_objects.filter(id=account.id).exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "malformed_id",
    [
        "not-a-uuid",
        "12345",
        "11111111-1111-1111-1111-11111111111",
    ],
)
def test_malformed_id_returns_not_found(auth_client: Client, malformed_id: str) -> None:
    assert get(auth_client, f"/accounts/{malformed_id}").status_code == 404


@pytest.mark.django_db
def test_account_without_transactions_has_zero_balance(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)

    response = get(auth_client, f"/accounts/{account.id}")

    assert response.json()["balance"] == "0.00"


@pytest.mark.django_db
def test_balance_is_sum_of_transactions(auth_client: Client, user: User) -> None:
    account = create_account(user)
    create_transaction(account, amount="50.00")
    create_transaction(account, amount="-12.25")
    create_transaction(account, amount="5.10", occurred_on="2999-01-01")
    create_transaction(create_account(user), amount="100.00")

    retrieved = get(auth_client, f"/accounts/{account.id}").json()
    listed = get(auth_client, "/accounts").json()["results"]

    assert retrieved["balance"] == "42.85"
    assert {r["id"]: r["balance"] for r in listed}[str(account.id)] == "42.85"


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("amounts", "expected_balance"),
    [
        (["25.00"], "25.00"),
        (["-25.00"], "-25.00"),
        (["0.01", "0.02"], "0.03"),
        (["100.00", "-100.00"], "0.00"),
        (["10.00", "-30.50"], "-20.50"),
        (["-0.99", "-0.01"], "-1.00"),
        (["99999999.99", "99999999.99"], "199999999.98"),
        (["-99999999.99", "-99999999.99"], "-199999999.98"),
        (["1.10", "2.20", "3.30", "-0.60"], "6.00"),
    ],
)
def test_balance_sums_amounts(
    auth_client: Client, user: User, amounts: list[str], expected_balance: str
) -> None:
    account = create_account(user)
    for amount in amounts:
        create_transaction(account, amount=amount)

    response = get(auth_client, f"/accounts/{account.id}")

    assert response.json()["balance"] == expected_balance


@pytest.mark.django_db
def test_negative_balance_is_returned_as_is(auth_client: Client, user: User) -> None:
    account = create_account(user)
    create_transaction(account, amount="-20.00")

    response = get(auth_client, f"/accounts/{account.id}")

    assert response.json()["balance"] == "-20.00"


@pytest.mark.django_db
def test_update_account_returns_balance(auth_client: Client, user: User) -> None:
    account = create_account(user)
    create_transaction(account, amount="30.00")

    response = patch(auth_client, f"/accounts/{account.id}", {"name": "Renamed"})

    assert response.json()["balance"] == "30.00"


@pytest.mark.django_db
def test_create_account_rejects_balance(auth_client: Client) -> None:
    response = post(
        auth_client,
        "/accounts",
        {
            "name": "Amazon",
            "type": "gift_card",
            "initial_balance": "0",
            "balance": "99.00",
        },
    )

    assert response.status_code == 400
    assert "balance" in response.json()
    assert not Account.objects.exists()


@pytest.mark.django_db
def test_update_balance_adds_adjustment_for_the_difference(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)
    create_transaction(account, amount="30.00", occurred_on="2026-01-01")

    with time_machine.travel(datetime(2026, 3, 4, 12, tzinfo=UTC), tick=False):
        response = patch(auth_client, f"/accounts/{account.id}", {"balance": "12.50"})

    assert response.status_code == 200
    assert response.json()["balance"] == "12.50"
    assert [
        (t.amount, t.description, t.occurred_on)
        for t in Transaction.objects.filter(account=account).exclude(
            occurred_on=date(2026, 1, 1)
        )
    ] == [(Decimal("-17.50"), "Manual Balance Adjustment", date(2026, 3, 4))]


@pytest.mark.django_db
@pytest.mark.parametrize("balance", ["-25.00", "99999999.99", "-99999999.99"])
def test_update_balance_accepts_any_balance_within_the_allowed_change(
    auth_client: Client, user: User, balance: str
) -> None:
    account = create_account(user)

    response = patch(auth_client, f"/accounts/{account.id}", {"balance": balance})

    assert response.status_code == 200
    assert response.json()["balance"] == balance


def test_max_transaction_amount_matches_amount_field() -> None:
    field = Transaction._meta.get_field("amount")
    amount = MAX_TRANSACTION_AMOUNT.as_tuple()

    assert amount.digits == (9,) * field.max_digits
    assert amount.exponent == -field.decimal_places


@pytest.mark.django_db
@pytest.mark.parametrize(
    "balance", ["100000000.00", "-100000000.00", "1e30", "1" * 31, "-" + "9" * 40]
)
def test_update_rejects_too_large_balance_without_saving(
    auth_client: Client, user: User, balance: str
) -> None:
    account = create_account(user, name="Amazon")

    response = patch(
        auth_client, f"/accounts/{account.id}", {"balance": balance, "name": "New"}
    )

    assert response.status_code == 400
    assert "balance" in response.json()
    account.refresh_from_db()
    assert account.name == "Amazon"
    assert not Transaction.objects.filter(account=account).exists()


@pytest.mark.django_db
def test_update_balance_limits_change_relative_to_current_balance(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)
    create_transaction(account, amount="-50.00")

    response = patch(auth_client, f"/accounts/{account.id}", {"balance": "99999999.49"})

    assert response.status_code == 400
    assert "balance" in response.json()


@pytest.mark.django_db
@pytest.mark.parametrize("payload", [{"balance": "30.00"}, {"balance": "30"}, {}])
def test_update_with_unchanged_or_omitted_balance_creates_no_transaction(
    auth_client: Client, user: User, payload: dict[str, str]
) -> None:
    account = create_account(user, name="Amazon")
    create_transaction(account, amount="30.00")

    response = patch(
        auth_client, f"/accounts/{account.id}", {**payload, "name": "Renamed"}
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Renamed"
    assert response.json()["balance"] == "30.00"
    assert Transaction.objects.filter(account=account).count() == 1


@pytest.mark.django_db
def test_update_balance_saves_other_fields_together(
    auth_client: Client, user: User
) -> None:
    account = create_account(user, name="Amazon")

    response = patch(
        auth_client, f"/accounts/{account.id}", {"balance": "10.00", "name": "New"}
    )

    assert response.status_code == 200
    assert response.json()["name"] == "New"
    assert response.json()["balance"] == "10.00"


@pytest.mark.django_db
def test_update_is_rolled_back_when_balance_adjustment_fails(
    auth_client: Client, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    account = create_account(user, name="Amazon")

    def fail(*args: object, **kwargs: object) -> None:
        raise DatabaseError("boom")

    monkeypatch.setattr(Transaction.objects, "create", fail)

    with pytest.raises(DatabaseError):
        patch(
            auth_client, f"/accounts/{account.id}", {"balance": "10.00", "name": "New"}
        )

    account.refresh_from_db()
    assert account.name == "Amazon"


@pytest.mark.django_db(transaction=True)
def test_concurrent_balance_updates_do_not_lose_an_update(user: User) -> None:
    account = create_account(user)
    path = f"/accounts/{account.id}"

    responses = send_concurrently(
        user,
        [
            lambda client: patch(client, path, {"balance": "10.00"}),
            lambda client: patch(client, path, {"balance": "20.00"}),
        ],
    )

    assert [response.status_code for response in responses] == [200, 200]
    amounts = sorted(
        Transaction.objects.filter(account=account).values_list("amount", flat=True)
    )
    final_balance = sum(amounts, Decimal(0))
    assert (final_balance, amounts) in [
        (Decimal("20.00"), [Decimal("10.00"), Decimal("10.00")]),
        (Decimal("10.00"), [Decimal("-10.00"), Decimal("20.00")]),
    ]


@pytest.mark.django_db
def test_repeated_balance_update_records_one_adjustment(
    auth_client: Client, user: User
) -> None:
    account = create_account(user)

    for _ in range(2):
        patch(auth_client, f"/accounts/{account.id}", {"balance": "10.00"})

    assert Transaction.objects.filter(account=account).count() == 1


@pytest.mark.django_db
def test_balance_adjustment_can_be_renamed(auth_client: Client, user: User) -> None:
    account = create_account(user)
    patch(auth_client, f"/accounts/{account.id}", {"balance": "10.00"})
    adjustment = Transaction.objects.get(account=account)

    response = patch(
        auth_client,
        f"/accounts/{account.id}/transactions/{adjustment.id}",
        {"description": "Refund"},
    )

    assert response.status_code == 200
    assert response.json()["description"] == "Refund"


@pytest.mark.django_db
def test_balance_reflects_transaction_changes(auth_client: Client, user: User) -> None:
    account = create_account(user)

    def balance() -> str:
        return str(get(auth_client, f"/accounts/{account.id}").json()["balance"])

    created = post(
        auth_client,
        f"/accounts/{account.id}/transactions",
        {"amount": "25.00", "occurred_on": "2026-01-01"},
    ).json()
    assert balance() == "25.00"

    patch(
        auth_client,
        f"/accounts/{account.id}/transactions/{created['id']}",
        {"amount": "-5.00"},
    )
    assert balance() == "-5.00"

    delete(auth_client, f"/accounts/{account.id}/transactions/{created['id']}")
    assert balance() == "0.00"


@pytest.mark.django_db
def test_list_balance_avoids_n_plus_one_queries(
    auth_client: Client, user: User
) -> None:
    create_transaction(create_account(user))
    with CaptureQueriesContext(connection) as one_account:
        get(auth_client, "/accounts")

    for _ in range(5):
        create_transaction(create_account(user))
    with CaptureQueriesContext(connection) as many_accounts:
        get(auth_client, "/accounts")

    assert len(many_accounts) == len(one_account)
