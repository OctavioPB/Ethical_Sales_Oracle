"""
Tells English from Spanish by counting common words.

Any other language counts as English, the default.
"""

from __future__ import annotations

import re
from typing import Iterable, Literal

from spacy.lang.en.stop_words import STOP_WORDS as _ENGLISH
from spacy.lang.es.stop_words import STOP_WORDS as _SPANISH

Language = Literal["en", "es"]

_WORD_RE = re.compile(r"[^\W\d_]+")

# Words that exist in both lists ("no", "me", "has") say nothing
_ENGLISH_ONLY = _ENGLISH - _SPANISH
_SPANISH_ONLY = _SPANISH - _ENGLISH

# With at least this many words of each language, a sentence counts as mixed
_MIXED_MIN_WORDS = 2


def _count(text: str) -> tuple[int, int]:
    words = _WORD_RE.findall(text.lower())
    return sum(w in _ENGLISH_ONLY for w in words), sum(w in _SPANISH_ONLY for w in words)


def main_language(texts: Iterable[str]) -> Language:
    """The language most of a call is in."""
    english = spanish = 0
    for text in texts:
        en, es = _count(text)
        english += en
        spanish += es
    return "es" if spanish > english else "en"


def languages_in(text: str, default: Language) -> tuple[Language, ...]:
    """
    Languages of one utterance: both if it mixes them, or the default if it gives no clue
    ("Carmen Ruiz").
    """
    english, spanish = _count(text)
    if min(english, spanish) >= _MIXED_MIN_WORDS:
        return ("en", "es")
    if english == spanish:
        return (default,)
    return ("es",) if spanish > english else ("en",)
