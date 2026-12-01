from typing import Any

from django.core.management.base import BaseCommand

from accounts.reminders import send_expiry_reminders


class Command(BaseCommand):
    help = "Email users whose reminder time has come about accounts expiring soon."

    def handle(self, *args: Any, **options: Any) -> None:
        run = send_expiry_reminders()
        self.stdout.write(
            f"Sent {run.sent} expiry reminder emails, {run.failed} failed."
        )
