import os
from typing import Literal

from dotenv import load_dotenv

load_dotenv()  # loads backend/.env when running locally; no-op in production

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from starlette.responses import JSONResponse


limiter = Limiter(key_func=get_remote_address)

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

app = FastAPI(title="Job Application Copilot API")
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
    )


class ParseJDRequest(BaseModel):
    text: str = Field(..., min_length=20, max_length=50000)


class ParsedJD(BaseModel):
    role_title: str
    company_name: str
    required_skills: list[str]
    nice_to_have_skills: list[str]
    keywords: list[str]
    tone: str
    seniority: str
    key_responsibilities: list[str]


class TailorCVRequest(BaseModel):
    cv_text: str = Field(..., min_length=20, max_length=50000)
    parsed_jd: ParsedJD


class DiffItem(BaseModel):
    original: str
    rewritten: str


class TailoredCVResponse(BaseModel):
    tailored_bullets: list[str]
    diff: list[DiffItem]


class CoverLetterRequest(BaseModel):
    cv_text: str = Field(..., min_length=20, max_length=50000)
    parsed_jd: ParsedJD


class CoverLetterResponse(BaseModel):
    cover_letter: str


def parse_with_gemini(
    *,
    messages: list[dict[str, str]],
    response_format: type[BaseModel],
) -> BaseModel:
    system_instruction = "\n\n".join(
        message["content"] for message in messages if message["role"] == "system"
    )
    contents = "\n\n".join(
        message["content"] for message in messages if message["role"] == "user"
    )

    try:
        response = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=response_format,
            ),
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail="AI request failed") from exc

    parsed = response.parsed
    if parsed is None:
        raise HTTPException(status_code=502, detail="AI returned an empty parsed response")
    return parsed


@app.get("/health")
def health() -> dict[str, Literal["ok"]]:
    return {"status": "ok"}


@app.post("/parse-jd", response_model=ParsedJD)
@limiter.limit("10/hour")
def parse_jd(
    request: Request,
    payload: ParseJDRequest,
) -> ParsedJD:
    parsed = parse_with_gemini(
        messages=[
            {
                "role": "system",
                "content": (
                    "Extract structured hiring information from a job description. "
                    "Use concise phrases. If the company is unknown, return \"Unknown\"."
                ),
            },
            {"role": "user", "content": payload.text},
        ],
        response_format=ParsedJD,
    )
    return ParsedJD.model_validate(parsed)


@app.post("/tailor-cv", response_model=TailoredCVResponse)
@limiter.limit("10/hour")
def tailor_cv(
    request: Request,
    payload: TailorCVRequest,
) -> TailoredCVResponse:
    parsed = parse_with_gemini(
        messages=[
            {
                "role": "system",
                "content": (
                    "Rewrite resume bullets to better match the parsed job description. "
                    "Preserve truthfulness, avoid inventing credentials, and make impact clear."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"CV text:\n{payload.cv_text}\n\n"
                    f"Parsed job description:\n{payload.parsed_jd.model_dump_json(indent=2)}"
                ),
            },
        ],
        response_format=TailoredCVResponse,
    )
    return TailoredCVResponse.model_validate(parsed)


@app.post("/cover-letter", response_model=CoverLetterResponse)
@limiter.limit("10/hour")
def cover_letter(
    request: Request,
    payload: CoverLetterRequest,
) -> CoverLetterResponse:
    parsed = parse_with_gemini(
        messages=[
            {
                "role": "system",
                "content": (
                    "Write a concise, specific cover letter tailored to the role. "
                    "Sound confident and human. Do not invent facts beyond the CV."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"CV text:\n{payload.cv_text}\n\n"
                    f"Parsed job description:\n{payload.parsed_jd.model_dump_json(indent=2)}"
                ),
            },
        ],
        response_format=CoverLetterResponse,
    )
    return CoverLetterResponse.model_validate(parsed)
