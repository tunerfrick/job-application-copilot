# Job Application Copilot

Single-repo FastAPI + React app for parsing job descriptions, tailoring resume bullets, and drafting cover letters with Gemini structured outputs.

## Structure

```text
backend/
frontend/
```

## Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# For local-only use, fill GEMINI_API_KEY in ignored .env, or enter a Gemini key in the frontend.
uvicorn app.main:app --reload --port 8000
```

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Configuration

- Backend: `GEMINI_API_KEY` is optional at startup but required before AI endpoints can run unless the frontend sends `X-Gemini-API-Key`.
- Backend: `GEMINI_MODEL` defaults to `gemini-2.0-flash`.
- Backend: `ALLOWED_ORIGINS` should include the deployed frontend URL.
- Frontend: `VITE_API_BASE_URL` points to the deployed backend.

Do not commit real `.env` files or API keys. The committed `.env.example` files intentionally contain only blank or local-safe placeholder values, and deployment secrets should be configured in Railway or Vercel environment variables.

## AI Response Validation

Gemini responses are requested as JSON and validated against the matching Pydantic-generated JSON Schema before the API returns parsed job descriptions, tailored bullet rewrites, or cover letters. Invalid, malformed, or schema-mismatched AI responses fail with a `502` instead of being passed through to the frontend.

## Verification

```bash
cd backend && pytest
cd frontend && npm run lint && npm test && npm run build
```

## Deployment

- Railway can deploy the backend with `railway.json`; set `GEMINI_API_KEY` and `ALLOWED_ORIGINS` as Railway environment variables, never in committed config files.
- Vercel can deploy the frontend from `frontend/`; set `VITE_API_BASE_URL` as a Vercel environment variable pointing to the Railway backend URL.

## License

MIT
