import re
from collections import defaultdict

from .evidence import Evidence

# Ordered conceptually; longer multi-word expressions are matched preferentially.
SUBJECTIVE_PHRASES = (
    "mobile friendliness",
    "mobile-friendly",
    "mobile friendly",
    "mobile-first",
    "mobile first",
    "flexible budget",
    "flexible budgets",
    "professional photography",
    "smooth animations",
    "smooth transitions",
    "fast loading",
    "quick loading",
    "loads fast",
    "high performance",
    "high quality",
    "easy to navigate",
    "easy to use",
    "as soon as possible",
    "user-friendly",
    "user friendly",
    "minimalist",
    "premium",
    "elegant",
    "luxurious",
    "luxury",
    "elevated",
    "polished",
    "sleek",
    "smooth",
    "snappy",
    "performant",
    "lightweight",
    "modern",
    "simple",
    "fast",
    "quick",
    "ASAP",
    "intuitive",
    "seamless",
    "scalable",
    "secure",
    "professional",
    "responsive",
    "affordable",
    "flexible",
    "robust",
)
_SEPARATOR = r"[\s\u2010\u2011-]+"


def subjective_phrase_key(phrase: str) -> str:
    return re.sub(_SEPARATOR, " ", phrase.strip().casefold())


_PHRASE_PATTERN = re.compile(
    r"(?<![\w\u2010\u2011-])(?:"
    + "|".join(
        _SEPARATOR.join(map(re.escape, subjective_phrase_key(phrase).split()))
        for phrase in sorted(SUBJECTIVE_PHRASES, key=lambda p: (-len(p), p))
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
