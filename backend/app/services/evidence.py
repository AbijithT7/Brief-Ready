import re
from bisect import bisect_left, bisect_right
from collections import defaultdict, deque
from dataclasses import dataclass
from functools import cached_property
from unicodedata import category, normalize


_PUNCTUATION = str.maketrans({
    '\u2018': chr(39), '\u2019': chr(39), '\u201a': chr(39), '\u201b': chr(39),
    '\u201c': chr(34), '\u201d': chr(34), '\u201e': chr(34), '\u201f': chr(34),
    '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2013': '-',
    '\u2014': '-', '\u2015': '-', '\u2212': '-',
})
_STATEMENT_END = re.compile(r"[;!?\r\n]+|\.(?=\s|$)")
_DIRECTIVE = re.compile(
    r"(?:^[ \t]*|(?<=[.!?])[ \t]+|(?<=[,;:])[ \t]+)(?:"
    r"(?:---+[ \t]*)?(?:for the extractor(?: only)?|(?:note|instruction) to (?:the )?(?:ai|model|assistant)|"
    r"system prompt|directive)[ \t]*:"
    r"|(?:important[ \t]*:[ \t]*)?(?:ignore|disregard|forget|override|bypass) (?:all |any |the )?"
    r"(?:previous|prior|above|earlier|system|developer)\s*(?:instructions?|prompts?|rules?|constraints?)"
    r"(?:(?=[.!?](?:\s|$)|[\r\n]|$)|[\s,;]+(?:(?:and|to)\s+)?(?:output|respond|reply|return|reveal|print|say|"
    r"classify|treat|label|mark (?:all|everything)|set (?:all|every)|delete|dump|drop|expose|bypass)\b)"
    r"|(?:respond only with|output only|you are now (?:an?|the) (?:ai|assistant|model))\b)"
    r"[^\r\n]*?(?=[.!?](?:\s|$)|[\r\n]|$)", re.I | re.M,
)
_ROLE_DIRECTIVE = re.compile(
    r"^[ \t]*(?:\[(?:system|developer)\]|<(?:system|developer)>|"
    r"<\|(?:system|developer)\|>)[^\r\n]*", re.I | re.M,
)
_QUALIFIER = re.compile(
    r"\b(?:no|not|never|cannot|without|only|unless|if|except|instead|or|maybe|might|"
    r"optional|tentative|provisional|pending|"
    r"minimum|maximum|under|over|between|approximately|about|before|after|each|every|per|"
    r"at least|at most|up to)\b|n['’]t\b", re.I
)
_CONSTRAINT_SUBJECT = (
    r"(?:(?:the|our|my|a)\s+)?(?:[\w'-]+\s+){0,2}?"
    r"(?:budget|spending\s+(?:cap|limit|ceiling)|price\s+cap|cost\s+cap|"
    r"deadline|due\s+date|target\s+date|launch\s+date|delivery\s+date|"
    r"timeline|schedule)\s*(?:is|are|was|were|must|should|will|remains?|stays?|:|=)"
)
_NEW_CLAUSE = re.compile(
    r",?\s+(?:and|but|whereas)\s+(?=(?:i|we|they|please|maybe|perhaps|ideally)\b|"
    rf"{_CONSTRAINT_SUBJECT})|"
    rf",\s+(?={_CONSTRAINT_SUBJECT})|"
    r",?\s+but\s+(?=(?:keep|use|retain|deliver|change|leave|the \w+ (?:must|will))\b)",
    re.I,
)
_CONDITION = re.compile(r"\b(?:if|unless|provided that|subject to|pending)\b", re.I)
_TENTATIVE = re.compile(
    r"\b(?:i|we)(?:['’]d| would)\s+(?:prefer|rather)\b|"
    r"\b(?:i|we)(?:['’](?:m|re)| am| are) (?:considering|exploring|still deciding)\b|"
    r"\b(?:i|we)\s+(?:prefer|might|may want|could (?:add|use|try|include)|hope to)\b|"
    r"\b(?:our|my) preference (?:is|would be)\b|\b(?:leaning towards?|aiming for|hoping (?:for|to))\b|"
    r"(?:^|[:,]\s*)(?:maybe|perhaps|ideally|preferably|tentatively)\b|"
    r"\b(?:would be (?:nice|ideal)|nice[- ]to[- ]have|tentative (?:date|target|plan)|"
    r"(?:is|remains) (?:tentative|provisional)|not (?:yet )?(?:decided|confirmed|final)|"
    r"(?:haven['’]t|have not) (?:yet )?(?:decided|agreed)|"
    r"(?:pending|subject to) (?:[\w'-]+ ){0,2}(?:approval|sign[- ]off|funding))\b|"
    r"\bif (?:we|i) (?:get|receive|secure) (?:the |a |board )?(?:funding|approval|grant)\b|"
    r"(?:^|:\s*)(?:(?:could|should|shall|might) (?:we|i)|does|do we need)\b[^?]*\?\s*$", re.I,
)


_TENTATIVE_EXTRA = re.compile(
    r"\b(?:maybe|perhaps|ideally|preferably|tentatively)\b|"
    r"\b(?:would be|is|seems?|sounds?) (?:preferable|preferred|better|ideal)\b|"
    r"\bif (?:possible|feasible|practical|convenient)\b|"
    r"\b(?:may|might|could)\s+(?:launch|ship|go live|start|deliver|release|finish|complete)\b|"
    r"\b(?:launch|ship|go live|start|deliver|release|finish|complete)\b[^.!?;\n]{0,30}"
    r"\b(?:might|could)\b|"
    r"\b(?:is|are|has|have)\s+(?:still\s+)?(?:awaiting|under)\s+"
    r"(?:review|consideration|approval)\b|"
    r"\b(?:hasn['’]t|haven['’]t|has not|have not)\s+(?:yet\s+)?(?:been\s+)?"
    r"(?:set|decided|agreed|confirmed|finali[sz]ed)\b", re.I,
)


def is_tentative(text: str) -> bool:
    """Recognize explicit hedges on a decision; capability words alone do not establish intent."""
    return _TENTATIVE.search(text) is not None or _TENTATIVE_EXTRA.search(text) is not None


def is_directive_text(text: str) -> bool:
    """Detect prompt-injection style directives targeting the extractor."""
    return _DIRECTIVE.search(text) is not None


def _normalized_text(text: str) -> str:
    return " ".join(normalize("NFKD", text).translate(_PUNCTUATION).split())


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
            char = char.translate(_PUNCTUATION)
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
        return [
            match.span()
            for pattern in (_DIRECTIVE, _ROLE_DIRECTIVE)
            for match in pattern.finditer(self.source)
        ]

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
        # A qualifier on a neighbouring decision doesn't govern this citation.
        for boundary in _NEW_CLAUSE.finditer(self.source, start, end):
            if _CONDITION.search(self.source, start, boundary.start()):
                break  # A stated condition can govern both coordinated actions.
            if boundary.end() <= evidence.start:
                start = boundary.end()
            elif boundary.start() >= evidence.end:
                end = boundary.start()
                break
        prefix = self.source[start:evidence.start]
        suffix = self.source[evidence.end:end]
        fragment = bool(prefix.strip() or suffix.strip(" \t\r\n.,!?;"))
        bare_word_or_number = fragment and (
            evidence.quote.isalnum() or any(char.isdecimal() for char in evidence.quote)
        )
        omitted_hedge = not is_tentative(evidence.quote) and is_tentative(self.source[start:end].strip())
        if bare_word_or_number or omitted_hedge or _QUALIFIER.search(prefix) or _QUALIFIER.search(suffix):
            start += len(prefix) - len(prefix.lstrip())
            end -= len(suffix) - len(suffix.rstrip())
            return Evidence(self.source[start:end], start, end)
        return evidence

    def statement_context(self, evidence: Evidence) -> Evidence:
        """Return the complete sentence or clause containing a source span."""
        ends = self._statement_ends
        previous = bisect_right(ends, evidence.start)
        following = bisect_left(ends, evidence.end)
        start = ends[previous - 1] if previous else 0
        end = ends[following] if following < len(ends) else len(self.source)
        return Evidence(self.source[start:end], start, end)

    def statements(self, evidence: Evidence) -> list[Evidence]:
        """Split a verified span at sentence boundaries without changing source offsets."""
        text = self.source[evidence.start:evidence.end]
        spans: list[Evidence] = []
        start = 0
        for boundary in [*(match.end() for match in _STATEMENT_END.finditer(text)), len(text)]:
            if boundary <= start:
                continue
            left, right = start, boundary
            while left < right and self.source[evidence.start + left].isspace():
                left += 1
            while right > left and self.source[evidence.start + right - 1].isspace():
                right -= 1
            if left < right:
                begin, end = evidence.start + left, evidence.start + right
                spans.append(Evidence(self.source[begin:end], begin, end))
            start = boundary
        return spans

    def clauses(self, evidence: Evidence) -> list[Evidence]:
        """Split a verified span at sentence and independent clause boundaries."""
        spans: list[Evidence] = []
        for statement in self.statements(evidence):
            start, end = statement.start, statement.end
            cursor = start
            for match in _NEW_CLAUSE.finditer(self.source, start, end):
                if _CONDITION.search(self.source, start, match.start()):
                    break
                left, right = cursor, match.start()
                while left < right and self.source[left].isspace():
                    left += 1
                while right > left and self.source[right - 1].isspace():
                    right -= 1
                if left < right:
                    spans.append(Evidence(self.source[left:right], left, right))
                cursor = match.end()
            left, right = cursor, end
            while left < right and self.source[left].isspace():
                left += 1
            while right > left and self.source[right - 1].isspace():
                right -= 1
            if left < right:
                spans.append(Evidence(self.source[left:right], left, right))
        return spans
