from functools import partial

from tests.client import api

get = api.get
post = api.post
patch = api.patch
delete = api.delete

post_account = partial(
    post,
    path="/accounts",
    data={"name": "Amazon", "type": "gift_card", "initial_balance": "0"},
)
