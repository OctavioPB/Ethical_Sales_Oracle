"""
PII Redaction using spaCy NER + regex.

Detected and replaced:
  PERSON entities (spaCy NER)  → [NAME]
  Phone numbers (regex)        → [PHONE]
  IBANs (regex)                → [IBAN]
  Account / card numbers       → [ACCOUNT]  (8+ digits, or a card in groups of four)

NOT redacted (intentionally preserved):
  ORG / product names, regulatory terms, dates, currencies.
"""

from __future__ import annotations

import re

from errors import ModelLoadError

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

# IBAN: 2-letter country code + 2 check digits + up to 30 alphanum chars
_IBAN_RE = re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{4}\d{7}(?:[A-Z0-9]?){0,16}\b")

# Account / card numbers: 8+ consecutive digits, or a card in groups of four
_ACCOUNT_RE = re.compile(r"(?<!\d)(?:\d{8,}|\d{4}(?:[\s\-]\d{4}){3})(?!\d)")

# French compound first names, which spaCy often misses mid-sentence
_COMPOUND_NAME_RE = re.compile(
    r"\b(?:Jean|Marie|Anne|Pierre|Paul|Louis|Charles|Marc|Yves|Claude)"
    r"-[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+[A-ZÀ-Ý][a-zà-ÿ]+)?\b"
)


class PiiRedactor:
    """
    Loads a spaCy model once and reuses it across calls.
    Use `en_core_web_lg` in production; `en_core_web_sm` is sufficient for tests.
    """

    def __init__(self, spacy_model: str = "en_core_web_lg") -> None:
        try:
            import spacy  # type: ignore[import]

            self._nlp = spacy.load(spacy_model, exclude=["parser", "lemmatizer", "senter"])
        except OSError as exc:
            raise ModelLoadError(
                f"spaCy model '{spacy_model}' not found. "
                f"Run: python -m spacy download {spacy_model}"
            ) from exc
        except ImportError as exc:
            raise ModelLoadError("spaCy is not installed. Run: pip install spacy") from exc

    def redact(self, text: str) -> tuple[str, bool]:
        """
        Returns (redacted_text, was_pii_found).
        Order matters: IBANs and account numbers go before domestic phones, whose
        looser pattern would otherwise claim them.
        """
        if not text or not text.strip():
            return text, False

        redacted = text
        was_redacted = False

        # ── 1. spaCy NER: PERSON entities ───────────────────────────────────
        doc = self._nlp(redacted)
        # Collect in reverse char-offset order to preserve positions during replacement
        person_spans = [
            (ent.start_char, ent.end_char)
            for ent in doc.ents
            if ent.label_ == "PERSON"
        ]
        for start, end in sorted(person_spans, reverse=True):
            redacted = redacted[:start] + "[NAME]" + redacted[end:]
            was_redacted = True

        # ── 2. Patterns, most specific first ────────────────────────────────
        for pattern, token in (
            (_COMPOUND_NAME_RE, "[NAME]"),
            (_IBAN_RE, "[IBAN]"),
            (_INTL_PHONE_RE, "[PHONE]"),
            (_ACCOUNT_RE, "[ACCOUNT]"),
            (_PHONE_RE, "[PHONE]"),
        ):
            redacted, count = pattern.subn(token, redacted)
            was_redacted = was_redacted or count > 0

        return redacted, was_redacted
