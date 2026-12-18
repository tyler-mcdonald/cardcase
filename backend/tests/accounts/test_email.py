import pytest
from django.core import mail
from pytest_django import Settings

from accounts.email import send_templated_mail


@pytest.fixture(autouse=True)
def _templates(settings: Settings) -> None:
    settings.TEMPLATES = [
        {
            "BACKEND": "django.template.backends.django.DjangoTemplates",
            "OPTIONS": {
                "loaders": [
                    (
                        "django.template.loaders.locmem.Loader",
                        {
                            "greeting_subject.txt": "Hello\n{{ name }}\n",
                            "greeting_message.txt": "Hi {{ name }}.",
                        },
                    )
                ]
            },
        }
    ]
    settings.DEFAULT_FROM_EMAIL = "Sender <sender@example.com>"


def test_sends_rendered_subject_and_message_from_default_sender() -> None:
    send_templated_mail("greeting", {"name": "Ada"}, ["ada@example.com"])

    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert message.subject == "Hello Ada"
    assert message.body == "Hi Ada."
    assert message.from_email == "Sender <sender@example.com>"
    assert message.to == ["ada@example.com"]
