from collections.abc import Mapping
from typing import Any

from django.core.mail import send_mail
from django.template.loader import render_to_string


def send_templated_mail(
    template_prefix: str, to: str, context: Mapping[str, Any]
) -> None:
    """Send an email rendered from `<prefix>_subject.txt` and `<prefix>_message.txt`."""
    subject = render_to_string(f"{template_prefix}_subject.txt", context)
    send_mail(
        subject=" ".join(subject.splitlines()).strip(),
        message=render_to_string(f"{template_prefix}_message.txt", context),
        from_email=None,
        recipient_list=[to],
    )
