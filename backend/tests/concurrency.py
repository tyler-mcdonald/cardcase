import threading
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from django.db import connection
from django.test import Client

from tests.client import ApiResponse, ClientFactory, csrf_token
from users.models import User

SLOW_QUERY_SECONDS = 0.02


def _slow_query(
    execute: Callable[..., Any],
    sql: str,
    params: Any,
    many: bool,
    context: dict[str, Any],
) -> Any:
    """Run a query after a short delay, so concurrent requests overlap."""
    time.sleep(SLOW_QUERY_SECONDS)
    return execute(sql, params, many, context)


def send_concurrently(
    make_client: ClientFactory,
    user: User,
    requests: Sequence[Callable[[Client], ApiResponse]],
) -> list[ApiResponse]:
    """Send each request as the user from its own thread and DB connection at once."""
    clients = [make_client() for _ in requests]
    for client in clients:
        client.force_login(user)
        csrf_token(client)
    barrier = threading.Barrier(len(requests))

    def send(request: Callable[[Client], ApiResponse], client: Client) -> ApiResponse:
        """Wait for the other threads, then send this thread's request."""
        try:
            with connection.execute_wrapper(_slow_query):
                barrier.wait()
                return request(client)
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=len(requests)) as executor:
        return list(executor.map(send, requests, clients))
