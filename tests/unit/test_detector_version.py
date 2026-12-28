from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from detector_version import _NLP_FILES, detector_version

_NLP = Path(__file__).parents[2] / "services" / "nlp-engine"


def _version(nlp_dir: Path) -> str:
    return detector_version(nlp_dir, "v1", "model-x", "en_core_web_lg", "es_core_news_lg")


@pytest.fixture
def nlp_copy(tmp_path: Path) -> Path:
    shutil.copytree(_NLP / "rules", tmp_path / "rules")
    for name in _NLP_FILES:
        shutil.copy(_NLP / name, tmp_path / name)
    return tmp_path


def test_names_prompt_and_models() -> None:
    version = _version(_NLP)
    assert version.startswith("rules-")
    assert version.endswith("/spacy-en_core_web_lg+es_core_news_lg/prompt-v1/model-x")


@pytest.mark.parametrize("target", ["rules/pressure_tactics.yaml", "phrase_matcher.py", "birth_dates.py"])
def test_changes_with_rules_and_code(nlp_copy: Path, target: str) -> None:
    before = _version(nlp_copy)
    with (nlp_copy / target).open("a", encoding="utf-8") as f:
        f.write("\n# changed\n")
    assert _version(nlp_copy) != before


def test_ignores_line_endings(nlp_copy: Path) -> None:
    path = nlp_copy / "phrase_matcher.py"
    unix = path.read_bytes().replace(b"\r\n", b"\n")
    path.write_bytes(unix)
    before = _version(nlp_copy)
    path.write_bytes(unix.replace(b"\n", b"\r\n"))
    assert _version(nlp_copy) == before
