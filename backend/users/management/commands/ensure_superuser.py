"""Create a passwordless superuser for DJANGO_SUPERUSER_EMAIL.

No-op when the variable is unset or the superuser already exists; fails if the
email belongs to a regular user.
"""

import os
from typing import Any

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from users.models import User
from users.services import add_verified_primary_email, find_user_by_email


class Command(BaseCommand):
    help = (
        "Create the superuser named by DJANGO_SUPERUSER_EMAIL if it doesn't exist. "
        "Safe to run on every deploy."
    )

    def handle(self, *args: Any, **options: Any) -> None:
        email = os.environ.get("DJANGO_SUPERUSER_EMAIL", "").strip().lower()
        if not email:
            self.stdout.write("DJANGO_SUPERUSER_EMAIL is not set; skipping.")
            return

        existing = find_user_by_email(email)
        if existing is None:
            with transaction.atomic():
                call_command(
                    "createsuperuser",
                    interactive=False,
                    email=email,
                    stdout=self.stdout,
                    stderr=self.stderr,
                )
                matches = list(User.objects.filter(email__iexact=email)[:2])
                if len(matches) != 1:
                    raise CommandError(
                        f"Multiple users match {email} ignoring case; refusing to continue."
                    )
                user = matches[0]
                user.set_unusable_password()
                user.save(update_fields=["password"])
                add_verified_primary_email(user)
            return

        if existing.is_staff and existing.is_superuser:
            self.stdout.write(f"Superuser {existing.email} already exists; skipping.")
            return

        raise CommandError(
            f"{existing.email} already exists as a regular user; "
            "refusing to promote it to superuser."
        )
