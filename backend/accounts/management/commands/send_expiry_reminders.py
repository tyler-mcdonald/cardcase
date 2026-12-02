from typing import Any

from django.core.management.base import BaseCommand, CommandError

from accounts.reminders import send_expiry_reminders


class Command(BaseCommand):
    help = "Email users whose reminder time has come about accounts expiring soon."

    def handle(self, *args: Any, **options: Any) -> None:
        """Send due reminders, print the counts, and fail if any reminder failed."""
        run = send_expiry_reminders()
        self.stdout.write(f"Expiry reminders: {run.sent} sent, {run.failed} failed.")
        if run.failed:
            raise CommandError(f"{run.failed} expiry reminder emails failed to send.")
