from users.models import User
from users.services import create_verified_user, find_user_by_email


def get_or_create_seed_user(email: str) -> User:
    """Return the user with this email, creating a verified one if missing."""
    return find_user_by_email(email) or create_verified_user(email)
