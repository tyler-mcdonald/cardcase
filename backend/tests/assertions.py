from typing import Any

from django.test import Client

from tests.client import api, page_size, results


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
