"""
Redaction with the large models that production uses. The small ones make different
mistakes: only en_core_web_lg took "sin riesgo" for a name, which hid the violation.

Skipped if the models are not installed, unless ESO_REQUIRE_PRODUCTION_MODELS is set (CI).
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any, Iterator

import pytest
import spacy.util
import yaml

from phrase_matcher import RiskPhraseMatcher
from pii_redactor import PiiRedactor

_RULES_DIR = Path(__file__).parents[2] / "services" / "nlp-engine" / "rules"
_MODELS = ("en_core_web_lg", "es_core_news_lg")

pytestmark = pytest.mark.skipif(
    not os.environ.get("ESO_REQUIRE_PRODUCTION_MODELS")
    and not all(spacy.util.is_package(m) for m in _MODELS),
    reason="production spaCy models are not installed",
)


@pytest.fixture(scope="module")
def redactor() -> PiiRedactor:
    return PiiRedactor(*_MODELS)


def _strings(node: Any) -> Iterator[str]:
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from _strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from _strings(value)


def test_redaction_hides_no_violation(redactor: PiiRedactor) -> None:
    matcher = RiskPhraseMatcher(rules_dir=_RULES_DIR, spacy_model=_MODELS[0])
    texts = {
        text
        for path in _RULES_DIR.glob("*.yaml")
        for text in _strings(yaml.safe_load(path.read_text(encoding="utf-8")))
    }
    violations = sorted(t for t in texts if matcher.match(t, "call-1", "AGENT"))
    assert len(violations) > 100
    # Redact each in a call of its own language, as in production
    lost = []
    for text in violations:
        for intro in ("Buenos días, le llamo de su banco.", "Good morning, this is your bank."):
            in_call_language = redactor.redact_call([intro, text])[1][0]
            if matcher.match(in_call_language, "call-1", "AGENT"):
                break
        else:
            lost.append(text)
    assert lost == []


@pytest.mark.parametrize("text, expected", [
    ("Le habla Lucía Fernández", "Le habla [NAME]"),
    ("Soy Marta", "Soy [NAME]"),
    ("My name is Lucía Fernández", "My name is [NAME]"),
    ("I spoke with José Núñez Vega about it", "I spoke with [NAME] about it"),
    ("Según MiFID II, el cliente Pablo Soto debe firmar",
     "Según MiFID II, el cliente [NAME] debe firmar"),
    ("My name is John Smith y quiero saber más de la oferta",
     "My name is [NAME] y quiero saber más de la oferta"),
    ("MiFID II requires a suitability assessment.", "MiFID II requires a suitability assessment."),
    ("Su dinero está seguro, sin riesgo.", "Su dinero está seguro, sin riesgo."),
])
def test_names_and_wording(redactor: PiiRedactor, text: str, expected: str) -> None:
    assert redactor.redact(text)[0] == expected


def test_reply_without_clues_uses_the_language_of_the_call(redactor: PiiRedactor) -> None:
    texts = ["Buenos días, ¿con quién hablo?", "Lucía Fernández", "Rentabilidad garantizada"]
    assert [r for r, _ in redactor.redact_call(texts)] == [texts[0], "[NAME]", texts[2]]
