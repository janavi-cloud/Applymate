"""Shared text helpers and the in-memory rate limiter."""

from decimal import Decimal

import pytest

from app.errors import RateLimitError
from app.utils.rate_limit import RateLimiter
from app.utils.text import describe_salary, format_number, indian_grouping, normalise


@pytest.mark.parametrize(
    "value, decimals, expected",
    [
        (4.5, 2, "4.5"), (4.50, 2, "4.5"), (450000.0, 2, "450000"), (Decimal("8.40"), 2, "8.4"),
        (37500.0, 0, "37500"), (100, 0, "100"), (0, 0, "0"), (0.0, 2, "0"), (2.55, 1, "2.5"),
        (1 / 3, 2, "0.33"), (-0.001, 2, "0"),
    ],
)
def test_format_number(value, decimals, expected):
    assert format_number(value, decimals) == expected


@pytest.mark.parametrize(
    "amount, expected",
    [(0, "0"), (999, "999"), (1000, "1,000"), (450000, "4,50,000"), (12000000, "1,20,00,000"),
     (Decimal("450000.00"), "4,50,000")],
)
def test_indian_grouping(amount, expected):
    assert indian_grouping(amount) == expected


def test_describe_salary():
    assert describe_salary(450000) == "4.5 LPA (₹4,50,000 per year)"
    assert describe_salary(80000, "USD") == "80,000 USD per year"


@pytest.mark.parametrize(
    "text, expected",
    [("firstName", "first name"), ("e-mail_address", "e mail address"), ("  Why   us? ", "why us?"),
     ("Notice Period (in days)*", "notice period in days"), (None, ""), ("R&D", "r&d")],
)
def test_normalise(text, expected):
    assert normalise(text) == expected


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_rate_limiter_sliding_window():
    clock = Clock()
    limiter = RateLimiter(limit=2, window_seconds=60, clock=clock)
    limiter.check("alice", "AI requests")
    limiter.check("alice", "AI requests")
    with pytest.raises(RateLimitError) as caught:
        limiter.check("alice", "AI requests")
    assert caught.value.status_code == 429
    assert caught.value.headers["Retry-After"] == "60"

    limiter.check("bob", "AI requests")  # limits are per user

    clock.now += 30
    with pytest.raises(RateLimitError) as caught:
        limiter.check("alice", "AI requests")
    assert caught.value.headers["Retry-After"] == "30"

    clock.now += 31  # the first two requests have left the window
    limiter.check("alice", "AI requests")
