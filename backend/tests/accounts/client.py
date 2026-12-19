from functools import partial
from typing import Any

from django.test import Client

from tests.accounts.payloads import ACCOUNT_PAYLOAD
from tests.accounts.urls import ACCOUNTS_URL
from tests.client import ApiResponse, api

get = api.get
post = api.post
patch = api.patch
delete = api.delete


def send(
    client: Client, method: str, path: str, patch_data: dict[str, Any]
) -> ApiResponse:
    """Send a get, patch (with `patch_data`), or delete to `path`."""
    if method == "patch":
        return patch(client, path, patch_data)
    return {"get": get, "delete": delete}[method](client, path)


post_account = partial(post, path=ACCOUNTS_URL, data=ACCOUNT_PAYLOAD)
