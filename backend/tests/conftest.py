import pytest

from app.security.rate_limit import ALL_LIMITERS


@pytest.fixture(autouse=True)
def reset_rate_limits():
    # Sınırlayıcılar modül düzeyinde; testler birbirinin sayacını taşımasın (QR-10).
    for limiter in ALL_LIMITERS:
        limiter.reset()
    yield
