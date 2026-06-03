# Job Application Copilot Backend

FastAPI backend for parsing job descriptions, tailoring CV bullets, and drafting cover letters with Gemini structured outputs.

## Local development

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Fill `GEMINI_API_KEY` in ignored `.env` only for local development. In deployed environments, set it as a platform environment variable or secret; never add API keys to committed config files. For local BYOK flows, the frontend can send `X-Gemini-API-Key`; the backend uses it for that request and does not store it.

## Environment

- `GEMINI_API_KEY`: optional at startup; required for AI endpoints unless the request sends `X-Gemini-API-Key`.
- `GEMINI_MODEL`: optional, defaults to `gemini-2.5-flash`.
- `ALLOWED_ORIGINS`: comma-separated frontend origins, defaults to `http://localhost:5173`.

## Test

```bash
pytest
```
