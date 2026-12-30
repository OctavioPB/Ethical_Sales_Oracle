"""Identifies exactly what produced a score: detection code, rules, prompt and models."""

from __future__ import annotations

import hashlib
from pathlib import Path

_RISK_SCORER_DIR = Path(__file__).parent

# Cleaning and redaction count too: they change the text that the rules and the LLM see
_NLP_FILES = (
    "cleaner.py",
    "pii_redactor.py",
    "birth_dates.py",
    "language.py",
    "phrase_matcher.py",
    "disclaimer_checker.py",
    "sentence_context.py",
    "speaker_check.py",
)


def detector_version(
    nlp_engine_dir: Path, prompt_version: str, llm_model: str, spacy_model: str, spanish_model: str
) -> str:
    """
    e.g. "rules-3fa1c09b77de/spacy-en_core_web_lg+es_core_news_lg/prompt-v1/claude-sonnet-4-6".
    The hash changes when a rule, the redaction or matching code or the scoring weights change.
    """
    files = [
        *sorted((nlp_engine_dir / "rules").glob("*.yaml")),
        *(nlp_engine_dir / name for name in _NLP_FILES),
        _RISK_SCORER_DIR / "score_aggregator.py",
    ]
    digest = hashlib.sha256()
    for path in files:
        # Ignore line-ending differences between Windows and Linux checkouts
        content = path.read_bytes().replace(b"\r\n", b"\n")
        digest.update(path.name.encode() + b"\0" + content + b"\0")
    return (
        f"rules-{digest.hexdigest()[:12]}/spacy-{spacy_model}+{spanish_model}"
        f"/prompt-{prompt_version}/{llm_model}"
    )
