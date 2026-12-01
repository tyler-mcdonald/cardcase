import secrets
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import QuerySet
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status, viewsets
from rest_framework.exceptions import NotAuthenticated
from rest_framework.generics import get_object_or_404
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer
from rest_framework.views import APIView

from users.models import User

from .filters import TransactionFilter
from .models import MAX_ACCOUNTS_PER_USER, Account, Transaction
from .reminders import send_expiry_reminders
from .serializers import AccountSerializer, TransactionSerializer


class UserScopedViewSet(viewsets.ModelViewSet[Any]):
    @property
    def user(self) -> User:
        if not isinstance(self.request.user, User):
            raise TypeError(
                f"Expected request.user to be a User, got {type(self.request.user).__name__}."
            )
        return self.request.user


class AccountPagination(PageNumberPagination):
    page_size_query_param = "page_size"
    max_page_size = MAX_ACCOUNTS_PER_USER


class AccountViewSet(UserScopedViewSet):
    serializer_class = AccountSerializer
    pagination_class = AccountPagination
    http_method_names = ("get", "post", "patch", "delete", "head", "options")

    def get_queryset(self) -> QuerySet[Account]:
        return Account.objects.filter(user=self.user).with_balance()

    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        with transaction.atomic():
            User.objects.select_for_update().get(pk=self.user.pk)
            return super().create(request, *args, **kwargs)

    def perform_create(self, serializer: BaseSerializer[Account]) -> None:
        account = serializer.save(user=self.user)
        serializer.instance = self._with_current_balance(account)

    def update(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        with transaction.atomic():
            get_object_or_404(
                Account.objects.select_for_update(), pk=kwargs["pk"], user=self.user
            )
            return super().update(request, *args, **kwargs)

    def perform_update(self, serializer: BaseSerializer[Account]) -> None:
        account = serializer.save()
        serializer.instance = self._with_current_balance(account)

    def _with_current_balance(self, account: Account) -> Account:
        """Reload the account so its balance reflects the transactions just saved."""
        return self.get_queryset().get(pk=account.pk)

    def perform_destroy(self, instance: Account) -> None:
        instance.soft_delete()


class TransactionViewSet(UserScopedViewSet):
    serializer_class = TransactionSerializer

    def get_account(self) -> Account:
        return get_object_or_404(Account, id=self.kwargs["account_id"], user=self.user)

    def get_queryset(self) -> QuerySet[Transaction]:
        return Transaction.objects.filter(account=self.get_account()).select_related(
            "account"
        )

    def perform_create(self, serializer: BaseSerializer[Transaction]) -> None:
        serializer.save(account=self.get_account())


class UserTransactionViewSet(UserScopedViewSet):
    serializer_class = TransactionSerializer
    filter_backends = (DjangoFilterBackend,)
    filterset_class = TransactionFilter

    def get_queryset(self) -> QuerySet[Transaction]:
        return (
            Transaction.objects.filter(
                account__in=Account.objects.filter(user=self.user)
            )
            .select_related("account")
            .order_by("-occurred_on", "account__name", "-created_at", "-id")
        )


class HasCronSecret(BasePermission):
    """Allows only requests bearing the configured CRON_SECRET; an unset secret rejects all."""

    message = NotAuthenticated.default_detail

    def has_permission(self, request: Request, view: APIView) -> bool:
        expected = settings.CRON_SECRET
        scheme, _, given = request.headers.get("Authorization", "").partition(" ")
        return bool(
            expected
            and given
            and scheme.lower() == "bearer"
            and secrets.compare_digest(given.encode(), expected.encode())
        )


class ExpiryRemindersRunView(APIView):
    authentication_classes = ()
    permission_classes = (HasCronSecret,)

    def post(self, request: Request) -> Response:
        result = send_expiry_reminders()
        payload = {"sent": result.sent, "failed": result.failed}
        if result.failed:
            return Response(payload, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(payload)
