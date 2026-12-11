import pytest

from app.services.evidence import EvidenceIndex


@pytest.mark.parametrize(("source", "quote", "original"), [
    ("📋 Send the cafe\u0301\t \r\n guide.", "café guide", "cafe\u0301\t \r\n guide"),
    ("Budget:\u00a0＄５００.", "Budget: $500", "Budget:\u00a0＄５００"),
    ("An oﬃce suite", "office", "oﬃce"),
    ("한 page", "한 page", "한 page"),
    ("ㄱㅏ page", "가 page", "ㄱㅏ page"),
    ("abc a\u0315\u0300", "à\u0315", "a\u0315\u0300"),
    ("ﬃ ﬁ", "fi", "ﬁ"),  # Skip the partial match in the first ligature.
    ("cafe\u0301 and café", "café", "café"),  # Prefer a literal match.
    ("a\tb and a  b", "a b", "a\tb"),
])
def test_offsets_recover_original_unicode_and_whitespace(source, quote, original):
    match = EvidenceIndex(source).find(quote)
    assert match is not None
    assert match.quote == source[match.start:match.end] == original
    assert match.start == source.index(original)


@pytest.mark.parametrize(("source", "quote"), [
    ("ﬃ", "fi"), ("Budget", "budget"), ("No launch date", "Friday"), ("A", " \t"), ("A", None),
])
def test_evidence_requires_a_complete_matching_source_span(source, quote):
    assert EvidenceIndex(source).find(quote) is None


@pytest.mark.parametrize(("source", "fragment", "complete"), [
    ("No SSO. Do not collect phone numbers.", "collect phone numbers", "Do not collect phone numbers."),
    ("Budget cap: €1,250.50 per seat.", "€1,250.50", "Budget cap: €1,250.50 per seat."),
    ("Ship by 6 May, 2028.", "6 May", "Ship by 6 May, 2028."),
    ("Pilot: 3–5 seats.", "3", "Pilot: 3–5 seats."),
    ("Buy 25 copies. Buy 2 copies.", "2", "Buy 2 copies."),
    ("One pilot. Ship the update if legal signs off.", "Ship the update", "Ship the update if legal signs off."),
])
def test_claim_preserves_qualifiers_and_complete_values(source, fragment, complete):
    index = EvidenceIndex(source)
    match = index.find_claim(fragment)
    assert match is not None
    evidence = index.claim_context(match)
    assert evidence.quote == complete == source[evidence.start:evidence.end]


@pytest.mark.parametrize(("source", "fragment"), [
    ("Launch by June 10.", "June 1"), ("Cap $2,500.", "$2"),
    ("Allow 12.75 hours.", "75 hours"), ("Use FastAPI.", "Fast"), ("Ship it!", "!"),
    ("Deliver a cafe\u0301 guide.", "cafe"),
])
def test_claim_rejects_clipped_numbers_words_and_empty_assertions(source, fragment):
    assert EvidenceIndex(source).find_claim(fragment) is None
