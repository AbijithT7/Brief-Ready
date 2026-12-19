"""Browser integration server. Only external model inference is replaced."""
import secrets
import re
import os
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import create_app
from app.config import Settings
from app.schemas.extraction import GeminiExtraction
from app.schemas.definition_of_done import CriterionDrafts
from app.services import analyses, scope_history, simulation
from app.services.rate_limit import AnalysisRateLimiter
import uvicorn


def extract(source, settings, *, project_type=None, scope_context=None, analysis_depth="quick"):
    return GeminiExtraction.model_validate({
        'items': [{'category':'deliverable', 'status':'confirmed', 'evidence_quote':source,
                   'questions':[{'question':'How many projects should the gallery display?', 'decision':'gallery project count', 'impact':'acceptance'}]}],
        'suggestions': [], 'vague_terms': [], 'questions': [],
    })


def simulate(payload, instruction, schema, settings):
    import json

    context = json.loads(payload)
    if schema is CriterionDrafts:
        quote = context["source_quotes"][0]
        count = re.findall(r"\d+", context["approved_requirement"])[-1]
        return schema.model_validate({"criteria": [{
            "title": "Homepage project count",
            "verification_steps": "Open the homepage and count the project cards.",
            "expected_result": f"Exactly {count} project cards appear.",
            "supporting_quote": quote,
        }]})
    quote = context["evidence"]
    return schema.model_validate({"interpretations": [
        {"title": "Editorial homepage", "explanation": "Could mean a restrained visual style.",
         "implementation": "Use a static layout with reusable typography and spacing.",
         "scope_implications": [{"area": "design", "implication": "May reuse the existing visual components."}],
         "material_scope_change": False, "supporting_quote": quote},
        {"title": "Interactive homepage", "explanation": "Could mean a motion-led experience.",
         "implementation": "Add an animated hero with a reduced-motion alternative.",
         "scope_implications": [{"area": "timeline", "implication": "Could add accessibility and motion testing."}],
         "material_scope_change": True, "supporting_quote": quote},
    ]})


analyses.extract_requirements = extract
scope_history.extract_requirements = extract
simulation.providers.generate_structured = simulate
path=Path(tempfile.gettempdir()) / f'briefready-browser-test-{os.getpid()}.db'
settings=Settings(_env_file=None, database_url=f'sqlite:///{path.as_posix()}', extraction_provider='gemini', gemini_api_key='offline-test', gemini_model='offline', demo_password=secrets.token_urlsafe(32), analysis_rate_limit=100, cors_origins=['http://127.0.0.1:5186'])
app = create_app(settings)
app.state.auth_limiter = AnalysisRateLimiter(120, 60)
uvicorn.run(app, host='127.0.0.1',port=8018)
