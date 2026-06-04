# Job Application Copilot

Paste a job description, upload your CV, and get tailored resume bullets and a cover letter in seconds - powered by Gemini AI and your own API key. Built for job seekers who want to move fast without sounding generic. FastAPI handles the AI logic server-side; a lightweight React frontend keeps the workflow friction-free.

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
