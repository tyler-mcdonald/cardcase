from functools import partial

from tests.accounts.payloads import ACCOUNT_PAYLOAD
from tests.accounts.urls import ACCOUNTS_URL
from tests.client import api

get = api.get
post = api.post
patch = api.patch
delete = api.delete

post_account = partial(post, path=ACCOUNTS_URL, data=ACCOUNT_PAYLOAD)
