from collections.abc import Callable
from typing import Any, cast

from django.conf import settings
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from tests.client import api, results


def page_size() -> int:
    """The API's default page size."""
    return cast(int, settings.REST_FRAMEWORK["PAGE_SIZE"])


def _page_2_path(path: str) -> str:
    """`path` with the second page requested."""
    separator = "&" if "?" in path else "?"
    return f"{path}{separator}page=2"


def assert_two_pages(client: Client, path: str, total: int) -> list[dict[str, Any]]:
    """Assert `path` splits `total` results over two linked pages; return them all."""
    size = page_size()
    assert size < total <= 2 * size

    page_1 = api.get(client, path)
    assert page_1.json()["count"] == total
    assert len(results(page_1)) == size
    assert page_1.json()["previous"] is None
    assert page_1.json()["next"] is not None

    page_2 = api.get(client, _page_2_path(path))
    assert len(results(page_2)) == total - size
    assert page_2.json()["previous"] is not None
    assert page_2.json()["next"] is None

    return results(page_1) + results(page_2)


def assert_constant_query_count(
    request: Callable[[], object], add_rows: Callable[[], object]
) -> None:
    """Assert `request` runs as many queries after `add_rows` as before it."""
    with CaptureQueriesContext(connection) as before:
        request()
    add_rows()
    with CaptureQueriesContext(connection) as after:
        request()
    assert len(after) == len(before)
