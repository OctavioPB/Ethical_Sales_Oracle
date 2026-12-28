"""
PII Redaction using spaCy NER + regex.

Detected and replaced:
  Names (spaCy NER)            → [NAME]  (English or Spanish model, by language)
  Phone numbers (regex)        → [PHONE]
  IBANs (regex)                → [IBAN]
  Email addresses (regex)      → [EMAIL]  (written, or spoken as "john at example dot com")
  National IDs (regex)         → [NATIONAL_ID]  (Spanish NIF/NIE, US SSN, UK National
                                 Insurance, or any number introduced as an ID or passport)
  Dates of birth (birth_dates) → [DOB]
  Account / card numbers       → [ACCOUNT]  (8+ digits, or a card in groups of four)

NOT redacted (intentionally preserved):
  ORG / product names, regulatory terms, other dates, currencies.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Iterable

import spacy
import spacy.util

from birth_dates import REPLY_WINDOW, Span, find_birth_dates, mentions_birth_date
from errors import ModelLoadError
from language import Language, languages_in, main_language

# ── Regex patterns ──────────────────────────────────────────────────────────
# Every number pattern is anchored on both sides: an unanchored match redacts
# only part of a longer number and leaves the remaining digits readable.

# International phone: + and 8–15 digits (E.164), in any grouping
_INTL_PHONE_RE = re.compile(r"\+\d(?:[\s.\-()]{0,2}\d){7,14}(?!\d)")

# Domestic phone
_PHONE_RE = re.compile(
    r"""
    (?<!\d)
    (?:
        # Spanish: 612 345 678 or 612 34 56 78. No dots: 750.000.000 is an amount.
        [6-9]\d{2} (?: (?:[\s\-]\d{3}){2} | (?:[\s\-]\d{2}){3} )
        |
        (?:\(?\d{2,4}\)?[\s.\-]?)?     # optional area code
        \d{3,5}[\s.\-]?\d{4,6}         # main number
    )
    (?!\d)
    """,
    re.VERBOSE,
)

# IBAN: country code, 2 check digits and 11–30 characters, compact or in groups of four
_IBAN_RE = re.compile(
    r"\b[A-Z]{2}\d{2}(?:[A-Z0-9]{4}\d{7}[A-Z0-9]{0,16}"
    r"|(?:[ \-][A-Z0-9]{4}){2,7}(?:[ \-][A-Z0-9]{1,3})?)\b"
)

# The lookbehinds and repeat limits below keep matching time linear on long input
_EMAIL_RE = re.compile(r"(?<![\w.+%-])[\w.+%-]+@[\w-]+(?:\.[\w-]+)+")

# Email read aloud. "at" is an ordinary word ("returns at example.com"), so it only counts
# after a mention of email or before a webmail provider; "arroba" always counts.
_SPOKEN_SEP = r"\s+(?:dot|punto|underscore|guion\s+bajo|guión\s+bajo|dash|hyphen|guion|guión)\s+"
_SPOKEN_LOCAL = rf"(?<![\w.+-])[\w.+-]+(?:{_SPOKEN_SEP}[\w.+-]+){{0,5}}(?:\s+\d{{1,4}})?"
_SPOKEN_DOT = r"(?:\s+(?:dot|punto)\s+|\.)"
_SPOKEN_DOMAIN = rf"[\w-]+(?:{_SPOKEN_DOT}[a-z][\w-]*){{1,4}}"
_WEBMAIL = (
    rf"(?:g\s?mail|hotmail|outlook|yahoo|icloud|live|proton\s?mail){_SPOKEN_DOT}[a-z]{{2,}}"
    rf"(?:{_SPOKEN_DOT}[a-z]{{2}}\b)?"
)
_SPOKEN_EMAIL_RES = (
    re.compile(rf"{_SPOKEN_LOCAL}\s+arroba\s+{_SPOKEN_DOMAIN}", re.IGNORECASE),
    re.compile(rf"{_SPOKEN_LOCAL}\s+at\s+{_WEBMAIL}", re.IGNORECASE),
    re.compile(
        rf"\be-?mail\b[^.?!]{{0,40}}?(?P<pii>{_SPOKEN_LOCAL}\s+at\s+{_SPOKEN_DOMAIN})",
        re.IGNORECASE,
    ),
)

# The only letters used in a Spanish NIF/NIE. Leaves out I, so "10 000 000 I think" is safe.
_NIF_LETTER = "[TRWAGMYFPDXBNJZSQVHLCKE]"
_NATIONAL_ID_RES = (
    # Spanish NIF and NIE: 12345678Z, 12.345.678-Z, X1234567L
    re.compile(rf"(?<![\w.])\d{{2}}[.\s]?\d{{3}}[.\s]?\d{{3}}[\s\-]?{_NIF_LETTER}\b"),
    re.compile(rf"\b[XYZ][\s\-]?\d[.\s]?\d{{3}}[.\s]?\d{{3}}[\s\-]?{_NIF_LETTER}\b"),
    re.compile(rf"(?<!\w)(?:\d{{8}}|[xyz]\d{{7}}){_NIF_LETTER}\b", re.IGNORECASE),
    # US Social Security number
    re.compile(r"(?<![\d\-])\d{3}([\s\-])\d{2}\1\d{4}(?![\d\-])"),
    # UK National Insurance number
    re.compile(r"\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b"),
    # Any number introduced as an ID, in case the format is unknown or transcribed wrongly
    re.compile(
        r"\b(?:(?i:passport|pasaporte|dni|nie|nif|ssn|social\s+security|national\s+insurance"
        r"|seguridad\s+social|national\s+id|identity\s+(?:card|document))|ID)\b"
        r"(?:[\s,:]+(?i:number|n[uú]mero|no|card|is|es|it's|my|mi|el|the)\b\.?){0,4}[\s,:]+"
        rf"(?P<pii>[A-Za-z]{{0,3}}[\s\-]?\d(?:[\s.\-]?\d){{5,11}}(?:[\s\-]?{_NIF_LETTER}\b)?)"
    ),
)

# Account / card numbers: 8+ consecutive digits, or a card in groups of four
_ACCOUNT_RE = re.compile(r"(?<!\d)(?:\d{8,}|\d{4}(?:[\s\-]\d{4}){3})(?!\d)")

# French compound first names, which spaCy often misses mid-sentence
_COMPOUND_NAME_RE = re.compile(
    r"\b(?:Jean|Marie|Anne|Pierre|Paul|Louis|Charles|Marc|Yves|Claude)"
    r"-[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+[A-ZÀ-Ý][a-zà-ÿ]+)?\b"
)

# Foreign names in English speech, which both models often miss ("My name is Lucía
# Fernández"): capitalised words in a row, at least one with an accent. Also catches some
# places. English rule phrases have no accents, so this cannot hide a violation.
_ACCENTED_NAME_RE = re.compile(
    r"(?<![\w'-])(?:[A-Z][\w'-]*\s+){0,3}(?=[\w'-]*[À-ÖØ-öø-ÿ])[A-ZÀ-ÖØ-Þ][\w'-]+"
    r"(?:\s+[A-ZÀ-ÖØ-Þ][\w'-]+){0,3}"
)

# en_core_web_lg takes these for people
_NOT_A_NAME_RE = re.compile(r"MiFID(?:\s+(?:II|2))?", re.IGNORECASE)

# The English and Spanish models name their person label differently
_PERSON_LABELS = {"PERSON", "PER"}

_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (_EMAIL_RE, "[EMAIL]"),
    *((pattern, "[EMAIL]") for pattern in _SPOKEN_EMAIL_RES),
    (_IBAN_RE, "[IBAN]"),
    (_INTL_PHONE_RE, "[PHONE]"),
    *((pattern, "[NATIONAL_ID]") for pattern in _NATIONAL_ID_RES),
    (_ACCOUNT_RE, "[ACCOUNT]"),
    (_PHONE_RE, "[PHONE]"),
    (_COMPOUND_NAME_RE, "[NAME]"),
)


class PiiRedactor:
    """
    Finds names with a model for the language spoken. On Spanish, the English model
    replaces ordinary phrases such as "sin riesgo", which hides them from the rules.

    Each model is loaded on first use and then reused. Use the large models in production;
    the small ones (en_core_web_sm, es_core_news_sm) are for tests.
    """

    def __init__(
        self, spacy_model: str = "en_core_web_lg", spanish_model: str = "es_core_news_lg"
    ) -> None:
        self._model_names: dict[Language, str] = {"en": spacy_model, "es": spanish_model}
        self._models: dict[Language, Any] = {}
        # Check both now, so a missing model does not surface only at the first Spanish call
        for name in self._model_names.values():
            if not spacy.util.is_package(name) and not Path(name).exists():
                raise ModelLoadError(
                    f"spaCy model '{name}' not found. Run: python -m spacy download {name}"
                )

    def _model(self, language: Language) -> Any:
        if language not in self._models:
            self._models[language] = spacy.load(
                self._model_names[language], exclude=["parser", "lemmatizer", "senter"]
            )
        return self._models[language]

    def redact(self, text: str) -> tuple[str, bool]:
        """Returns (redacted_text, was_pii_found) for one utterance on its own."""
        return self._redact(text, main_language([text]), is_birth_date_reply=False)

    def redact_call(self, texts: Iterable[str]) -> list[tuple[str, bool]]:
        """
        Redacts the utterances of one call, in order. Prefer this to redact(): a date of
        birth can often only be recognised from the question before it, and the language of
        a short reply only from the rest of the call.
        """
        texts = list(texts)
        language = main_language(texts)
        results: list[tuple[str, bool]] = []
        replies_left = 0
        for text in texts:
            results.append(self._redact(text, language, is_birth_date_reply=replies_left > 0))
            replies_left = REPLY_WINDOW if mentions_birth_date(text) else replies_left - 1
        return results

    def _redact(
        self, text: str, call_language: Language, is_birth_date_reply: bool
    ) -> tuple[str, bool]:
        if not text or not text.strip():
            return text, False

        # Most specific first: where two overlap, the first one names the replacement
        found: list[tuple[Span, str]] = []
        for pattern, token in _PATTERNS:
            group = "pii" if "pii" in pattern.groupindex else 0
            found += [(m.span(group), token) for m in pattern.finditer(text)]
        found += [(span, "[DOB]") for span in find_birth_dates(text, is_birth_date_reply)]
        languages = languages_in(text, default=call_language)
        if languages == ("en",):
            found += [(m.span(), "[NAME]") for m in _ACCENTED_NAME_RE.finditer(text)]
        found += [
            ((ent.start_char, ent.end_char), "[NAME]")
            for language in languages
            for ent in self._model(language)(text).ents
            if ent.label_ in _PERSON_LABELS and not _NOT_A_NAME_RE.fullmatch(ent.text.strip())
        ]

        redacted = text
        for (start, end), token in sorted(_merge_overlaps(found), reverse=True):
            redacted = redacted[:start] + token + redacted[end:]
        return redacted, bool(found)


def _merge_overlaps(found: list[tuple[Span, str]]) -> list[tuple[Span, str]]:
    """
    Joins overlapping matches into one that covers them all, so that no part of either
    is left readable.
    """
    merged: list[tuple[Span, str]] = []
    for (start, end), token in found:
        separate: list[tuple[Span, str]] = []
        for other_span, other_token in merged:
            if other_span[0] < end and start < other_span[1]:
                start, end = min(start, other_span[0]), max(end, other_span[1])
                token = other_token
            else:
                separate.append((other_span, other_token))
        merged = [*separate, ((start, end), token)]
    return merged
