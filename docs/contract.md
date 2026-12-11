# BriefReady API Contract

Base URL: `http://localhost:8000`

## 1. Health Check

### GET `/api/health`

Response:
{
"status": "ok"
}

## 2. Analyse Client Request

### POST `/api/analyse`

Request:
{
"source_text": "We need a landing page. We want a modern design.",
"project_name": "Website Development"
}

Response:
{
"analysis_id": "uuid",
"project_name": "Website Development",
"items": [
{
"id": "uuid",
"category": "deliverable",
"description": "Build a landing page",
"status": "confirmed",
"evidence_quote": "We need a landing page",
"start_offset": 0,
"end_offset": 22,
"user_status": "pending"
}
],
"vague_terms": [
{
"term": "modern",
"context": "We want a modern design",
"question": "Which reference sites or brand guidelines should the landing page follow?"
}
],
"questions": [
{
"id": "uuid",
"question": "What is the expected launch date?",
"priority": "P2",
"related_item_id": null,
"user_status": "pending"
}
]
}

Evidence offsets use zero-based Unicode character positions in the original `source_text`.
`end_offset` is exclusive. A verified quote always equals `source_text[start_offset:end_offset]`
using Python string indexing. The server prefers an exact match, then compares Unicode NFKD
text with collapsed whitespace. For repeated eligible matches of the same kind it uses the
first one. A fragment inside a word or number cannot verify a fact. The server can extend
a fragment to its original clause to preserve a condition, negation, complete amount or date.
For newly extracted, evidenced items, the original description uses that source wording.
Dates retain the precision the client supplied, including dates without a year.

If a confirmed or unclear item has no verifiable quote, its status is `unclear`, its quote
and both offsets are null, and it includes `"evidence_status": "unverified"`. Missing items
and suggestions carry null evidence fields. Recommendations appear in `items` with
`status: "suggested"`. New items and questions start with `user_status: "pending"`.

Vague terms highlight recognized subjective phrases when Gemini identifies an open detail in
their source context. A definition elsewhere in the brief can resolve a phrase. Questions can
also address missing details about ordinary project nouns, such as which systems must integrate.
Clarifications link to the item they resolve. Rewordings of the same decision are consolidated,
and analysis responses order the resulting questions from P1 through P4.

## 3. Retrieve an Analysis

### GET `/api/analyses/{analysis_id}`

Returns the complete analysis, including source text, items,
vague terms and clarification questions.

## 4. List Previous Analyses

### GET `/api/analyses`

Returns a list of previously created analyses.

## 5. Update an Item

### PATCH `/api/items/{item_id}`

Request:
{
"description": "Updated requirement",
"user_status": "accepted"
}

Allowed user_status values:

- pending
- accepted
- rejected

Original AI-generated content must remain available for reference.

## 6. Update a Question

### PATCH `/api/questions/{question_id}`

Request:
{
"user_status": "accepted"
}

Allowed values:

- pending
- accepted
- rejected

## 7. Export Analysis

### GET `/api/analyses/{analysis_id}/export`

Returns the editable brief as UTF-8 `text/markdown`. Items use their current descriptions
and are grouped by AI classification. Each item and clarification question includes its
user review status, including pending and rejected decisions. Available evidence appears
as blockquotes, and questions are ordered from P1 to P4. The suggested items section
appears when the analysis contains suggestions. An unknown analysis ID returns 404.

## 8. Delete an Analysis

### DELETE `/api/analyses/{analysis_id}`

Deletes the selected analysis and its associated records.

## Status Definitions

Item status:

- confirmed: Explicitly stated in the client message and supported by verified evidence.
- unclear: Mentioned but ambiguous or insufficiently specified.
- missing: Important information not provided by the client.
- suggested: AI-generated recommendation, never presented as client-stated.

User status:

- pending
- accepted
- rejected

Question priority:

- P1 covers decisions that block scoping, estimating, starting or delivering the work.
- P2 covers dates and sequencing needed for scheduling.
- P3 covers measurable quality and acceptance decisions.
- P4 covers discretionary preferences and optional improvements.

## Error Format

{
"detail": "Description of the error"
}

Common HTTP status codes:

- 200: Successful request
- 201: Resource created
- 400: Invalid request
- 404: Resource not found
- 422: Validation error
- 500: Internal server error
- 502: Gemini failed or returned an invalid, blocked, or incomplete extraction
- 503: Gemini extraction is unconfigured, unavailable, or rate-limited
- 504: Gemini extraction timed out

Extraction failures use the same string `detail` error format and do not create an analysis.
