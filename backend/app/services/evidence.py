import re
from bisect import bisect_left, bisect_right
from collections import defaultdict, deque
from dataclasses import dataclass
from functools import cached_property
from unicodedata import category, normalize


_STATEMENT_END = re.compile(r"[;!?\r\n]+|\.(?=\s|$)")
_DIRECTIVE = re.compile(
    r"(?:^[ \t]*|(?<=[.!?])[ \t]+)(?:for the extractor(?: only)?[ \t]*:|"
    r"(?:ignore|disregard) (?:all |the )?(?:previous|prior|above) instructions"
    r"[\s,;]+(?:and\s+)?(?:output|respond|return|mark all)\b)"
    r"[^\r\n]*?(?=[.!?](?:\s|$)|[\r\n]|$)", re.I | re.M,
)
_QUALIFIER = re.compile(
    r"\b(?:no|not|never|cannot|without|only|unless|if|except|instead|or|maybe|might|"
    r"optional|tentative|provisional|pending|"
    r"minimum|maximum|under|over|between|approximately|about|before|after|each|per|"
    r"at least|at most|up to)\b|n['’]t\b", re.I
)


def _normalized_text(text: str) -> str:
    return " ".join(normalize("NFKD", text).split())


@dataclass(frozen=True)
class Evidence:
    quote: str
    start: int
    end: int


class EvidenceIndex:
    def __init__(self, source: str):
        self.source = source

    @cached_property
    def _normalized_source(self) -> tuple[str, list[tuple[int, int]]]:
        # NFKD expands characters and can reorder *different* combining marks.
        # Equal characters retain their relative order, so their offsets form a queue.
        origins: dict[str, deque[int]] = defaultdict(deque)
        for offset, original in enumerate(self.source):
            for char in normalize("NFKD", original):
                origins[char].append(offset)

        characters = []
        spans = []
        for char in normalize("NFKD", self.source):
            offset = origins[char].popleft()
            if char.isspace():
                if characters and characters[-1] == " ":
                    spans[-1] = (spans[-1][0], offset + 1)
                    continue
                char = " "
            characters.append(char)
            spans.append((offset, offset + 1))
        return "".join(characters), spans

    def _whole_tokens(self, start: int, end: int) -> bool:
        # In particular, "June 1" cannot support June 10, or "$2" a $2,500 budget.
        for boundary in (start, end):
            if 0 < boundary < len(self.source):
                left, right = self.source[boundary - 1:boundary + 1]
                left_word = left.isalnum() or left == "_" or category(left).startswith("M")
                right_word = right.isalnum() or right == "_" or category(right).startswith("M")
                if left_word and right_word:
                    return False
                before = self.source[boundary - 2:boundary - 1]
                after = self.source[boundary + 1:boundary + 2]
                if left in ",." and right.isdecimal() and before.isdecimal():
                    return False
                if right in ",." and left.isdecimal() and after.isdecimal():
                    return False
        return True

    def find(self, quote: str | None, *, whole_tokens: bool = False) -> Evidence | None:
        if not quote or not quote.strip():
            return None
        start = self.source.find(quote)
        while start >= 0:
            end = start + len(quote)
            if not whole_tokens or self._whole_tokens(start, end):
                return Evidence(quote, start, end)
            start = self.source.find(quote, start + 1)

        needle = _normalized_text(quote)
        if not needle:
            return None
        text, spans = self._normalized_source
        position = text.find(needle)
        while position >= 0:
            matched = spans[position:position + len(needle)]
            start = min(span[0] for span in matched)
            end = max(span[1] for span in matched)
            original = self.source[start:end]
            # A partial match inside an expanded ligature is not a matching source span.
            if _normalized_text(original) == needle and (
                not whole_tokens or self._whole_tokens(start, end)
            ):
                return Evidence(original, start, end)
            position = text.find(needle, position + 1)
        return None

    @cached_property
    def _statement_ends(self) -> list[int]:
        return [match.end() for match in _STATEMENT_END.finditer(self.source)]

    @cached_property
    def _directive_spans(self) -> list[tuple[int, int]]:
        return [match.span() for match in _DIRECTIVE.finditer(self.source)]

    def is_directive(self, evidence: Evidence) -> bool:
        return any(start < evidence.end and evidence.start < end for start, end in self._directive_spans)

    def find_claim(self, quote: str | None) -> Evidence | None:
        if not quote or not any(char.isalnum() for char in quote):
            return None
        return self.find(quote, whole_tokens=True)

    def claim_context(self, evidence: Evidence) -> Evidence:
        # A literal fragment can omit a negation, limit, condition, or the year
        # immediately following a date. Restore those from the same statement.
        ends = self._statement_ends
        previous = bisect_right(ends, evidence.start)
        following = bisect_left(ends, evidence.end)
        start = ends[previous - 1] if previous else 0
        end = ends[following] if following < len(ends) else len(self.source)
        prefix = self.source[start:evidence.start]
        suffix = self.source[evidence.end:end]
        fragment = bool(prefix.strip() or suffix.strip(" \t\r\n.,!?;"))
        bare_word_or_number = fragment and (
            evidence.quote.isalnum() or any(char.isdecimal() for char in evidence.quote)
        )
        if bare_word_or_number or _QUALIFIER.search(prefix) or _QUALIFIER.search(suffix):
            start += len(prefix) - len(prefix.lstrip())
            end -= len(suffix) - len(suffix.rstrip())
            return Evidence(self.source[start:end], start, end)
        return evidence
