"""Turns a dictated sentence into a structured profile value.

    "My expected salary is four point five lakhs per annum"
        -> field expected_ctc, value 450000 (INR per year), "4.5 LPA (₹4,50,000 per year)"

The browser does the speech-to-text (Web Speech API, Phase 8); this module only
interprets the resulting text, deterministically. Nothing is saved: the user
reviews and corrects the result before it is stored. Phase 3 handles English
number words and digits; Tamil-English input comes with Phase 8.
"""

import re

from app.utils.text import describe_salary, format_number

UNITS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
NUMBER_WORDS = set(UNITS) | set(TENS) | {"hundred", "point", "a", "an"}

MONEY_SCALES = {
    "crore": 10_000_000, "crores": 10_000_000, "lakh": 100_000, "lakhs": 100_000, "lac": 100_000,
    "lacs": 100_000, "lpa": 100_000, "l": 100_000, "million": 1_000_000, "thousand": 1_000, "k": 1_000,
}
VOICE_FIELDS = ("expected_ctc", "current_ctc", "notice_period", "total_experience", "email", "phone")


def _words_to_digits(text: str) -> str:
    """Rewrite spoken numbers below 1000 (and decimals) as digits.

    "four point five lakhs" -> "4.5 lakhs"; "two and a half years" -> "2.5 years";
    "nine eight four" -> "9 8 4" (separate digits stay separate, for phone numbers).
    Scale words such as lakh/thousand are kept as words for the next step.
    """
    tokens = re.findall(r"\d+(?:\.\d+)?|[a-z]+|[@+]", text)
    out: list[str] = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token not in UNITS and token not in TENS:
            # "and a half" / "a half" after a number adds 0.5
            if token in ("and", "a") and out and _is_number(out[-1]):
                rest = tokens[i:i + 3]
                if rest[:3] == ["and", "a", "half"] or rest[:2] == ["a", "half"]:
                    out[-1] = format_number(float(out[-1]) + 0.5)
                    i += 3 if rest[0] == "and" else 2
                    continue
            if token == "point" and out and _is_number(out[-1]) and "." not in out[-1]:
                digits = ""
                j = i + 1
                while j < len(tokens) and (tokens[j] in UNITS and UNITS[tokens[j]] < 10 or tokens[j].isdigit()):
                    digits += str(UNITS.get(tokens[j], tokens[j]))
                    j += 1
                if digits:
                    out[-1] = f"{out[-1]}.{digits}"
                    i = j
                    continue
            out.append(token)
            i += 1
            continue

        # A run of number words forming one number below 1000.
        value = 0
        j = i
        last = None
        while j < len(tokens):
            word = tokens[j]
            if word in TENS and last in (None, "hundred"):
                value += TENS[word]
                last = "tens"
            elif word in UNITS and (last in (None, "hundred") or (last == "tens" and UNITS[word] < 10)):
                value += UNITS[word]
                last = "unit"
            elif word == "hundred" and last in ("unit", None):
                value = max(value, 1) * 100
                last = "hundred"
            elif word == "and" and last == "hundred" and j + 1 < len(tokens) and (
                tokens[j + 1] in UNITS or tokens[j + 1] in TENS
            ):
                pass
            else:
                break
            j += 1
        out.append(str(value))
        i = j
    return " ".join(out)


def _is_number(token: str) -> bool:
    return bool(re.fullmatch(r"\d+(?:\.\d+)?", token))


def _money(text: str, field_hint: str | None) -> tuple[float, str, list[str]] | None:
    """Annual amount, currency and notes from text with digits."""
    notes: list[str] = []
    currency = "INR"
    if re.search(r"\b(dollars?|usd)\b|\$", text):
        currency = "USD"
    elif re.search(r"\b(euros?|eur)\b", text):
        currency = "EUR"
    elif re.search(r"\b(pounds?|gbp)\b", text):
        currency = "GBP"

    groups = re.findall(r"(\d+(?:\.\d+)?)\s*(crores?|lakhs?|lacs?|lac|lpa|l|million|thousand|k)?\b", text)
    if not groups:
        return None
    total = 0.0
    scaled = False
    for number, scale in groups:
        if scale:
            total += float(number) * MONEY_SCALES[scale]
            scaled = True
    if not scaled:
        number = float(groups[0][0])
        if number < 1000 and field_hint in ("expected_ctc", "current_ctc") and currency == "INR":
            total = number * 100_000
            notes.append("No unit was said; assumed lakhs per annum")
        else:
            total = number
    if re.search(r"\b(per month|a month|monthly|every month)\b", text):
        total *= 12
        notes.append("Monthly amount converted to a yearly amount")
    return total, currency, notes


def _days(text: str) -> int | None:
    if re.search(r"\b(immediate(ly)?|right away|no notice|join now)\b", text):
        return 0
    total = 0.0
    found = False
    for number, unit in re.findall(r"(\d+(?:\.\d+)?)\s*(days?|weeks?|months?)\b", text):
        found = True
        total += float(number) * (30 if unit.startswith("month") else 7 if unit.startswith("week") else 1)
    return round(total) if found else None


def _years(text: str) -> float | None:
    if re.search(r"\b(fresher|no experience|zero experience)\b", text):
        return 0.0
    years = re.findall(r"(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b", text)
    months = re.findall(r"(\d+(?:\.\d+)?)\s*months?\b", text)
    if not years and not months:
        return None
    total = sum(float(y) for y in years) + sum(float(m) for m in months) / 12
    return round(total, 1)


def _email(text: str) -> str | None:
    spoken = re.sub(r"\bat the rate( of)?\b|\bat\b", "@", text)
    spoken = re.sub(r"\bdot\b", ".", spoken)
    spoken = re.sub(r"\bunderscore\b", "_", spoken)
    spoken = re.sub(r"\b(hyphen|dash)\b", "-", spoken)
    match = re.search(r"([a-z0-9._%+\- ]+)@([a-z0-9.\- ]+)", spoken)
    if not match:
        return None
    local = re.sub(r"\s+", "", match.group(1).split(" is ")[-1])
    local = re.sub(r"^(my|e ?mail|email|id|address)+", "", local)
    domain = re.sub(r"\s+", "", match.group(2)).strip(".")
    candidate = f"{local}@{domain}"
    return candidate if re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", candidate) else None


def _phone(text: str) -> str | None:
    tokens = text.split()
    digits = ""
    plus = False
    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token in ("plus", "+") and not digits:
            plus = True
        elif token in ("double", "triple") and i + 1 < len(tokens) and tokens[i + 1].isdigit():
            digits += tokens[i + 1] * (2 if token == "double" else 3)
            i += 1
        elif token.isdigit():
            digits += token
        i += 1
    if 10 <= len(digits) <= 15:
        return ("+" if plus else "") + digits
    return None


def _guess_field(text: str) -> str | None:
    if "@" in text or (re.search(r"\bat\b", text) and re.search(r"\bdot\b", text)):
        return "email"
    if re.search(r"\b(salary|ctc|package|compensation|lakhs?|lacs?|lpa|crores?|per annum|stipend)\b", text):
        if re.search(r"\b(expect\w*|looking for|desired|asking)\b", text):
            return "expected_ctc"
        if re.search(r"\b(current\w*|present|drawing|getting|earning|existing)\b", text):
            return "current_ctc"
        return None
    if re.search(r"\b(notice|join|joining|immediate\w*)\b", text):
        return "notice_period"
    if re.search(r"\b(experience|fresher)\b", text):
        return "total_experience"
    if re.search(r"\b(phone|mobile|number|contact)\b", text):
        return "phone"
    return None


def normalise_transcript(transcript: str, field: str | None = None) -> dict:
    cleaned = re.sub(r"\s+", " ", transcript).strip()
    lowered = cleaned.casefold()
    text = _words_to_digits(lowered)
    notes: list[str] = []
    target = field or _guess_field(lowered)

    result = {"cleaned_text": cleaned, "field": target, "value": None, "unit": None,
              "currency": None, "display_value": None, "confidence": "none", "notes": notes}

    if target in ("expected_ctc", "current_ctc") or (target is None and re.search(r"\b(lakhs?|lpa|crores?)\b", text)):
        money = _money(text, target)
        if money:
            amount, currency, money_notes = money
            notes.extend(money_notes)
            value = round(amount, 2)
            result.update(value=int(value) if value == int(value) else value, unit="per_year", currency=currency,
                          display_value=describe_salary(amount, currency),
                          confidence="low" if money_notes or target is None else "high")
            if target is None:
                notes.append("Say whether this is your current or expected CTC")
    elif target == "notice_period":
        days = _days(text)
        if days is not None:
            result.update(value=days, unit="days", display_value="Immediate" if days == 0 else f"{days} days",
                          confidence="high")
    elif target == "total_experience":
        years = _years(text)
        if years is not None:
            result.update(value=years, unit="years",
                          display_value=f"{format_number(years, 1)} year{'s' if years != 1 else ''}",
                          confidence="high")
    elif target == "email":
        email = _email(text)
        if email:
            result.update(value=email, display_value=email, confidence="high")
    elif target == "phone":
        phone = _phone(text)
        if phone:
            result.update(value=phone, display_value=phone, confidence="high")

    if result["value"] is None:
        notes.append("Could not find a value in what was said; please type or repeat it")
    return result
