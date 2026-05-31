from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from starlette.responses import JSONResponse


limiter = Limiter(key_func=get_remote_address)

app = FastAPI(title="Job Application Copilot API")
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please try again later."},
    )


class ParseJDRequest(BaseModel):
    text: str = Field(..., min_length=20)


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
    cv_text: str = Field(..., min_length=20)
    parsed_jd: ParsedJD


class DiffItem(BaseModel):
    original: str
    rewritten: str


class TailoredCVResponse(BaseModel):
    tailored_bullets: list[str]
    diff: list[DiffItem]


class CoverLetterRequest(BaseModel):
    cv_text: str = Field(..., min_length=20)
    parsed_jd: ParsedJD


class CoverLetterResponse(BaseModel):
    cover_letter: str


def get_openai_client(x_api_key: str | None = Header(default=None)) -> OpenAI:
    if not x_api_key:
        raise HTTPException(status_code=401, detail="Missing X-API-Key header")
    return OpenAI(api_key=x_api_key)


def parse_with_openai(
    client: OpenAI,
    *,
    messages: list[dict[str, str]],
    response_format: type[BaseModel],
) -> BaseModel:
    try:
        completion = client.beta.chat.completions.parse(
            model="gpt-4o-2024-08-06",
            messages=messages,
            response_format=response_format,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OpenAI request failed: {exc}") from exc

    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise HTTPException(status_code=502, detail="OpenAI returned an empty parsed response")
    return parsed


@app.get("/health")
def health() -> dict[str, Literal["ok"]]:
    return {"status": "ok"}


@app.post("/parse-jd", response_model=ParsedJD)
@limiter.limit("10/hour")
def parse_jd(
    request: Request,
    payload: ParseJDRequest,
    client: OpenAI = Depends(get_openai_client),
) -> ParsedJD:
    parsed = parse_with_openai(
        client,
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
    client: OpenAI = Depends(get_openai_client),
) -> TailoredCVResponse:
    parsed = parse_with_openai(
        client,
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
    client: OpenAI = Depends(get_openai_client),
) -> CoverLetterResponse:
    parsed = parse_with_openai(
        client,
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
