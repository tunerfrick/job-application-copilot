import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  Check,
  Clipboard,
  Download,
  FileText,
  Loader2,
  Send,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import "./styles.css";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

const JD_STORAGE_KEY = "jobCopilot.jdText";
const CV_STORAGE_KEY = "jobCopilot.cvText";

const tabs = [
  { id: "parsed", label: "Parsed JD" },
  { id: "tailored", label: "Tailored CV" },
  { id: "cover", label: "Cover Letter" },
];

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

async function apiPost(path, body, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

function triggerDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename, text) {
  triggerDownload(filename, new Blob([text], { type: "text/plain;charset=utf-8" }));
}

function bulletsToMarkdown(bullets) {
  return bullets.map((bullet) => `- ${bullet}`).join("\n");
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

async function downloadDocx(filename, text) {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const paragraphs = text
    .split("\n")
    .map((line) => new Paragraph({ children: [new TextRun(line)] }));
  const doc = new Document({ sections: [{ children: paragraphs }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(filename, blob);
}

// ─── Score ring ─────────────────────────────────────────────────────────────

function ScoreRing({ score }) {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  const color =
    score >= 70 ? "#6d8b63" : score >= 40 ? "#d99f45" : "#d46a5c";

  return (
    <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
      <circle
        cx="48"
        cy="48"
        r={radius}
        fill="none"
        stroke="#e7e5e4"
        strokeWidth="8"
      />
      <circle
        cx="48"
        cy="48"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 48 48)"
        style={{ transition: "stroke-dashoffset 0.6s ease, stroke 0.4s ease" }}
      />
      <text
        x="48"
        y="48"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="18"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fill="#17201b"
      >
        {score}%
      </text>
    </svg>
  );
}

// ─── Shared primitives ───────────────────────────────────────────────────────

function FieldLabel({ icon: Icon, children }) {
  return (
    <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
      <Icon aria-hidden="true" size={15} className="text-moss" />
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
        : tone === "amber"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-stone-200 bg-stone-50 text-stone-700";

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${classes}`}>
      {children}
    </span>
  );
}

function Section({ title, children, icon: Icon }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-moss">
        {Icon && <Icon size={12} aria-hidden="true" />}
        {title}
      </h3>
      {children}
    </section>
  );
}

function BulletCard({ children }) {
  return (
    <li className="flex gap-3 rounded-xl border border-stone-100 bg-stone-50 p-3.5 text-sm leading-6 text-stone-700">
      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-leaf" aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}

// ─── Output panels ───────────────────────────────────────────────────────────

function ParsedOutput({ parsedJD, loading }) {
  if (loading && !parsedJD) {
    return <LoadingState text="Parsing the job description…" />;
  }
  if (!parsedJD) {
    return <EmptyState text="Parse a job description to see structured hiring signals." />;
  }

  return (
    <div className="space-y-7">
      {/* Role header */}
      <div className="rounded-2xl bg-hero-gradient p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-leaf/80">
          {parsedJD.seniority}
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight">
          {parsedJD.role_title}
        </h2>
        <p className="mt-1 text-sm text-white/70">{parsedJD.company_name}</p>
        <span className="mt-3 inline-flex items-center rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 backdrop-blur-sm">
          {parsedJD.tone}
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Required Skills">
          <div className="flex flex-wrap gap-2">
            {parsedJD.required_skills.map((skill, index) => (
              <Pill key={`${skill}-${index}`}>{skill}</Pill>
            ))}
          </div>
        </Section>
        <Section title="Nice to Have">
          <div className="flex flex-wrap gap-2">
            {parsedJD.nice_to_have_skills.map((skill, index) => (
              <Pill key={`${skill}-${index}`} tone="amber">{skill}</Pill>
            ))}
          </div>
        </Section>
      </div>

      <Section title="Keywords">
        <div className="flex flex-wrap gap-2">
          {parsedJD.keywords.map((keyword, index) => (
            <Pill key={`${keyword}-${index}`}>{keyword}</Pill>
          ))}
        </div>
      </Section>

      <Section title="Key Responsibilities">
        <ul className="space-y-2">
          {parsedJD.key_responsibilities.map((item, index) => (
            <BulletCard key={`${item}-${index}`}>{item}</BulletCard>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function TailoredOutput({ tailored, loading, onDownloadTxt, onCopyMarkdown, copied }) {
  if (loading && !tailored) {
    return <LoadingState text="Tailoring your resume bullets…" />;
  }
  if (!tailored) {
    return <EmptyState text="Tailored resume bullets will appear after analysis completes." />;
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap justify-end gap-2">
        <button className="icon-button" onClick={onCopyMarkdown} type="button">
          {copied ? <Check size={14} /> : <Clipboard size={14} />}
          {copied ? "Copied!" : "Copy Markdown"}
        </button>
        <button className="icon-button" onClick={onDownloadTxt} type="button">
          <Download size={14} />
          Download .txt
        </button>
      </div>

      <Section title="Tailored Bullets">
        <ul className="space-y-2">
          {tailored.tailored_bullets.map((bullet, index) => (
            <BulletCard key={`${bullet}-${index}`}>{bullet}</BulletCard>
          ))}
        </ul>
      </Section>

      <Section title="Before / After">
        <div className="space-y-3">
          {tailored.diff.map((item, index) => (
            <div
              className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-card"
              key={`${item.original}-${index}`}
            >
              <div className="grid md:grid-cols-2">
                <div className="border-b border-stone-100 bg-red-50/60 p-4 md:border-b-0 md:border-r">
                  <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-500">Original</p>
                  <p className="text-sm leading-6 text-stone-700">{item.original}</p>
                </div>
                <div className="bg-emerald-50/60 p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-widest text-emerald-600">Rewritten</p>
                  <p className="text-sm leading-6 text-stone-700">{item.rewritten}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function CoverLetterOutput({ value, onChange, onCopy, copied, loading, onDownloadDocx }) {
  if (loading && !value) {
    return <LoadingState text="Drafting your cover letter…" />;
  }
  if (!value) {
    return <EmptyState text="Your editable cover letter draft will appear here." />;
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end gap-2">
        <button className="icon-button" onClick={onCopy} type="button">
          {copied ? <Check size={14} /> : <Clipboard size={14} />}
          {copied ? "Copied!" : "Copy"}
        </button>
        <button className="icon-button" onClick={onDownloadDocx} type="button">
          <Download size={14} />
          Download .docx
        </button>
      </div>
      <textarea
        className="min-h-[480px] w-full resize-y rounded-xl border border-stone-200 bg-white p-5 text-sm leading-7 text-stone-800 shadow-card outline-none transition-all duration-150 focus:border-leaf focus:shadow-glow focus:ring-0"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-stone-200 bg-stone-50/50 p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-100">
        <Sparkles size={20} className="text-stone-400" />
      </div>
      <p className="text-sm text-stone-500">{text}</p>
    </div>
  );
}

function LoadingState({ text }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-stone-200 bg-stone-50/50 p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-leaf/10">
        <Loader2 className="animate-spin text-leaf" size={22} />
      </div>
      <p className="text-sm text-stone-500">{text}</p>
    </div>
  );
}

// ─── App ─────────────────────────────────────────────────────────────────────

function App() {
  const [jdText, setJdText] = useState(() => localStorage.getItem(JD_STORAGE_KEY) ?? "");
  const [cvText, setCvText] = useState(() => localStorage.getItem(CV_STORAGE_KEY) ?? "");
  const [parsedJD, setParsedJD] = useState(null);
  const [tailored, setTailored] = useState(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [activeTab, setActiveTab] = useState("parsed");
  const [loading, setLoading] = useState({ parse: false, tailor: false, cover: false });
  const [error, setError] = useState("");
  const [coverCopied, setCoverCopied] = useState(false);
  const [bulletsCopied, setBulletsCopied] = useState(false);

  const abortRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(JD_STORAGE_KEY, jdText);
  }, [jdText]);

  useEffect(() => {
    localStorage.setItem(CV_STORAGE_KEY, cvText);
  }, [cvText]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const isAnalyzing = loading.parse || loading.tailor || loading.cover;

  const keywordMatch = useMemo(
    () => getKeywordMatch(parsedJD?.keywords ?? [], cvText),
    [parsedJD, cvText],
  );

  async function handleAnalyze() {
    setError("");
    setCoverCopied(false);
    setBulletsCopied(false);

    if (!jdText.trim() || !cvText.trim()) {
      setError("Paste both the job description and your CV.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setParsedJD(null);
    setTailored(null);
    setCoverLetter("");
    setActiveTab("parsed");
    setLoading({ parse: true, tailor: true, cover: true });

    let parsed;
    try {
      parsed = await apiPost("/parse-jd", { text: jdText }, signal);
    } catch (requestError) {
      if (requestError.name !== "AbortError") {
        setError(requestError.message);
        setLoading({ parse: false, tailor: false, cover: false });
      }
      return;
    }

    if (signal.aborted) return;

    setParsedJD(parsed);
    setLoading((prev) => ({ ...prev, parse: false }));

    apiPost("/tailor-cv", { cv_text: cvText, parsed_jd: parsed }, signal)
      .then((result) => {
        if (!signal.aborted) setTailored(result);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!signal.aborted) setLoading((prev) => ({ ...prev, tailor: false }));
      });

    apiPost("/cover-letter", { cv_text: cvText, parsed_jd: parsed }, signal)
      .then((result) => {
        if (!signal.aborted) setCoverLetter(result.cover_letter);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!signal.aborted) setLoading((prev) => ({ ...prev, cover: false }));
      });
  }

  async function handleCopyCoverLetter() {
    const ok = await copyText(coverLetter);
    if (ok) {
      setCoverCopied(true);
      setTimeout(() => setCoverCopied(false), 1600);
    } else {
      setError("Couldn't access the clipboard. Select the text and copy manually.");
    }
  }

  async function handleCopyBulletsMarkdown() {
    if (!tailored) return;
    const ok = await copyText(bulletsToMarkdown(tailored.tailored_bullets));
    if (ok) {
      setBulletsCopied(true);
      setTimeout(() => setBulletsCopied(false), 1600);
    } else {
      setError("Couldn't access the clipboard. Select the text and copy manually.");
    }
  }

  function handleDownloadBulletsTxt() {
    if (!tailored) return;
    downloadTextFile("tailored-bullets.txt", tailored.tailored_bullets.join("\n"));
  }

  async function handleDownloadCoverLetter() {
    if (!coverLetter) return;
    await downloadDocx("cover-letter.docx", coverLetter);
  }

  return (
    <main className="min-h-screen bg-paper font-body text-ink">
      {/* Hero header */}
      <header className="bg-hero-gradient px-4 py-5 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-leaf/80">
              Job Application Copilot
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-extrabold tracking-tight text-white md:text-3xl">
              Tailor faster,{" "}
              <span className="text-leaf">apply sharper.</span>
            </h1>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white/70 backdrop-blur-sm sm:flex">
            <Zap size={13} className="text-amber" />
            Gemini Flash
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8">
        <div className="grid flex-1 gap-5 lg:grid-cols-[minmax(320px,0.85fr)_minmax(420px,1.15fr)]">

          {/* ── Left: Input panel ── */}
          <aside className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-soft">
            <div>
              <FieldLabel icon={FileText}>Job description</FieldLabel>
              <textarea
                className="input min-h-[200px] resize-y leading-6"
                onChange={(event) => setJdText(event.target.value)}
                placeholder="Paste the job description here…"
                value={jdText}
              />
              {jdText && (
                <p className="mt-1 text-right text-xs text-stone-400">
                  {jdText.length.toLocaleString()} chars
                </p>
              )}
            </div>

            <div>
              <FieldLabel icon={FileText}>CV / Résumé</FieldLabel>
              <textarea
                className="input min-h-[200px] resize-y leading-6"
                onChange={(event) => setCvText(event.target.value)}
                placeholder="Paste your CV text here…"
                value={cvText}
              />
              {cvText && (
                <p className="mt-1 text-right text-xs text-stone-400">
                  {cvText.length.toLocaleString()} chars
                </p>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 shrink-0" size={15} />
                <span>{error}</span>
              </div>
            )}

            <button className="primary-button" onClick={handleAnalyze} type="button">
              {isAnalyzing ? (
                <Loader2 className="animate-spin" size={17} />
              ) : (
                <Send size={17} />
              )}
              {isAnalyzing ? "Analyzing…" : "Analyze"}
            </button>
          </aside>

          {/* ── Right: Output panel ── */}
          <section className="flex min-h-[680px] flex-col rounded-2xl border border-stone-200 bg-white shadow-soft">

            {/* ATS score bar */}
            <div className="flex items-center gap-5 border-b border-stone-100 p-5">
              <div className="shrink-0">
                <ScoreRing score={keywordMatch.score} />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex items-center gap-2">
                  <Target size={13} className="shrink-0 text-moss" aria-hidden="true" />
                  <p className="text-xs font-bold uppercase tracking-widest text-moss">
                    ATS Keyword Match
                  </p>
                </div>
                {keywordMatch.matched.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-emerald-600">Matched</p>
                    <div className="flex flex-wrap gap-1.5">
                      {keywordMatch.matched.map((keyword, index) => (
                        <Pill key={`${keyword}-${index}`} tone="success">{keyword}</Pill>
                      ))}
                    </div>
                  </div>
                )}
                {keywordMatch.missing.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-red-500">Missing</p>
                    <div className="flex flex-wrap gap-1.5">
                      {keywordMatch.missing.map((keyword, index) => (
                        <Pill key={`${keyword}-${index}`} tone="danger">{keyword}</Pill>
                      ))}
                    </div>
                  </div>
                )}
                {keywordMatch.matched.length === 0 && keywordMatch.missing.length === 0 && (
                  <p className="text-xs text-stone-400">Keyword matches appear after parsing.</p>
                )}
              </div>
            </div>

            {/* Tab bar */}
            <div className="tab-bar px-5 pt-1" role="tablist" aria-label="Output tabs">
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

            {/* Tab content */}
            <div className="flex-1 overflow-auto p-5">
              {activeTab === "parsed" && (
                <ParsedOutput parsedJD={parsedJD} loading={loading.parse} />
              )}
              {activeTab === "tailored" && (
                <TailoredOutput
                  tailored={tailored}
                  loading={loading.tailor}
                  onCopyMarkdown={handleCopyBulletsMarkdown}
                  onDownloadTxt={handleDownloadBulletsTxt}
                  copied={bulletsCopied}
                />
              )}
              {activeTab === "cover" && (
                <CoverLetterOutput
                  copied={coverCopied}
                  loading={loading.cover}
                  onChange={setCoverLetter}
                  onCopy={handleCopyCoverLetter}
                  onDownloadDocx={handleDownloadCoverLetter}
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
