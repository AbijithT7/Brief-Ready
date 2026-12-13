"""Browser integration server. Only external model inference is replaced."""
import os
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import create_app
from app.config import Settings
from app.schemas.extraction import GeminiExtraction
from app.services import analyses
import uvicorn


def extract(source, settings):
    return GeminiExtraction.model_validate({
        'items': [{'category':'deliverable', 'status':'confirmed', 'evidence_quote':source,
                   'questions':[{'question':'How many projects should the gallery display?', 'decision':'gallery project count', 'impact':'acceptance'}]}],
        'suggestions': [], 'vague_terms': [], 'questions': [],
    })

analyses.extract_requirements = extract
path=Path(tempfile.gettempdir()) / f'briefready-browser-test-{os.getpid()}.db'
settings=Settings(_env_file=None, database_url=f'sqlite:///{path.as_posix()}', extraction_provider='gemini', gemini_api_key='offline-test', gemini_model='offline', analysis_rate_limit=100)
uvicorn.run(create_app(settings), host='127.0.0.1',port=8018)
