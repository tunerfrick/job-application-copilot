import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  Check,
  Clipboard,
  FileText,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import "./styles.css";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

const tabs = [
  { id: "parsed", label: "Parsed JD" },
  { id: "tailored", label: "Tailored CV" },
  { id: "cover", label: "Cover Letter" },
];

const emptyParsedJD = {
  role_title: "",
  company_name: "",
  required_skills: [],
  nice_to_have_skills: [],
  keywords: [],
  tone: "",
  seniority: "",
  key_responsibilities: [],
};

function normalizeTerm(value) {
  return value.toLowerCase().replace(/[^a-z0-9+#.\s-]/g, "").trim();
}

function getKeywordMatch(keywords, cvText) {
  const normalizedCv = normalizeTerm(cvText);
  const uniqueKeywords = Array.from(
    new Set((keywords ?? []).map(normalizeTerm).filter(Boolean)),
  );

  if (uniqueKeywords.length === 0) {
    return { score: 0, matched: [], missing: [] };
  }

  const matched = uniqueKeywords.filter((keyword) => normalizedCv.includes(keyword));
  const missing = uniqueKeywords.filter((keyword) => !normalizedCv.includes(keyword));

  return {
    score: Math.round((matched.length / uniqueKeywords.length) * 100),
    matched,
    missing,
  };
}

async function apiPost(path, apiKey, body) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

function FieldLabel({ icon: Icon, children }) {
  return (
    <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
      <Icon aria-hidden="true" size={16} />
      {children}
    </label>
  );
}

function Pill({ children, tone = "neutral" }) {
  const classes =
    tone === "danger"
      ? "border-red-200 bg-red-50 text-red-700"
      : tone === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-stone-200 bg-white text-stone-700";

  return (
    <span className={`rounded border px-2.5 py-1 text-xs font-medium ${classes}`}>
      {children}
    </span>
  );
}

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-moss">{title}</h3>
      {children}
    </section>
  );
}

function ParsedOutput({ parsedJD }) {
  if (!parsedJD) {
    return <EmptyState text="Parse a job description to see structured hiring signals." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-moss">Role</p>
        <h2 className="mt-1 text-2xl font-bold text-ink">{parsedJD.role_title}</h2>
        <p className="mt-1 text-sm text-stone-600">{parsedJD.company_name}</p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Section title="Required Skills">
          <div className="flex flex-wrap gap-2">
            {parsedJD.required_skills.map((skill) => (
              <Pill key={skill}>{skill}</Pill>
            ))}
          </div>
        </Section>
        <Section title="Nice To Have">
          <div className="flex flex-wrap gap-2">
            {parsedJD.nice_to_have_skills.map((skill) => (
              <Pill key={skill}>{skill}</Pill>
            ))}
          </div>
        </Section>
      </div>

      <Section title="Keywords">
        <div className="flex flex-wrap gap-2">
          {parsedJD.keywords.map((keyword) => (
            <Pill key={keyword}>{keyword}</Pill>
          ))}
        </div>
      </Section>

      <div className="grid gap-5 md:grid-cols-2">
        <Section title="Tone">
          <p className="text-sm leading-6 text-stone-700">{parsedJD.tone}</p>
        </Section>
        <Section title="Seniority">
          <p className="text-sm leading-6 text-stone-700">{parsedJD.seniority}</p>
        </Section>
      </div>

      <Section title="Key Responsibilities">
        <ul className="space-y-2">
          {parsedJD.key_responsibilities.map((item) => (
            <li className="rounded border border-stone-200 bg-white p-3 text-sm text-stone-700" key={item}>
              {item}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function TailoredOutput({ tailored }) {
  if (!tailored) {
    return <EmptyState text="Tailored resume bullets will appear after analysis completes." />;
  }

  return (
    <div className="space-y-6">
      <Section title="Tailored Bullets">
        <ul className="space-y-2">
          {tailored.tailored_bullets.map((bullet) => (
            <li className="rounded border border-stone-200 bg-white p-3 text-sm text-stone-700" key={bullet}>
              {bullet}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Diff View">
        <div className="space-y-3">
          {tailored.diff.map((item, index) => (
            <div className="grid gap-3 rounded border border-stone-200 bg-white p-3 md:grid-cols-2" key={`${item.original}-${index}`}>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-red-600">Original</p>
                <p className="text-sm leading-6 text-stone-700">{item.original}</p>
              </div>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-700">Rewritten</p>
                <p className="text-sm leading-6 text-stone-700">{item.rewritten}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function CoverLetterOutput({ value, onChange, onCopy, copied }) {
  if (!value) {
    return <EmptyState text="Your editable cover letter draft will appear here." />;
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="icon-button w-auto gap-2 px-3" onClick={onCopy} type="button">
          {copied ? <Check size={16} /> : <Clipboard size={16} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea
        className="min-h-[480px] w-full resize-y rounded border border-stone-300 bg-white p-4 text-sm leading-7 text-stone-800 outline-none transition focus:border-leaf focus:ring-4 focus:ring-leaf/15"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="flex min-h-[360px] items-center justify-center rounded border border-dashed border-stone-300 bg-white/70 p-8 text-center text-sm text-stone-500">
      {text}
    </div>
  );
}

function App() {
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem("openaiApiKey") ?? "");
  const [jdText, setJdText] = useState("");
  const [cvText, setCvText] = useState("");
  const [parsedJD, setParsedJD] = useState(null);
  const [tailored, setTailored] = useState(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [activeTab, setActiveTab] = useState("parsed");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (apiKey) {
      sessionStorage.setItem("openaiApiKey", apiKey);
    } else {
      sessionStorage.removeItem("openaiApiKey");
    }
  }, [apiKey]);

  const keywordMatch = useMemo(
    () => getKeywordMatch(parsedJD?.keywords ?? [], cvText),
    [parsedJD, cvText],
  );

  async function handleAnalyze() {
    setError("");
    setCopied(false);

    if (!apiKey.trim()) {
      setError("Add your OpenAI API key first.");
      return;
    }
    if (!jdText.trim() || !cvText.trim()) {
      setError("Paste both the job description and your CV.");
      return;
    }

    setIsLoading(true);
    setParsedJD(null);
    setTailored(null);
    setCoverLetter("");
    setActiveTab("parsed");

    try {
      const parsed = await apiPost("/parse-jd", apiKey.trim(), { text: jdText });
      setParsedJD(parsed);

      const [tailoredResult, coverResult] = await Promise.all([
        apiPost("/tailor-cv", apiKey.trim(), { cv_text: cvText, parsed_jd: parsed }),
        apiPost("/cover-letter", apiKey.trim(), { cv_text: cvText, parsed_jd: parsed }),
      ]);

      setTailored(tailoredResult);
      setCoverLetter(coverResult.cover_letter);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopyCoverLetter() {
    await navigator.clipboard.writeText(coverLetter);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-6 lg:px-6">
        <header className="mb-6 flex flex-col gap-3 border-b border-stone-200 pb-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-coral">Job Application Copilot</p>
            <h1 className="mt-1 text-3xl font-bold text-ink md:text-4xl">Tailor faster, apply sharper.</h1>
          </div>
          <div className="flex items-center gap-2 rounded border border-stone-200 bg-white px-3 py-2 text-sm text-stone-600 shadow-soft">
            <Sparkles size={16} className="text-amber" />
            GPT-4o structured outputs
          </div>
        </header>

        <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(340px,0.9fr)_minmax(420px,1.1fr)]">
          <section className="space-y-5 rounded border border-stone-200 bg-white p-5 shadow-soft">
            <div>
              <FieldLabel icon={KeyRound}>OpenAI API key</FieldLabel>
              <input
                className="input"
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="sk-..."
                type="password"
                value={apiKey}
              />
              <p className="mt-2 text-xs text-stone-500">Stored in sessionStorage and sent only as the request header.</p>
            </div>

            <div>
              <FieldLabel icon={FileText}>Job description</FieldLabel>
              <textarea
                className="input min-h-[220px] resize-y leading-6"
                onChange={(event) => setJdText(event.target.value)}
                placeholder="Paste the job description here..."
                value={jdText}
              />
            </div>

            <div>
              <FieldLabel icon={FileText}>CV</FieldLabel>
              <textarea
                className="input min-h-[220px] resize-y leading-6"
                onChange={(event) => setCvText(event.target.value)}
                placeholder="Paste your CV text here..."
                value={cvText}
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 shrink-0" size={16} />
                <span>{error}</span>
              </div>
            )}

            <button className="primary-button" disabled={isLoading} onClick={handleAnalyze} type="button">
              {isLoading ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
              {isLoading ? "Analyzing" : "Analyze"}
            </button>
          </section>

          <section className="flex min-h-[760px] flex-col rounded border border-stone-200 bg-white p-5 shadow-soft">
            <div className="mb-5 grid gap-4 border-b border-stone-200 pb-5 md:grid-cols-[220px_1fr]">
              <div className="rounded border border-stone-200 bg-paper p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-moss">ATS keyword match</p>
                <p className="mt-2 text-4xl font-bold text-ink">{keywordMatch.score}%</p>
                <div className="mt-3 h-2 overflow-hidden rounded bg-stone-200">
                  <div
                    className="h-full rounded bg-leaf transition-all"
                    style={{ width: `${keywordMatch.score}%` }}
                  />
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-700">Matched</p>
                  <div className="flex flex-wrap gap-2">
                    {keywordMatch.matched.length ? (
                      keywordMatch.matched.map((keyword) => <Pill key={keyword} tone="success">{keyword}</Pill>)
                    ) : (
                      <span className="text-sm text-stone-500">No matches yet.</span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-red-600">Missing</p>
                  <div className="flex flex-wrap gap-2">
                    {keywordMatch.missing.length ? (
                      keywordMatch.missing.map((keyword) => <Pill key={keyword} tone="danger">{keyword}</Pill>)
                    ) : (
                      <span className="text-sm text-stone-500">Missing keywords appear after parsing.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Output tabs">
              {tabs.map((tab) => (
                <button
                  aria-selected={activeTab === tab.id}
                  className={`tab-button ${activeTab === tab.id ? "tab-active" : ""}`}
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  role="tab"
                  type="button"
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto pr-1">
              {activeTab === "parsed" && <ParsedOutput parsedJD={parsedJD} />}
              {activeTab === "tailored" && <TailoredOutput tailored={tailored} />}
              {activeTab === "cover" && (
                <CoverLetterOutput
                  copied={copied}
                  onChange={setCoverLetter}
                  onCopy={handleCopyCoverLetter}
                  value={coverLetter}
                />
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
