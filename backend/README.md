# Job Application Copilot Backend

FastAPI backend for parsing job descriptions, tailoring CV bullets, and drafting cover letters with Gemini structured outputs.

## Local development

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The frontend sends the user's Gemini key in the `X-Gemini-API-Key` header. The backend does not store it.
