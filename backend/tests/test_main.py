from fastapi.testclient import TestClient
from fastapi import HTTPException

from app import main


client = TestClient(main.app)


def test_health_does_not_require_gemini_key():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_parse_jd_requires_configured_or_request_api_key(monkeypatch):
    monkeypatch.setattr(main, "DEFAULT_GEMINI_API_KEY", None)

    response = client.post("/parse-jd", json={"text": "short"})

    assert response.status_code == 422

    response = client.post(
        "/parse-jd",
        json={"text": "A sufficiently long job description for a backend role."},
    )

    assert response.status_code == 400
    assert "Missing Gemini API key" in response.json()["detail"]


def test_parse_jd_accepts_request_api_key(monkeypatch):
    captured = {}

    def fake_parse_with_gemini(*, messages, response_format, api_key):
        captured["api_key"] = api_key
        captured["response_format"] = response_format
        return main.ParsedJD(
            role_title="Backend Engineer",
            company_name="Example Co",
            required_skills=["Python"],
            nice_to_have_skills=["React"],
            keywords=["FastAPI", "Python"],
            tone="Direct",
            seniority="Mid-level",
            key_responsibilities=["Build APIs"],
        )

    monkeypatch.setattr(main, "DEFAULT_GEMINI_API_KEY", None)
    monkeypatch.setattr(main, "parse_with_gemini", fake_parse_with_gemini)

    response = client.post(
        "/parse-jd",
        headers={"X-Gemini-API-Key": "request-key"},
        json={"text": "A sufficiently long job description for a backend role."},
    )

    assert response.status_code == 200
    assert response.json()["role_title"] == "Backend Engineer"
    assert captured["api_key"] == "request-key"
    assert captured["response_format"] is main.ParsedJD


def test_validate_llm_response_accepts_matching_json():
    response = main.validate_llm_response(
        """
        {
          "role_title": "Backend Engineer",
          "company_name": "Example Co",
          "required_skills": ["Python"],
          "nice_to_have_skills": ["React"],
          "keywords": ["FastAPI", "Python"],
          "tone": "Direct",
          "seniority": "Mid-level",
          "key_responsibilities": ["Build APIs"]
        }
        """,
        main.ParsedJD,
    )

    assert isinstance(response, main.ParsedJD)
    assert response.role_title == "Backend Engineer"


def test_validate_llm_response_rejects_malformed_json():
    try:
        main.validate_llm_response("{not json", main.CoverLetterResponse)
    except HTTPException as exc:
        assert exc.status_code == 502
        assert exc.detail == "AI returned invalid JSON"
    else:
        raise AssertionError("Expected invalid JSON to raise HTTPException")


def test_validate_llm_response_rejects_schema_mismatch():
    try:
        main.validate_llm_response({"cover_letter": 123}, main.CoverLetterResponse)
    except HTTPException as exc:
        assert exc.status_code == 502
        assert exc.detail == "AI response did not match the expected JSON schema"
    else:
        raise AssertionError("Expected schema mismatch to raise HTTPException")


def test_validate_llm_response_rejects_extra_fields():
    try:
        main.validate_llm_response(
            {"cover_letter": "Dear hiring team,", "unexpected": "extra"},
            main.CoverLetterResponse,
        )
    except HTTPException as exc:
        assert exc.status_code == 502
        assert exc.detail == "AI response did not match the expected JSON schema"
    else:
        raise AssertionError("Expected extra fields to raise HTTPException")
