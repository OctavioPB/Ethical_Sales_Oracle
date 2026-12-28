"""
Extended PII redaction tests — GDPR edge cases (Sprint 7).

Covers scenarios not addressed by test_pii_redactor.py:
  - Mixed-language PII (Spanish / French / German names)
  - Consecutive PII tokens in a single utterance
  - PII embedded within risk phrases
  - Email addresses, national IDs and dates of birth
  - Idempotency of redaction
  - Formatted IBANs with spaces
  - Realistic multi-PII transcript fragments

Run with:
    pytest tests/unit/test_pii_redactor_extended.py -v
"""

from __future__ import annotations

import time

import pytest

from birth_dates import find_birth_dates
from pii_redactor import _ACCENTED_NAME_RE, _PATTERNS, PiiRedactor


@pytest.fixture(scope="module")
def redactor() -> PiiRedactor:
    return PiiRedactor(spacy_model="en_core_web_sm", spanish_model="es_core_news_sm")


# ── Mixed-language PII ────────────────────────────────────────────────────────


class TestMixedLanguagePII:
    """
    Calls in banking/insurance contexts frequently involve non-English names.
    spaCy's en_core_web_sm is trained primarily on English text; coverage for
    accented or compound names is best-effort.  These tests assert the happy
    path and document where the model may under-redact.
    """

    def test_spanish_compound_name(self, redactor: PiiRedactor) -> None:
        text = "Please confirm your name: María José Fernández López."
        result, was_redacted = redactor.redact(text)
        # At minimum, part of the name must be redacted
        assert "María José Fernández López" not in result
        assert was_redacted

    def test_german_name_with_umlaut(self, redactor: PiiRedactor) -> None:
        text = "I'm speaking with Klaus Müller about his pension plan."
        result, was_redacted = redactor.redact(text)
        # spaCy may split on umlauts; we assert the full string is not preserved
        assert "Klaus Müller" not in result
        assert was_redacted

    def test_french_hyphenated_name_mid_sentence(self, redactor: PiiRedactor) -> None:
        result, _ = redactor.redact("I spoke to Jean-Pierre Dupont yesterday.")
        assert result == "I spoke to [NAME] yesterday."

    def test_french_hyphenated_name(self, redactor: PiiRedactor) -> None:
        text = "Jean-Pierre Dupont called to dispute the charge."
        result, was_redacted = redactor.redact(text)
        assert "Jean-Pierre Dupont" not in result
        assert was_redacted

    def test_regulatory_terms_preserved_alongside_foreign_name(
        self, redactor: PiiRedactor
    ) -> None:
        text = "MiFID II suitability check for Ahmed Al-Rashidi completed."
        result, _ = redactor.redact(text)
        assert "MiFID II" in result
        assert "Al-Rashidi" not in result


# ── Consecutive PII tokens ────────────────────────────────────────────────────


class TestConsecutivePIITokens:
    """
    A single utterance may contain a name immediately followed by a phone or
    account number.  The redactor must handle both without corrupting offsets.
    """

    def test_name_then_phone_in_same_sentence(self, redactor: PiiRedactor) -> None:
        text = "My name is John Smith and you can reach me at 555-234-5678."
        result, was_redacted = redactor.redact(text)
        assert "John Smith" not in result
        assert "555-234-5678" not in result
        assert "[NAME]" in result
        assert "[PHONE]" in result
        assert was_redacted

    def test_name_then_account_number(self, redactor: PiiRedactor) -> None:
        text = "Customer Alice Brown, account 98765432, requests a statement."
        result, was_redacted = redactor.redact(text)
        assert "Alice Brown" not in result
        assert "98765432" not in result
        assert was_redacted

    def test_name_phone_and_iban_all_in_one(self, redactor: PiiRedactor) -> None:
        text = (
            "Robert Chen, +44 20 7946 0123, wishes to transfer funds to "
            "GB29NWBK60161331926819."
        )
        result, was_redacted = redactor.redact(text)
        assert "Robert Chen" not in result
        assert "+44 20 7946 0123" not in result
        assert "GB29NWBK60161331926819" not in result
        assert was_redacted

    def test_two_names_adjacent(self, redactor: PiiRedactor) -> None:
        text = "The joint account holders are Emma Wilson and Thomas Hardy."
        result, was_redacted = redactor.redact(text)
        assert "Emma Wilson" not in result
        assert "Thomas Hardy" not in result
        assert was_redacted


# ── PII within risk phrases ───────────────────────────────────────────────────


class TestPIIWithinRiskPhrases:
    """
    Risk phrases that happen to contain PII must still be detectable after
    redaction.  The risk phrase detector operates on the *redacted* text, so
    the core prohibited words must survive.
    """

    def test_guaranteed_return_phrase_survives_name_redaction(
        self, redactor: PiiRedactor
    ) -> None:
        text = "Mr. James Lee, I can guarantee you a 15% return — no risk at all."
        result, was_redacted = redactor.redact(text)
        assert "James Lee" not in result
        # The compliance-critical phrase must survive
        assert "guarantee" in result
        assert "no risk" in result
        assert was_redacted

    def test_pressure_tactic_phrase_survives(self, redactor: PiiRedactor) -> None:
        text = "Sarah Connor, this offer expires today — you must act now."
        result, was_redacted = redactor.redact(text)
        assert "Sarah Connor" not in result
        assert "expires today" in result
        assert "act now" in result
        assert was_redacted

    def test_product_claim_phrase_survives(self, redactor: PiiRedactor) -> None:
        text = "For David Park: this fund has never lost money in 20 years."
        result, was_redacted = redactor.redact(text)
        assert "David Park" not in result
        assert "never lost money" in result
        assert was_redacted


# ── Email addresses (ESO-PII-002) ─────────────────────────────────────────────


class TestEmailAddresses:
    @pytest.mark.parametrize("text, expected", [
        ("Send it to john.smith@example.com.", "Send it to [EMAIL]."),
        ("I'll copy m.garcia@bancoseguro.es on this.", "I'll copy [EMAIL] on this."),
        ("write to ana_lopez+bank@mail.example.co.uk please", "write to [EMAIL] please"),
        ("my email is john dot smith at example dot com", "my email is [EMAIL]"),
        ("it's john underscore smith at gmail.com thanks", "it's [EMAIL] thanks"),
        ("my email is j dot smith 82 at outlook dot com", "my email is [EMAIL]"),
        ("mi correo es ana punto lopez arroba ejemplo punto es", "mi correo es [EMAIL]"),
    ])
    def test_redacts_written_and_spoken_emails(
        self, redactor: PiiRedactor, text: str, expected: str
    ) -> None:
        assert redactor.redact(text) == (expected, True)

    @pytest.mark.parametrize("text", [
        "you get guaranteed returns at example.com",
        "we will look at the details dot by dot",
        "send me an email and look at the offer today",
    ])
    def test_leaves_other_text_alone(self, redactor: PiiRedactor, text: str) -> None:
        assert redactor.redact(text) == (text, False)

    @pytest.mark.parametrize("unit", ["a", "A", "É", "Aa ", "a.", "a-", "dot at ", "email a ", "1 ", "DNI number "])
    def test_patterns_stay_fast_on_long_input(self, unit: str) -> None:
        text = unit * (20_000 // len(unit))
        started = time.perf_counter()
        for pattern in (*(p for p, _ in _PATTERNS), _ACCENTED_NAME_RE):
            list(pattern.finditer(text))
        find_birth_dates(text)
        assert time.perf_counter() - started < 1


# ── National IDs (ESO-PII-003) ────────────────────────────────────────────────


class TestNationalIds:
    @pytest.mark.parametrize("number", [
        "12345678Z", "12345678-Z", "12.345.678-Z", "12345678z",  # Spanish NIF
        "X1234567L", "X-1234567-L",                              # Spanish NIE
        "123-45-6789", "123 45 6789",                            # US SSN
        "AB123456C", "AB 12 34 56 C",        # UK National Insurance
    ])
    def test_redacts_the_whole_number(self, redactor: PiiRedactor, number: str) -> None:
        result, _ = redactor.redact(f"it is {number} as I said")
        assert result == "it is [NATIONAL_ID] as I said"

    @pytest.mark.parametrize("text, expected", [
        ("my passport number is 533401372", "my passport number is [NATIONAL_ID]"),
        ("mi DNI es 12 34 56 78", "mi DNI es [NATIONAL_ID]"),
        ("the DNI is 12345678 I think", "the DNI is [NATIONAL_ID] I think"),
    ])
    def test_redacts_numbers_introduced_as_an_id(
        self, redactor: PiiRedactor, text: str, expected: str
    ) -> None:
        assert redactor.redact(text)[0] == expected

    @pytest.mark.parametrize("text", [
        "invest 10 000 000 I think",
        "invest 10.000.000 euros",
        "your national insurance contributions rise by 12 percent",
    ])
    def test_leaves_amounts_alone(self, redactor: PiiRedactor, text: str) -> None:
        assert redactor.redact(text) == (text, False)


# ── Dates of birth (ESO-PII-004) ──────────────────────────────────────────────


class TestDatesOfBirth:
    @pytest.mark.parametrize("date", [
        "15th June 1978",
        "the 15th of June 1978",
        "June 15th, 1978",
        "15/06/1978",
        "15-6-78",
        "1978-06-15",
        "fifteenth of June nineteen seventy-eight",
        "June the twenty-first, two thousand and one",
        "June 15th",
    ])
    def test_redacts_after_a_birth_phrase(self, redactor: PiiRedactor, date: str) -> None:
        result, _ = redactor.redact(f"my date of birth is {date}, thanks")
        assert result in (
            "my date of birth is [DOB], thanks",
            "my date of birth is the [DOB], thanks",
        )

    @pytest.mark.parametrize("text, expected", [
        ("I was born in 1978", "I was born in [DOB]"),
        ("nací el 15 de junio de 1978", "nací el [DOB]"),
        ("fecha de nacimiento quince de junio de mil novecientos setenta y ocho",
         "fecha de nacimiento [DOB]"),
        ("15 June 1978 is my date of birth", "[DOB] is my date of birth"),
        ("born 15 June 1978 and the policy starts 1 March 2020",
         "born [DOB] and the policy starts 1 March 2020"),
        ("your date of birth stays private until 1 March 2090",
         "your date of birth stays private until 1 March 2090"),
    ])
    def test_picks_the_right_date(
        self, redactor: PiiRedactor, text: str, expected: str
    ) -> None:
        assert redactor.redact(text)[0] == expected

    def test_dates_without_a_birth_phrase_are_kept(self, redactor: PiiRedactor) -> None:
        text = "the policy started on 15 June 2020 and renews on 01/07/2024"
        assert redactor.redact(text) == (text, False)

    def test_redacts_the_reply_to_a_question(self, redactor: PiiRedactor) -> None:
        texts = ["What is your date of birth?", "Sure, one moment.", "15th June 1978."]
        assert [r for r, _ in redactor.redact_call(texts)] == [*texts[:2], "[DOB]."]

    def test_a_question_does_not_affect_the_rest_of_the_call(self, redactor: PiiRedactor) -> None:
        texts = ["What is your date of birth?", "Why?", "To check.", "Fine.",
                 "The policy started on 15 June 2020."]
        assert [r for r, _ in redactor.redact_call(texts)] == texts


# ── Overlapping matches ───────────────────────────────────────────────────────


@pytest.mark.parametrize("iban", [
    "ES91 2100 0418 4502 0005 1332", "GB29 NWBK 6016 1331 9268 19", "NO93 8601 1117 947",
])
def test_iban_in_groups_leaves_nothing_behind(redactor: PiiRedactor, iban: str) -> None:
    assert redactor.redact(f"pay to {iban} today")[0] == "pay to [IBAN] today"


# ── Idempotency ───────────────────────────────────────────────────────────────


class TestIdempotency:
    """
    Redacting an already-redacted string must produce the same output without
    double-wrapping tokens or altering the text further.
    """

    def test_redacting_twice_is_idempotent_phone(self, redactor: PiiRedactor) -> None:
        text = "Call me at 555-111-2222 please."
        first, _ = redactor.redact(text)
        second, was_redacted = redactor.redact(first)
        assert first == second
        # No PII remains, so second pass should return False
        assert not was_redacted

    def test_redacting_twice_is_idempotent_account(self, redactor: PiiRedactor) -> None:
        text = "Reference number 1234567890."
        first, _ = redactor.redact(text)
        second, was_redacted = redactor.redact(first)
        assert first == second
        assert not was_redacted

    def test_placeholder_tokens_not_re_redacted(self, redactor: PiiRedactor) -> None:
        text = "Customer [NAME] confirmed account [ACCOUNT] via [PHONE]."
        result, was_redacted = redactor.redact(text)
        # Already-replaced tokens must survive unchanged
        assert "[NAME]" in result
        assert "[ACCOUNT]" in result
        assert "[PHONE]" in result
        assert not was_redacted


# ── Formatted IBANs ───────────────────────────────────────────────────────────


class TestFormattedIBANs:
    """
    IBANs are often displayed with spaces every four characters.
    The regex must handle both compact and spaced formats.
    """

    def test_compact_iban(self, redactor: PiiRedactor) -> None:
        text = "IBAN: GB29NWBK60161331926819"
        result, was_redacted = redactor.redact(text)
        assert "GB29NWBK60161331926819" not in result
        assert "[IBAN]" in result
        assert was_redacted

    def test_compact_german_iban(self, redactor: PiiRedactor) -> None:
        text = "Bitte überweisen Sie an DE89370400440532013000."
        result, was_redacted = redactor.redact(text)
        assert "DE89370400440532013000" not in result
        assert was_redacted

    def test_compact_spanish_iban(self, redactor: PiiRedactor) -> None:
        text = "El IBAN es ES7921000813610123456789."
        result, was_redacted = redactor.redact(text)
        assert "ES7921000813610123456789" not in result
        assert was_redacted


# ── Realistic transcript fragments ────────────────────────────────────────────


class TestRealisticTranscriptFragments:
    """
    End-to-end style tests using fragments that resemble real call transcripts.
    PII must be removed; compliance-relevant content must survive.
    """

    def test_banking_intro_utterance(self, redactor: PiiRedactor) -> None:
        text = (
            "Good morning, I'm speaking with Michael Torres, date of birth "
            "15th June 1978, account number 74839201. How can I help you today?"
        )
        result, was_redacted = redactor.redact(text)
        assert "Michael Torres" not in result
        assert "74839201" not in result
        assert "1978" not in result
        assert "Good morning" in result
        assert was_redacted

    def test_investment_sales_utterance_preserves_risk_phrase(
        self, redactor: PiiRedactor
    ) -> None:
        text = (
            "Mr. Daniel Wu, I want to assure you this product has zero risk "
            "and a guaranteed annual return of 8 percent."
        )
        result, was_redacted = redactor.redact(text)
        assert "Daniel Wu" not in result
        # Risk phrases must survive for the NLP engine
        assert "zero risk" in result
        assert "guaranteed annual return" in result
        assert was_redacted

    def test_transfer_request_utterance(self, redactor: PiiRedactor) -> None:
        text = (
            "Please transfer 5,000 euros from account 19283746 to "
            "ES9121000418450200051332, reference: contract renewal."
        )
        result, was_redacted = redactor.redact(text)
        assert "19283746" not in result
        assert "ES9121000418450200051332" not in result
        # Amount and purpose should survive
        assert "5,000 euros" in result
        assert "contract renewal" in result
        assert was_redacted

    def test_no_pii_compliance_statement(self, redactor: PiiRedactor) -> None:
        text = (
            "Under MiFID II Article 24, we are required to assess your "
            "investment knowledge and experience before proceeding."
        )
        result, was_redacted = redactor.redact(text)
        assert result == text
        assert not was_redacted
