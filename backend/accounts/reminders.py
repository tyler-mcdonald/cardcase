from dataclasses import dataclass


@dataclass(frozen=True)
class ReminderRunResult:
    sent: int
    failed: int


def send_expiry_reminders() -> ReminderRunResult:
    """Placeholder until the reminder emails land."""
    raise NotImplementedError
