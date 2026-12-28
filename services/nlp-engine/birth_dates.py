"""
Finds dates of birth in English and Spanish speech.

Ordinary dates (policy start, contract signature) must survive redaction, so a date
counts as a date of birth only next to a phrase such as "date of birth" or "nací", or
in reply to one: "What is your date of birth?" / "15th June 1978".
"""

from __future__ import annotations

import re
from datetime import datetime, timezone

Span = tuple[int, int]

_CONTEXT_RE = re.compile(
    r"\b(?:date\s+of\s+birth|birth\s*-?\s*date|birthday|d\.?o\.?b|born"
    r"|fecha\s+de\s+nacimiento|naci(?:miento|d[oa])|nac[ií]|cumplea[ñn]os)\b",
    re.IGNORECASE,
)

_MONTH = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?"
    r"|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
    r"|enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre"
    r"|diciembre)\b\.?"
)
_ORDINAL = (
    r"(?:(?:twenty|thirty)[\s-])?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)"
    r"|tenth|eleventh|twelfth|(?:thir|four|fif|six|seven|eigh|nine)teenth|twentieth|thirtieth"
)
_SPANISH_DAY = (
    r"(?:treinta|veinte)(?:\s+y\s+uno)?|veinti\w+|primero|uno|dos|tres|cuatro|cinco|seis|siete"
    r"|ocho|nueve|diez|once|doce|trece|catorce|quince|diecis[eé]is|dieci\w+"
)
_DAY = rf"(?:\d{{1,2}}(?:st|nd|rd|th|º)?|{_ORDINAL}|{_SPANISH_DAY})"

_UNIT = r"(?:one|two|three|four|five|six|seven|eight|nine)"
_TENS = (
    rf"(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]{_UNIT})?"
    rf"|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:oh|o)[\s-]{_UNIT}|hundred)"
)
_SPANISH_UNIT = r"(?:uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)"
_SPANISH_TENS = (
    r"(?:(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|veinte)"
    rf"(?:\s+y\s+{_SPANISH_UNIT})?|veinti\w+|dieci\w+|diez|once|doce|trece|catorce|quince"
    rf"|{_SPANISH_UNIT})"
)
_YEAR_WORDS = (
    rf"(?:nineteen|twenty)[\s-]{_TENS}|two\s+thousand(?:\s+(?:and\s+)?(?:{_TENS}|{_UNIT}))?"
    rf"|mil\s+novecientos(?:\s+{_SPANISH_TENS})?|dos\s+mil(?:\s+{_SPANISH_TENS})?"
)
_JOIN = r"(?:\s*,\s*|\s+)(?:(?:of|in|de|del|en)\s+)?"


def _year(n: int) -> str:
    return rf"(?:(?P<year{n}>(?:19|20)\d{{2}})(?!\d)|{_YEAR_WORDS})"


_DATE_RE = re.compile(
    r"(?<![\w.,/-])(?:"
    # 15th of June 1978 / 15 de junio de 1978
    rf"{_DAY}\s+(?:(?:of|de)\s+)?{_MONTH}(?:{_JOIN}{_year(1)})?"
    # June 15th, 1978 / June the fifteenth
    rf"|{_MONTH}\s+(?:the\s+)?{_DAY}(?:{_JOIN}{_year(2)})?"
    # June 1978
    rf"|{_MONTH}{_JOIN}{_year(3)}"
    # 15/06/1978, 15-6-78, 15 06 1978
    r"|\d{1,2}(?P<sep1>[\s./-])\d{1,2}(?P=sep1)(?P<year4>(?:19|20)\d{2}|\d{2})"
    # 1978-06-15
    r"|(?P<year5>(?:19|20)\d{2})(?P<sep2>[./-])\d{1,2}(?P=sep2)\d{1,2}"
    # 1978
    rf"|{_year(6)}"
    r")(?![\w%]|[.,]\d)",
    re.IGNORECASE,
)

# How far from the phrase the date may be, in characters
_MAX_AFTER = 60
_MAX_BEFORE = 40

# How many utterances after the question the answer may come
REPLY_WINDOW = 3


def mentions_birth_date(text: str) -> bool:
    return _CONTEXT_RE.search(text) is not None


def find_birth_dates(text: str, is_reply: bool = False) -> list[Span]:
    """is_reply: a recent utterance asked for or mentioned a date of birth."""
    dates = [m.span() for m in _DATE_RE.finditer(text) if _is_past(m)]
    found: set[Span] = set()
    for context in _CONTEXT_RE.finditer(text):
        after = [d for d in dates if 0 <= d[0] - context.end() <= _MAX_AFTER]
        before = [d for d in dates if 0 <= context.start() - d[1] <= _MAX_BEFORE]
        if after:
            found.add(after[0])
        elif before:
            found.add(before[-1])
    if is_reply and not found and dates:
        found.add(dates[0])
    return sorted(found)


def _is_past(match: re.Match[str]) -> bool:
    """Rules out future dates, such as a renewal mentioned in the same sentence."""
    years = [v for k, v in match.groupdict().items() if k.startswith("year") and v]
    return not years or len(years[0]) == 2 or int(years[0]) <= datetime.now(timezone.utc).year
