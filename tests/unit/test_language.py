from __future__ import annotations

import pytest

from language import languages_in, main_language


def test_main_language_ignores_a_few_foreign_sentences() -> None:
    spanish = ["Buenos días, le llamo de su banco.", "¿Qué quiere usted?", "Thank you very much."]
    assert main_language(spanish) == "es"
    assert main_language(["What would you like?", "Muy bien.", "This is the offer."]) == "en"
    assert main_language([]) == "en"


@pytest.mark.parametrize("text, expected", [
    ("Su dinero está seguro.", ("es",)),
    ("Your money is safe with us.", ("en",)),
    ("My name is John Smith y quiero saber más de la oferta", ("en", "es")),
    ("Carmen Ruiz", ("es",)),  # no clue: falls back to the language of the call
])
def test_languages_of_one_utterance(text: str, expected: tuple[str, ...]) -> None:
    assert languages_in(text, default="es") == expected
