import json
import os
from collections.abc import Mapping
from json import JSONDecodeError
from typing import Any
from typing import Literal

from dotenv import load_dotenv

load_dotenv()  # loads backend/.env when running locally; no-op in production

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, ConfigDict, Field
from jsonschema import ValidationError as JsonSchemaValidationError
from jsonschema import validate as validate_json_schema
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from starlette.responses import JSONResponse


limiter = Limiter(key_func=get_remote_address)

DEFAULT_GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

app = FastAPI(title="Job Application Copilot API")
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Gemini-API-Key"],
)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
    )


class ParseJDRequest(BaseModel):
    text: str = Field(..., min_length=20, max_length=50000)


class StrictAIResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ParsedJD(StrictAIResponse):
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


class DiffItem(StrictAIResponse):
    original: str
    rewritten: str


class TailoredCVResponse(StrictAIResponse):
    tailored_bullets: list[str]
    diff: list[DiffItem]


class CoverLetterRequest(BaseModel):
    cv_text: str = Field(..., min_length=20, max_length=50000)
    parsed_jd: ParsedJD


class CoverLetterResponse(StrictAIResponse):
    cover_letter: str


def validate_llm_response(
    raw_response: Any,
    response_format: type[BaseModel],
) -> BaseModel:
    if raw_response is None:
        raise HTTPException(status_code=502, detail="AI returned an empty response")

    if isinstance(raw_response, str):
        try:
            response_data = json.loads(raw_response)
        except JSONDecodeError as exc:
            raise HTTPException(status_code=502, detail="AI returned invalid JSON") from exc
    elif isinstance(raw_response, BaseModel):
        response_data = raw_response.model_dump(mode="json")
    elif isinstance(raw_response, Mapping):
        response_data = dict(raw_response)
    else:
        response_data = raw_response

    try:
        validate_json_schema(
            instance=response_data,
            schema=response_format.model_json_schema(),
        )
    except JsonSchemaValidationError as exc:
        raise HTTPException(
            status_code=502,
            detail="AI response did not match the expected JSON schema",
        ) from exc

    return response_format.model_validate(response_data)


def parse_with_gemini(
    *,
    messages: list[dict[str, str]],
    response_format: type[BaseModel],
    api_key: str | None,
) -> BaseModel:
    resolved_api_key = api_key or DEFAULT_GEMINI_API_KEY
    if not resolved_api_key:
        raise HTTPException(
            status_code=400,
            detail=(
                "Missing Gemini API key. Set GEMINI_API_KEY on the server or send "
                "X-Gemini-API-Key with the request."
            ),
        )

    system_instruction = "\n\n".join(
        message["content"] for message in messages if message["role"] == "system"
    )
    contents = "\n\n".join(
        message["content"] for message in messages if message["role"] == "user"
    )

    try:
        client = genai.Client(api_key=resolved_api_key)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=response_format,
            ),
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail="AI request failed") from exc

    raw_text = getattr(response, "text", None)
    if raw_text:
        return validate_llm_response(raw_text, response_format)

    return validate_llm_response(response.parsed, response_format)


@app.get("/health")
def health() -> dict[str, Literal["ok"]]:
    return {"status": "ok"}


@app.post("/parse-jd", response_model=ParsedJD)
@limiter.limit("10/hour")
def parse_jd(
    request: Request,
    payload: ParseJDRequest,
    gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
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
        api_key=gemini_api_key,
    )
    return ParsedJD.model_validate(parsed)


@app.post("/tailor-cv", response_model=TailoredCVResponse)
@limiter.limit("10/hour")
def tailor_cv(
    request: Request,
    payload: TailorCVRequest,
    gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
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
        api_key=gemini_api_key,
    )
    return TailoredCVResponse.model_validate(parsed)


@app.post("/cover-letter", response_model=CoverLetterResponse)
@limiter.limit("10/hour")
def cover_letter(
    request: Request,
    payload: CoverLetterRequest,
    gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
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
        api_key=gemini_api_key,
    )
    return CoverLetterResponse.model_validate(parsed)
