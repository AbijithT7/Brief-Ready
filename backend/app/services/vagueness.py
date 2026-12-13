import re
from collections import defaultdict

from .evidence import Evidence


SUBJECTIVE_PHRASES = (
    "modern", "user-friendly", "fast", "simple", "ASAP",
    "intuitive", "easy to use", "as soon as possible",
    "quick", "seamless", "easy to navigate",
)
_SEPARATOR = r"[\s\u2010\u2011-]+"


def subjective_phrase_key(phrase: str) -> str:
    return re.sub(_SEPARATOR, " ", phrase.strip().casefold())


_PHRASE_PATTERN = re.compile(
    r"(?<![\w\u2010\u2011-])(?:"
    + "|".join(
        _SEPARATOR.join(map(re.escape, subjective_phrase_key(phrase).split()))
        for phrase in SUBJECTIVE_PHRASES
    )
    + r")(?![\w\u2010\u2011-])",
    re.IGNORECASE,
)


def find_subjective_phrases(source: str) -> dict[str, list[Evidence]]:
    """Find literal candidates. Their meaning and any missing details depend on context."""
    candidates: dict[str, list[Evidence]] = defaultdict(list)
    for match in _PHRASE_PATTERN.finditer(source):
        quote = match.group()
        candidates[subjective_phrase_key(quote)].append(Evidence(quote, *match.span()))
    return candidates
