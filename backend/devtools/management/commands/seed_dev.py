from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser

from demo.seed_data import seed_accounts_and_transactions
from devtools.dataset import DEV_DATASET, GENERATED_SPENDS_PER_ACCOUNT
from users.models import User
from users.services import create_verified_user, find_user_by_email


class Command(BaseCommand):
    help = "Seed a user with sample accounts and transactions for local development."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--email", required=True)

    def handle(self, *args: Any, **options: Any) -> None:
        if not settings.DEBUG:
            raise CommandError("seed_dev only runs with DEBUG enabled.")

        email = User.objects.normalize_email(options["email"])
        user = find_user_by_email(email) or create_verified_user(email)
        result = seed_accounts_and_transactions(
            user, DEV_DATASET, generated_spends=GENERATED_SPENDS_PER_ACCOUNT
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {result.account_count} new accounts and "
                f"{result.transaction_count} new transactions for {email}."
            )
        )
