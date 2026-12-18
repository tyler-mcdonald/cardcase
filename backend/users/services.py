from typing import Any

from allauth.account.models import EmailAddress
from django.db import transaction

from users.models import User


def find_user_by_email(email: str) -> User | None:
    """Return the user with this email, ignoring case, or None."""
    return User.objects.filter(email__iexact=email).first()


def add_verified_primary_email(user: User) -> None:
    """Record the user's email as their verified primary address."""
    EmailAddress.objects.create(
        user=user, email=user.email, verified=True, primary=True
    )


@transaction.atomic
def create_verified_user(email: str, **extra_fields: Any) -> User:
    """Create a user whose email is already verified and primary."""
    user = User.objects.create_user(email, **extra_fields)
    add_verified_primary_email(user)
    return user
