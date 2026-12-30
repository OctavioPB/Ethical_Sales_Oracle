"""
Decides whether a call's AGENT / CUSTOMER labels can be believed.

The labels are a guess: whoever talks first is called the agent. If the customer
answered first, the labels are swapped, and ignoring "customer" speech would hide
everything the agent said. So customer speech is ignored only when the wording of
the call supports the labels. Any doubt means every line is checked.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Iterable

from rule_loader import load_speaker_cues

# One line can sound like an agent by chance: a customer may repeat an advert
_MIN_AGENT_POINTS = 2


class SpeakerCheck:
    def __init__(self, rules_dir: Path) -> None:
        agent, customer = load_speaker_cues(rules_dir)
        self._agent = [re.compile(p, re.IGNORECASE) for p in agent]
        self._customer = [re.compile(p, re.IGNORECASE) for p in customer]

    def sounds_like_agent(self, text: str) -> bool:
        return any(p.search(text) for p in self._agent)

    def labels_are_credible(self, lines: Iterable[tuple[str, str]]) -> bool:
        """
        True if the AGENT side sounds like an agent and the CUSTOMER side does not.
        Each line adds one point for agent wording and loses one for customer wording.
        """
        points = {"AGENT": 0, "CUSTOMER": 0}
        for speaker, text in lines:
            if speaker not in points:
                return False
            points[speaker] += self.sounds_like_agent(text)
            points[speaker] -= any(p.search(text) for p in self._customer)
        return points["AGENT"] >= _MIN_AGENT_POINTS and points["CUSTOMER"] <= 0
