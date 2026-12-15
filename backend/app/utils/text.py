"""Small text helpers shared by the rule-based services."""

import re
from decimal import Decimal


def normalise(text: str | None) -> str:
    """Lower-case words separated by single spaces.

    "firstName" -> "first name", "e-mail_address" -> "e mail address".
    """
    if not text:
        return ""
    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)
    text = text.casefold()
    text = re.sub(r"[_\-./\\\[\]():;*#|,]+", " ", text)
    text = re.sub(r"[^\w\s?'&+]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def format_number(value: float | int | Decimal, max_decimals: int = 2) -> str:
    """4.50 -> "4.5", 450000.00 -> "450000"."""
    text = f"{float(value):.{max_decimals}f}"
    if "." in text:  # only trailing zeros after a decimal point are insignificant
        text = text.rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def indian_grouping(amount: float | int | Decimal) -> str:
    """450000 -> "4,50,000" (Indian digit grouping)."""
    whole = str(int(round(float(amount))))
    if len(whole) <= 3:
        return whole
    head, tail = whole[:-3], whole[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def describe_salary(amount: float | int | Decimal, currency: str = "INR") -> str:
    """Human-readable annual amount: "4.5 LPA (₹4,50,000 per year)"."""
    if currency == "INR":
        return f"{format_number(float(amount) / 100_000)} LPA (₹{indian_grouping(amount)} per year)"
    return f"{float(amount):,.0f} {currency} per year"
