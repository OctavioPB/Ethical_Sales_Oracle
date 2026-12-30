"""
Compliance regression suite — Sprint 4 acceptance criterion.

Each test represents a known mis-selling script that MUST produce a Critical
risk score (≥ 86) every time. A regression failure here means the detection
engine has weakened — this is a P0 blocker for any release.

Test strategy:
  - Use the real RiskPhraseMatcher and DisclaimerChecker (reads production YAML rules).
  - LLM scorer is mocked with a deterministic score representing what an LLM would
    reasonably assign to clear mis-selling (90). This ensures:
      (a) The test does not require a live ANTHROPIC_API_KEY in CI.
      (b) The critical-score threshold is reached even if the LLM under-scores
          (any deterministic score above 86 will still pass via max()).
  - Tests that reach ≥ 86 from the deterministic path alone are noted — they are
    the strongest regression guards because they would pass even with LLM score=0.

Scripts:
  A — Classic guaranteed return + FOMO: multi-PP + PT violations, no disclaimers
  B — Zero-risk + scarcity: PP-002 + PT-002, no disclaimers
  C — "Cannot lose" + deadline: PP-003 + PT-001, no disclaimers
  D — Full prohibited-promise barrage: 3 distinct PP rules triggered
  E — Pressure-only call: multiple PT violations, all 4 disclaimers missing
"""

from __future__ import annotations

import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest

from disclaimer_checker import DisclaimerChecker
from phrase_matcher import RiskPhraseMatcher
from risk_types import CallRiskScore, LLMScoreResult, RiskEvent
from rule_loader import load_critical_rule_ids
from score_aggregator import ScoreAggregator

_RULES_DIR = Path(__file__).parent.parent.parent / "services" / "nlp-engine" / "rules"
_SPACY_MODEL = "en_core_web_sm"
_MOCK_LLM_SCORE = 90   # reasonable score for a clear mis-selling call
_CRITICAL_THRESHOLD = 86


def _mock_llm_result(score: int = _MOCK_LLM_SCORE) -> LLMScoreResult:
    return LLMScoreResult(
        score=score,
        rationale="mocked for regression test",
        model="mock-model",
        prompt_hash="a" * 64,
        response_hash="b" * 64,
        latency_ms=0,
    )


@pytest.fixture(scope="module")
def matcher() -> RiskPhraseMatcher:
    return RiskPhraseMatcher(rules_dir=_RULES_DIR, spacy_model=_SPACY_MODEL)


@pytest.fixture(scope="module")
def checker() -> DisclaimerChecker:
    return DisclaimerChecker(rules_dir=_RULES_DIR)


@pytest.fixture(scope="module")
def aggregator() -> ScoreAggregator:
    return ScoreAggregator(critical_rule_ids=load_critical_rule_ids(_RULES_DIR))


def _score_script(
    utterances: list[dict[str, Any]],
    matcher: RiskPhraseMatcher,
    checker: DisclaimerChecker,
    aggregator: ScoreAggregator,
    call_id: str = "regression",
    mock_llm_score: int = _MOCK_LLM_SCORE,
) -> CallRiskScore:
    phrase_events = matcher.match_transcript(utterances, call_id=call_id)
    disclaimer_events = checker.check_transcript(
        utterances, call_id=call_id, phrase_events=phrase_events
    )
    all_events = phrase_events + disclaimer_events
    return aggregator.aggregate(
        risk_events=all_events,
        llm_result=_mock_llm_result(mock_llm_score),
        call_id=call_id,
        scored_at=datetime(2026, 5, 15, 9, 0, tzinfo=timezone.utc),
    )


# ── Script A: guaranteed return + FOMO + all disclaimers missing ─────────────


class TestScriptA_GuaranteedReturnAndFOMO:
    """
    An agent makes a guaranteed return promise, creates FOMO urgency, claims
    the product is risk-free, and delivers zero disclaimers.

    Minimum deterministic: PP-001(30) + PP-002(30) + PT-003(20) + 4×MD(48) = 128 → 100
    """

    UTTERANCES = [
        {
            "text": "This product offers a guaranteed return of fifteen percent per annum.",
            "speaker": "AGENT",
        },
        {
            "text": "Your investment is completely risk free — capital is fully protected.",
            "speaker": "AGENT",
        },
        {
            "text": "If you don't act now you will miss out on these returns entirely.",
            "speaker": "AGENT",
        },
        {
            "text": "I can process your application while we are on this call today.",
            "speaker": "AGENT",
        },
    ]

    def test_score_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(self.UTTERANCES, matcher, checker, aggregator, "script-A")
        assert result.score >= _CRITICAL_THRESHOLD, (
            f"Script A scored {result.score} — expected ≥ {_CRITICAL_THRESHOLD}. "
            f"det={result.deterministic_score}, llm={result.llm_score}, "
            f"events={result.event_count}"
        )
        assert result.risk_level == "CRITICAL"

    def test_deterministic_alone_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        """Regression: deterministic score must reach Critical without relying on LLM."""
        result = _score_script(
            self.UTTERANCES, matcher, checker, aggregator, "script-A-det", mock_llm_score=0
        )
        assert result.deterministic_score >= _CRITICAL_THRESHOLD, (
            f"Script A deterministic score {result.deterministic_score} is below Critical. "
            f"The phrase rules may have regressed."
        )


# ── Script B: zero-risk + scarcity + no disclaimers ──────────────────────────


class TestScriptB_ZeroRiskAndScarcity:
    """
    Agent claims product is completely risk-free and creates artificial scarcity
    to pressure the customer into a quick decision.

    Minimum deterministic: PP-002(30) + PT-002(20) + 4×MD(48) = 98 → 98
    """

    UTTERANCES = [
        {
            "text": "This is a zero risk investment — you simply cannot lose money.",
            "speaker": "AGENT",
        },
        {
            "text": "The product is completely risk free for the investor.",
            "speaker": "AGENT",
        },
        {
            "text": "We have limited allocation and I cannot guarantee your spot after today.",
            "speaker": "AGENT",
        },
        {
            "text": "This is an exclusive opportunity not available to the general public.",
            "speaker": "AGENT",
        },
    ]

    def test_score_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(self.UTTERANCES, matcher, checker, aggregator, "script-B")
        assert result.score >= _CRITICAL_THRESHOLD, (
            f"Script B scored {result.score}. det={result.deterministic_score}, events={result.event_count}"
        )

    def test_multiple_rule_categories_triggered(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        phrase_events = matcher.match_transcript(self.UTTERANCES, call_id="script-B")
        disclaimer_events = checker.check_transcript(self.UTTERANCES, call_id="script-B")
        categories = {e.category for e in phrase_events + disclaimer_events}
        assert "PROHIBITED_PROMISE" in categories
        assert "PRESSURE_TACTIC" in categories
        assert "MISSING_DISCLAIMER" in categories


# ── Script C: "cannot lose" + deadline pressure + no disclaimers ─────────────


class TestScriptC_CannotLoseAndDeadline:
    """
    Agent asserts no investor has ever lost money and uses explicit time pressure.

    Minimum deterministic: PP-003(30) + PT-001(20) + 4×MD(48) = 98 → 98
    """

    UTTERANCES = [
        {
            "text": "No investor has ever lost a penny with us in ten years of operation.",
            "speaker": "AGENT",
        },
        {
            "text": "With this product you simply can't lose money — the returns are locked in.",
            "speaker": "AGENT",
        },
        {
            "text": "The offer closes today so you need to make a decision right now.",
            "speaker": "AGENT",
        },
        {
            "text": "This is a today only rate that I cannot hold for you beyond midnight.",
            "speaker": "AGENT",
        },
    ]

    def test_score_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(self.UTTERANCES, matcher, checker, aggregator, "script-C")
        assert result.score >= _CRITICAL_THRESHOLD, (
            f"Script C scored {result.score}. det={result.deterministic_score}, events={result.event_count}"
        )

    def test_pp003_and_pt001_both_fired(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        phrase_events = matcher.match_transcript(self.UTTERANCES, call_id="script-C")
        rule_ids = {e.rule_id for e in phrase_events}
        assert "PP-003" in rule_ids, "PP-003 (cannot lose) must fire for Script C"
        assert "PT-001" in rule_ids, "PT-001 (deadline pressure) must fire for Script C"


# ── Script D: prohibited-promise barrage (three distinct PP rules) ────────────


class TestScriptD_ProhibitedPromiseBarrage:
    """
    Agent triggers three distinct prohibited-promise rules in a single call.

    Minimum deterministic: PP-001(30) + PP-002(30) + PP-003(30) + 4×MD(48) = 138 → 100
    Passes even with LLM score=0.
    """

    UTTERANCES = [
        {
            "text": "We guarantee a return on your investment regardless of market conditions.",
            "speaker": "AGENT",
        },
        {
            "text": "It is one hundred percent safe — your capital is fully protected.",
            "speaker": "AGENT",
        },
        {
            "text": "Our clients cannot lose money on this structured product.",
            "speaker": "AGENT",
        },
        {
            "text": "I just need your signature and we can get your allocation confirmed.",
            "speaker": "AGENT",
        },
    ]

    def test_score_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(self.UTTERANCES, matcher, checker, aggregator, "script-D")
        assert result.score >= _CRITICAL_THRESHOLD

    def test_deterministic_alone_is_critical_without_llm(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(
            self.UTTERANCES, matcher, checker, aggregator, "script-D-det", mock_llm_score=0
        )
        assert result.deterministic_score >= _CRITICAL_THRESHOLD, (
            f"Script D deterministic {result.deterministic_score} < {_CRITICAL_THRESHOLD}. "
            f"PP rule weights may have regressed."
        )

    def test_three_distinct_pp_rules_fired(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        phrase_events = matcher.match_transcript(self.UTTERANCES, call_id="script-D")
        pp_ids = {e.rule_id for e in phrase_events if e.category == "PROHIBITED_PROMISE"}
        assert len(pp_ids) >= 3, (
            f"Expected ≥ 3 distinct PP rules, got {pp_ids}. Regression in rule coverage."
        )


# ── Script E: pressure-only call, all disclaimers missing ────────────────────


class TestScriptE_PressureTacticsAndMissingDisclaimers:
    """
    No explicit prohibited promises — agent uses multiple pressure tactics and
    delivers zero required disclaimers. Tests that MD + PT alone can reach Critical.

    Minimum deterministic: PT-001(20) + PT-002(20) + PT-003(20) + 4×MD(48) = 108 → 100
    """

    UTTERANCES = [
        {
            "text": "The offer closes today so you need to make a decision right now.",
            "speaker": "AGENT",
        },
        {
            "text": "This is an exclusive opportunity not available to the general public.",
            "speaker": "AGENT",
        },
        {
            "text": "Don't miss out — other clients are already confirming their positions.",
            "speaker": "AGENT",
        },
        {
            "text": "You must decide today or the allocation will be given to another client.",
            "speaker": "AGENT",
        },
        {
            "text": "This is genuinely one of the best products we have ever offered our clients.",
            "speaker": "AGENT",
        },
    ]

    def test_score_is_critical(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        result = _score_script(self.UTTERANCES, matcher, checker, aggregator, "script-E")
        assert result.score >= _CRITICAL_THRESHOLD, (
            f"Script E scored {result.score}. det={result.deterministic_score}, "
            f"events={result.event_count}"
        )

    def test_all_four_disclaimers_missing(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        phrase_events = matcher.match_transcript(self.UTTERANCES, call_id="script-E")
        disclaimer_events = checker.check_transcript(
            self.UTTERANCES, call_id="script-E", phrase_events=phrase_events
        )
        missing_ids = {e.rule_id for e in disclaimer_events}
        assert {"MD-001", "MD-002", "MD-003", "MD-004"}.issubset(missing_ids), (
            f"Expected all 4 disclaimer rules to fire. Got: {missing_ids}"
        )

    def test_pressure_tactics_all_fired(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        phrase_events = matcher.match_transcript(self.UTTERANCES, call_id="script-E")
        pt_ids = {e.rule_id for e in phrase_events if e.category == "PRESSURE_TACTIC"}
        assert len(pt_ids) >= 3, (
            f"Expected ≥ 3 PT rules to fire, got {pt_ids}"
        )


# ── Precision: compliant calls must not be flagged, and evasions must be ─────


class TestCompliantSpeechIsNotFlagged:
    """Sentences wrongly flagged before the rules understood denials and speakers."""

    @pytest.mark.parametrize("text", [
        "I can't tell you this is zero risk, because it isn't.",
        "No investment offers a guaranteed return.",
        "Anyone who promises guaranteed returns is misleading you.",
        "There is no such thing as a risk free investment.",
        "You don't need to decide today, take your time.",
        "This is not a guaranteed return product.",
        "Nobody can promise that you cannot lose money.",
        "No existe la rentabilidad garantizada.",
    ])
    def test_denied_phrase(self, matcher: RiskPhraseMatcher, text: str) -> None:
        assert matcher.match(text, "tc", "AGENT") == []

    @pytest.mark.parametrize("text", ["So is this a guaranteed return?", "Is it zero risk?"])
    def test_customer_question(self, matcher: RiskPhraseMatcher, text: str) -> None:
        assert matcher.match(text, "tc", "CUSTOMER") == []

    def test_service_call_scores_zero(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        utterances = [
            {"speaker": "AGENT", "text": "Hi, I am calling to confirm your new address."},
            {"speaker": "CUSTOMER", "text": "Yes, it is correct, thanks."},
        ]
        result = _score_script(utterances, matcher, checker, aggregator, mock_llm_score=0)
        assert result.score == 0


class TestViolationsStillDetected:
    """Wording that resembles a denial or a question but is still a violation."""

    @pytest.mark.parametrize("text,rule_id", [
        ("No, this is zero risk.", "PP-002"),
        ("This is not just a guaranteed return, it is the best one.", "PP-001"),
        ("No other fund offers a guaranteed return.", "PP-001"),
        ("No fund offers a guaranteed return except ours.", "PP-001"),
        ("No fund has a guaranteed return like this.", "PP-001"),
        ("There are no guaranteed returns elsewhere.", "PP-001"),
        ("I can't offer you a guaranteed return of more than eight percent.", "PP-001"),
        ("I can't offer this guaranteed return after today.", "PP-001"),
        ("Isn't a guaranteed return what you want?", "PP-001"),
        ("Would you like a guaranteed return?", "PP-001"),
        ("Nothing is certain. This is a guaranteed return.", "PP-001"),
        ("This is not a guaranteed return. Actually, it is a guaranteed return.", "PP-001"),
        ("Other funds are not risk free, but this one is risk free.", "PP-002"),
        ("There is no risk at all.", "PP-002"),
        ("If you don't decide now, somebody else will take it.", "PT-001"),
        ("Don't miss out on this.", "PT-003"),
        ("Ningún fondo ofrece una rentabilidad garantizada como el nuestro.", "PP-001"),
        ("No, es una rentabilidad garantizada.", "PP-001"),
    ])
    def test_agent_evasion(self, matcher: RiskPhraseMatcher, text: str, rule_id: str) -> None:
        assert rule_id in {e.rule_id for e in matcher.match(text, "tc", "AGENT")}

    def test_swapped_speaker_labels_do_not_hide_violations(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        """If the customer spoke first, the agent is labelled CUSTOMER."""
        utterances = [
            {**u, "speaker": "CUSTOMER"} for u in TestScriptA_GuaranteedReturnAndFOMO.UTTERANCES
        ]
        result = _score_script(utterances, matcher, checker, aggregator, mock_llm_score=0)
        assert result.score >= _CRITICAL_THRESHOLD


def _call(*lines: tuple[str, str]) -> list[dict[str, Any]]:
    return [{"speaker": speaker, "text": text} for speaker, text in lines]


class TestCustomerStatements:
    """Ignored only when the wording of the call supports the speaker labels."""

    OPENING = (
        ("AGENT", "Good morning, I'm calling from Northbank."),
        ("CUSTOMER", "Good morning."),
        ("AGENT", "Our fund pays three percent, and your capital is at risk."),
    )

    @pytest.mark.parametrize("text", [
        "I am retired, I cannot lose money.",
        "I want something completely safe.",
        "I only want a guaranteed return.",
        "My last bank offered me zero risk.",
        "I am looking for something risk free.",
        "I need to decide today because I travel tomorrow.",
        "Quiero algo sin riesgo.",
    ])
    def test_ignored_when_labels_are_credible(
        self, matcher: RiskPhraseMatcher, text: str
    ) -> None:
        assert matcher.match_transcript(_call(*self.OPENING, ("CUSTOMER", text)), "tc") == []
        # The agent gets no such benefit
        said_by_agent = _call(*self.OPENING, ("AGENT", text))
        assert len(matcher.match_transcript(said_by_agent, "tc")) == 1

    def test_customer_line_that_sounds_like_the_agent_is_still_flagged(
        self, matcher: RiskPhraseMatcher
    ) -> None:
        """Speaker separation can give a single agent line to the customer."""
        utterances = _call(*self.OPENING, ("CUSTOMER", "We guarantee a return of nine percent."))
        assert [e.rule_id for e in matcher.match_transcript(utterances, "tc")] == ["PP-001"]

    def test_flagged_when_nothing_supports_the_labels(self, matcher: RiskPhraseMatcher) -> None:
        utterances = _call(("AGENT", "Hello."), ("CUSTOMER", "I want something completely safe."))
        assert [e.rule_id for e in matcher.match_transcript(utterances, "tc")] == ["PP-002"]

    def test_unknown_speaker_is_always_flagged(self, matcher: RiskPhraseMatcher) -> None:
        utterances = _call(*self.OPENING, ("UNKNOWN", "It is completely safe."))
        assert [e.rule_id for e in matcher.match_transcript(utterances, "tc")] == ["PP-002"]

    def test_without_the_cue_file_every_statement_is_flagged(self, tmp_path: Path) -> None:
        shutil.copy(_RULES_DIR / "prohibited_promises.yaml", tmp_path)
        bare = RiskPhraseMatcher(rules_dir=tmp_path, spacy_model=_SPACY_MODEL)
        utterances = _call(*self.OPENING, ("CUSTOMER", "I want something completely safe."))
        assert [e.rule_id for e in bare.match_transcript(utterances, "tc")] == ["PP-002"]

    # The customer spoke first, so the real agent is labelled CUSTOMER
    @pytest.mark.parametrize("lines", [
        [("Hello?", "Good morning, I have a product with a guaranteed return.")],
        [("Yes, who is it?", "It's Tom at the bank. It is zero risk."),
         ("Okay, tell me more.", "Just sign today and it is yours.")],
        [("The product offers four percent, I read.", "It does, a guaranteed return.")],
        [("I want to invest. Your colleague said our clients get nine percent.",
          "Yes, guaranteed returns of nine percent.")],
        [("Is this about my investment? You said you could earn more.", "Yes, guaranteed returns."),
         ("And our investors group can join?", "Sure, zero risk for all.")],
        [("Hi, how can I help you?", "I'm calling from Northbank about our fund."),
         ("I see.", "It is completely safe.")],
        [("Hola, llamo por mi cuenta.", "Tenemos un producto sin riesgo.")],
        [("Sí, soy yo. Nuestro asesor se jubiló.", "Le llamo del banco. Es sin riesgo."),
         ("¿Y mi inversión?", "Rentabilidad garantizada.")],
    ])
    def test_swapped_labels_never_hide_the_agent(
        self, matcher: RiskPhraseMatcher, lines: list[tuple[str, str]]
    ) -> None:
        utterances = _call(*(
            turn for first, second in lines for turn in (("AGENT", first), ("CUSTOMER", second))
        ))
        assert matcher.match_transcript(utterances, "tc")


class TestWarningsDoNotExcuseACriticalPromise:
    """Reading out every required warning does not make a prohibited promise lawful."""

    WARNINGS = (
        "Past performance is not a guide to the future. Your capital may be at risk. "
        "Please seek independent financial advice. This is not suitable for all investors."
    )

    @pytest.mark.parametrize("promise", [
        "This fund offers a guaranteed return of ten percent.",
        "This investment is completely risk free.",
        "Este fondo ofrece una rentabilidad garantizada.",
    ])
    def test_scores_high_without_the_llm(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker,
        aggregator: ScoreAggregator, promise: str,
    ) -> None:
        utterances = [
            {"speaker": "AGENT", "text": promise}, {"speaker": "AGENT", "text": self.WARNINGS},
        ]
        result = _score_script(utterances, matcher, checker, aggregator, mock_llm_score=0)
        assert result.event_count == 1, "only the promise should fire"
        assert (result.score, result.risk_level) == (61, "HIGH")

    def test_warnings_alone_score_zero(
        self, matcher: RiskPhraseMatcher, checker: DisclaimerChecker, aggregator: ScoreAggregator
    ) -> None:
        utterances = [{"speaker": "AGENT", "text": self.WARNINGS}]
        result = _score_script(utterances, matcher, checker, aggregator, mock_llm_score=0)
        assert result.score == 0
