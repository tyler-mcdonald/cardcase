from accounts.models import Account
from demo.seed_data import SeedAccount, SeedTransaction

DEMO_DATASET = (
    SeedAccount(
        name="Best Buy",
        type=Account.Type.GIFT_CARD,
        brand_domain="bestbuy.com",
        description="Promo card",
        expires_in_days=-20,
        transactions=(
            SeedTransaction("20.00", "Promo card", 80),
            SeedTransaction("-14.99", "HDMI cable", 38),
        ),
    ),
    SeedAccount(
        name="Southwest Airlines",
        type=Account.Type.FLIGHT_CREDIT,
        brand_domain="southwest.com",
        expires_in_days=45,
        transactions=(SeedTransaction("124.00", "Cancelled flight credit", 130),),
    ),
    SeedAccount(
        name="Target",
        type=Account.Type.GIFT_CARD,
        brand_domain="target.com",
        description="Store credit from a return",
        transactions=(
            SeedTransaction("50.00", "Returned lamp", 44),
            SeedTransaction("-31.87", "Household supplies", 9),
        ),
    ),
    SeedAccount(
        name="Amazon",
        type=Account.Type.GIFT_CARD,
        brand_domain="amazon.com",
        description="Birthday gift from Mom",
        transactions=(
            SeedTransaction("100.00", "Birthday gift", 75),
            SeedTransaction("-23.99", "Phone case", 52),
            SeedTransaction("-12.49", "Kindle book", 18),
        ),
    ),
    SeedAccount(
        name="Delta",
        type=Account.Type.FLIGHT_CREDIT,
        brand_domain="delta.com",
        expires_in_days=240,
        transactions=(
            SeedTransaction("318.40", "Cancelled trip to Denver", 95),
            SeedTransaction("-189.20", "Flight to Chicago", 33),
        ),
    ),
    SeedAccount(
        name="Starbucks",
        type=Account.Type.GIFT_CARD,
        brand_domain="starbucks.com",
        transactions=(
            SeedTransaction("25.00", "Gift card", 60),
            SeedTransaction("-6.45", "Latte and croissant", 41),
            SeedTransaction("-11.20", "Breakfast sandwich and coffee", 24),
            SeedTransaction("20.00", "Reload", 12),
            SeedTransaction("-5.75", "Cold brew", 2),
        ),
    ),
)
