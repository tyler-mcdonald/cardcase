from .base import *

DEBUG = False

ALLOW_SIGNUP = True

# Security
# https://docs.djangoproject.com/en/6.1/howto/deployment/checklist/

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=[])  # pyright: ignore[reportArgumentType]

# https://render.com/docs/deploy-django#creating-a-new-django-project
RENDER_EXTERNAL_HOSTNAME = env.str("RENDER_EXTERNAL_HOSTNAME", default=None)  # pyright: ignore[reportArgumentType]
if RENDER_EXTERNAL_HOSTNAME:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
    },
}

SECURE_SSL_REDIRECT = True

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

SESSION_COOKIE_DOMAIN = ".cardcase.app"
CSRF_COOKIE_DOMAIN = ".cardcase.app"

# Start as short as possible and ramp up to the standard 31536000 (1 year)
# once HTTPS is confirmed stable in production.
SECURE_HSTS_SECONDS = 60
SECURE_HSTS_INCLUDE_SUBDOMAINS = True

# Email
# https://pypi.org/project/django-anymail/

MAILERS = {
    "default": {
        "BACKEND": "anymail.backends.resend.EmailBackend",
        "OPTIONS": {  # type: ignore[dict-item]
            "api_key": RESEND_API_KEY,
            # (connect, read) seconds, so a stalled Resend call can't hang the request
            "requests_timeout": (5, 10),
        },
    },
}

# Do not change this unless you've updated the domain with the provider,
# which should happen rarely, if ever.
DEFAULT_FROM_EMAIL = "Cardcase <noreply@mail.cardcase.app>"
