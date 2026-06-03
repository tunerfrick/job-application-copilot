# Job Application Copilot Frontend

React + Tailwind single-page app for parsing a job description, tailoring CV bullets, and drafting a cover letter.

## Local development

```bash
npm install
cp .env.example .env
npm run dev
```

By default the app calls `http://localhost:8000`. Set `VITE_API_BASE_URL` for a deployed backend.

The Gemini API key field is optional when the backend has `GEMINI_API_KEY` configured. If entered, the key is stored in session storage and sent as `X-Gemini-API-Key`.

## Features

- Paste or import plain-text job descriptions and CVs.
- Parse job descriptions into skills, keywords, tone, seniority, and responsibilities.
- Tailor resume bullets, view rewrite diffs, and export `.txt`, `.md`, or `.docx`.
- Draft editable cover letters and export `.docx`.
- Save the latest successful runs locally for quick reload.

## Verification

```bash
npm run lint
npm test
npm run build
```
