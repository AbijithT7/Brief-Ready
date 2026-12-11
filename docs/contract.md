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
"source_text": "Client's original message",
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
"end_offset": 25,
"user_status": "pending"
}
],
"vague_terms": [
{
"term": "modern",
"context": "We want a modern design",
"question": "What visual style do you prefer?"
}
],
"questions": [
{
"id": "uuid",
"question": "What is the expected launch date?",
"priority": "P1",
"related_item_id": null,
"user_status": "pending"
}
]
}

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

Returns the editable project brief in Markdown format.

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

- P1: Critical blockers
- P2: Scheduling and timeline
- P3: Quality and acceptance criteria
- P4: Optional improvements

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
