"""Finds the wording around a matched phrase, within its own sentence."""

from __future__ import annotations

import re
from typing import NamedTuple

# Sentence end: punctuation followed by a space or the end, so "3.5" is not split
_SENTENCE_END_RE = re.compile(r"[.?!]+(?=\s|$)")


class SentenceContext(NamedTuple):
    before: str
    after: str
    is_question: bool


def sentence_context(text: str, start: int, end: int) -> SentenceContext:
    """The rest of the sentence on each side of text[start:end]."""
    sentence_start = 0
    for boundary in _SENTENCE_END_RE.finditer(text, 0, start):
        sentence_start = boundary.end()
    closing = _SENTENCE_END_RE.search(text, end)
    sentence_end = closing.start() if closing else len(text)
    return SentenceContext(
        before=text[sentence_start:start],
        after=text[end:sentence_end],
        is_question=bool(closing and "?" in closing.group(0)),
    )
