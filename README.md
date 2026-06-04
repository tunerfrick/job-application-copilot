# Job Application Copilot

Single-repo FastAPI + React app for tailoring job applications with the user's own Gemini API key.

## Tech Stack

| Choice | Why it matters |
| --- | --- |
| FastAPI + Pydantic | Request and response models keep the API boundary explicit, so parsed job details, rewritten bullets, and cover letters stay predictable. |
| Gemini Flash structured outputs | The backend asks Gemini for JSON shaped by Pydantic schemas instead of free-form text, which makes the frontend easier to render and reduces fragile parsing. |
| SlowAPI rate limiting | Each AI endpoint is capped per client IP (`10/hour`) and returns a clear `429` response, protecting API quota and smoothing out accidental repeat submissions. |
| React + AbortController | The frontend cancels in-flight analysis when a new run starts or the component unmounts, preventing overlapping requests and stale responses from updating the UI. |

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
uvicorn app.main:app --reload --port 8000
```

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.
