import json

import httpx2


def item(description, quote=None, status="confirmed", category="requirement", **fields):
    return dict(category=category, description=description, status=status, evidence_quote=quote, **fields)


def result(items=(), suggestions=(), vague_terms=(), questions=()):
    return dict(items=list(items), suggestions=list(suggestions),
                vague_terms=list(vague_terms), questions=list(questions))


def submit(client, source="Build a calendar."):
    return client.post("/api/analyse", json={"project_name": "Pilot", "source_text": source})


def reply_with(gemini_http, response):
    gemini_http.side_effect = None
    gemini_http.return_value = response


def gemini_response(output: dict | str, finish_reason: str = "STOP") -> httpx2.Response:
    text = output if isinstance(output, str) else json.dumps(output)
    return httpx2.Response(200, json={
        "candidates": [{
            "finishReason": finish_reason,
            "content": {"role": "model", "parts": [{"text": text}]},
        }]
    })


def crud_sample(request: httpx2.Request) -> httpx2.Response:
    body = json.loads(request.content)
    source = json.loads(body["contents"][0]["parts"][0]["text"])["source_text"]
    quote = "Design a modern café homepage."
    vague_terms = [{"term": "modern", "context": quote, "question": "Which visual style?"}]
    if source == "Add a cart":
        quote, vague_terms = "Add a cart", []
    return gemini_response({
        "items": [{
            "category": "deliverable", "description": quote, "status": "unclear",
            "evidence_quote": quote,
        }],
        "suggestions": [],
        "vague_terms": vague_terms,
        "questions": [{
            "question": "What are the acceptance criteria?", "priority": "P3", "related_item_index": 0,
        }],
    })
