import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  Check,
  Clipboard,
  Download,
  FileText,
  KeyRound,
  Loader2,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import "./styles.css";
import { buildResumeMarkdown, bulletsToMarkdown, getKeywordMatch } from "./utils";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

const JD_STORAGE_KEY = "jobCopilot.jdText";
const CV_STORAGE_KEY = "jobCopilot.cvText";
const API_KEY_STORAGE_KEY = "jobCopilot.geminiApiKey";
const HISTORY_STORAGE_KEY = "jobCopilot.history";
const MAX_HISTORY_ITEMS = 5;

const tabs = [
  { id: "parsed", label: "Parsed JD" },
  { id: "tailored", label: "Tailored CV" },
  { id: "cover", label: "Cover Letter" },
];

async function apiPost(path, body, signal, apiKey = "") {
  const headers = {
    "Content-Type": "application/json",
  };

  if (apiKey.trim()) {
    headers["X-Gemini-API-Key"] = apiKey.trim();
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers,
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

// Returns true on success so callers can surface a fallback message when the
// browser denies clipboard access (insecure context, permissions, etc.).
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or unavailable — fall through to the legacy path.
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
  // Loaded on demand so the ~350 kB docx library stays out of the initial bundle.
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const paragraphs = text
    .split("\n")
    .map((line) => new Paragraph({ children: [new TextRun(line)] }));
  const doc = new Document({ sections: [{ children: paragraphs }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(filename, blob);
}

async function readTextFile(file) {
  const allowedExtensions = /\.(txt|md|markdown|csv|rtf)$/i;
  if (!file.type.startsWith("text/") && !allowedExtensions.test(file.name)) {
    throw new Error("Upload a plain text, Markdown, CSV, or RTF file.");
  }

  return file.text();
}

function loadStoredJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function getRunTitle(parsedJD) {
  if (!parsedJD) return "Untitled application";
  return [parsedJD.role_title, parsedJD.company_name].filter(Boolean).join(" at ");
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

function ParsedOutput({ parsedJD, loading }) {
  if (loading && !parsedJD) {
    return <LoadingState text="Parsing the job description…" />;
  }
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
            {parsedJD.required_skills.map((skill, index) => (
              <Pill key={`${skill}-${index}`}>{skill}</Pill>
            ))}
          </div>
        </Section>
        <Section title="Nice To Have">
          <div className="flex flex-wrap gap-2">
            {parsedJD.nice_to_have_skills.map((skill, index) => (
              <Pill key={`${skill}-${index}`}>{skill}</Pill>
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
          {parsedJD.key_responsibilities.map((item, index) => (
            <li className="rounded border border-stone-200 bg-white p-3 text-sm text-stone-700" key={`${item}-${index}`}>
              {item}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function TailoredOutput({
  tailored,
  loading,
  onDownloadDocx,
  onDownloadMarkdown,
  onDownloadTxt,
  onCopyMarkdown,
  onRegenerate,
  copied,
}) {
  if (loading && !tailored) {
    return <LoadingState text="Tailoring your resume bullets…" />;
  }
  if (!tailored) {
    return <EmptyState text="Tailored resume bullets will appear after analysis completes." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">
        <button className="icon-button w-auto gap-2 px-3" onClick={onRegenerate} type="button">
          <RotateCw size={16} />
          Regenerate
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onCopyMarkdown} type="button">
          {copied ? <Check size={16} /> : <Clipboard size={16} />}
          {copied ? "Copied" : "Copy as Markdown"}
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onDownloadMarkdown} type="button">
          <Download size={16} />
          Download .md
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onDownloadTxt} type="button">
          <Download size={16} />
          Download .txt
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onDownloadDocx} type="button">
          <Download size={16} />
          Download .docx
        </button>
      </div>

      <Section title="Tailored Bullets">
        <ul className="space-y-2">
          {tailored.tailored_bullets.map((bullet, index) => (
            <li className="rounded border border-stone-200 bg-white p-3 text-sm text-stone-700" key={`${bullet}-${index}`}>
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

function CoverLetterOutput({ value, onChange, onCopy, copied, loading, onDownloadDocx, onRegenerate }) {
  if (loading && !value) {
    return <LoadingState text="Drafting your cover letter…" />;
  }
  if (!value) {
    return <EmptyState text="Your editable cover letter draft will appear here." />;
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end gap-2">
        <button className="icon-button w-auto gap-2 px-3" onClick={onRegenerate} type="button">
          <RotateCw size={16} />
          Regenerate
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onCopy} type="button">
          {copied ? <Check size={16} /> : <Clipboard size={16} />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button className="icon-button w-auto gap-2 px-3" onClick={onDownloadDocx} type="button">
          <Download size={16} />
          Download .docx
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

function LoadingState({ text }) {
  return (
    <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded border border-dashed border-stone-300 bg-white/70 p-8 text-center text-sm text-stone-500">
      <Loader2 className="animate-spin" size={20} />
      {text}
    </div>
  );
}

function App() {
  const [jdText, setJdText] = useState(() => localStorage.getItem(JD_STORAGE_KEY) ?? "");
  const [cvText, setCvText] = useState(() => localStorage.getItem(CV_STORAGE_KEY) ?? "");
  const [geminiApiKey, setGeminiApiKey] = useState(
    () => sessionStorage.getItem(API_KEY_STORAGE_KEY) ?? "",
  );
  const [parsedJD, setParsedJD] = useState(null);
  const [tailored, setTailored] = useState(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [activeTab, setActiveTab] = useState("parsed");
  const [loading, setLoading] = useState({ parse: false, tailor: false, cover: false });
  const [error, setError] = useState("");
  const [coverCopied, setCoverCopied] = useState(false);
  const [bulletsCopied, setBulletsCopied] = useState(false);
  const [history, setHistory] = useState(() => loadStoredJson(HISTORY_STORAGE_KEY, []));

  const abortRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(JD_STORAGE_KEY, jdText);
  }, [jdText]);

  useEffect(() => {
    localStorage.setItem(CV_STORAGE_KEY, cvText);
  }, [cvText]);

  useEffect(() => {
    sessionStorage.setItem(API_KEY_STORAGE_KEY, geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  }, [history]);

  // Abort any in-flight requests if the component unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  const isAnalyzing = loading.parse || loading.tailor || loading.cover;

  const keywordMatch = useMemo(
    () => getKeywordMatch(parsedJD?.keywords ?? [], cvText),
    [parsedJD, cvText],
  );

  function saveRun(nextParsedJD, nextTailored, nextCoverLetter) {
    if (!nextParsedJD || !nextTailored || !nextCoverLetter) return;

    const item = {
      id: `${Date.now()}`,
      savedAt: new Date().toISOString(),
      title: getRunTitle(nextParsedJD),
      jdText,
      cvText,
      parsedJD: nextParsedJD,
      tailored: nextTailored,
      coverLetter: nextCoverLetter,
    };

    setHistory((prev) => [item, ...prev.filter((run) => run.title !== item.title)].slice(0, MAX_HISTORY_ITEMS));
  }

  function loadRun(run) {
    setJdText(run.jdText);
    setCvText(run.cvText);
    setParsedJD(run.parsedJD);
    setTailored(run.tailored);
    setCoverLetter(run.coverLetter);
    setActiveTab("parsed");
    setError("");
  }

  async function handleFileUpload(event, setter) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      setter(await readTextFile(file));
    } catch (uploadError) {
      setError(uploadError.message);
    }
  }

  async function regenerateTailoredBullets() {
    if (!parsedJD || !cvText.trim()) return;
    setError("");
    setLoading((prev) => ({ ...prev, tailor: true }));

    try {
      const result = await apiPost("/tailor-cv", { cv_text: cvText, parsed_jd: parsedJD }, undefined, geminiApiKey);
      setTailored(result);
      saveRun(parsedJD, result, coverLetter);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading((prev) => ({ ...prev, tailor: false }));
    }
  }

  async function regenerateCoverLetter() {
    if (!parsedJD || !cvText.trim()) return;
    setError("");
    setLoading((prev) => ({ ...prev, cover: true }));

    try {
      const result = await apiPost("/cover-letter", { cv_text: cvText, parsed_jd: parsedJD }, undefined, geminiApiKey);
      setCoverLetter(result.cover_letter);
      saveRun(parsedJD, tailored, result.cover_letter);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading((prev) => ({ ...prev, cover: false }));
    }
  }

  async function handleAnalyze() {
    setError("");
    setCoverCopied(false);
    setBulletsCopied(false);

    if (!jdText.trim() || !cvText.trim()) {
      setError("Paste both the job description and your CV.");
      return;
    }

    // Cancel a previous run so rapid re-clicks don't stack overlapping requests.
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
      parsed = await apiPost("/parse-jd", { text: jdText }, signal, geminiApiKey);
    } catch (requestError) {
      if (requestError.name !== "AbortError") {
        setError(requestError.message);
        setLoading({ parse: false, tailor: false, cover: false });
      }
      return;
    }

    if (signal.aborted) {
      return;
    }

    // Surface the parsed JD immediately; tailor + cover letter keep loading.
    setParsedJD(parsed);
    setLoading((prev) => ({ ...prev, parse: false }));

    const tailorPromise = apiPost("/tailor-cv", { cv_text: cvText, parsed_jd: parsed }, signal, geminiApiKey);
    const coverPromise = apiPost("/cover-letter", { cv_text: cvText, parsed_jd: parsed }, signal, geminiApiKey);
    const [tailorResult, coverResult] = await Promise.allSettled([tailorPromise, coverPromise]);

    if (signal.aborted) return;

    let nextTailored = null;
    let nextCoverLetter = "";

    if (tailorResult.status === "fulfilled") {
      nextTailored = tailorResult.value;
      setTailored(nextTailored);
    } else if (tailorResult.reason.name !== "AbortError") {
      setError(tailorResult.reason.message);
    }
    setLoading((prev) => ({ ...prev, tailor: false }));

    if (coverResult.status === "fulfilled") {
      nextCoverLetter = coverResult.value.cover_letter;
      setCoverLetter(nextCoverLetter);
    } else if (coverResult.reason.name !== "AbortError") {
      setError(coverResult.reason.message);
    }
    setLoading((prev) => ({ ...prev, cover: false }));

    saveRun(parsed, nextTailored, nextCoverLetter);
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

  function handleDownloadResumeMarkdown() {
    if (!tailored) return;
    downloadTextFile("tailored-resume.md", buildResumeMarkdown(tailored));
  }

  async function handleDownloadResumeDocx() {
    if (!tailored) return;
    await downloadDocx("tailored-resume-bullets.docx", buildResumeMarkdown(tailored));
  }

  async function handleDownloadCoverLetter() {
    if (!coverLetter) return;
    await downloadDocx("cover-letter.docx", coverLetter);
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
            Gemini Flash structured outputs
          </div>
        </header>

        <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(340px,0.9fr)_minmax(420px,1.1fr)]">
          <section className="space-y-5 rounded border border-stone-200 bg-white p-5 shadow-soft">
            <div>
              <FieldLabel icon={KeyRound}>Gemini API key</FieldLabel>
              <input
                className="input"
                onChange={(event) => setGeminiApiKey(event.target.value)}
                placeholder="Optional if the backend has GEMINI_API_KEY"
                type="password"
                value={geminiApiKey}
              />
            </div>

            <div>
              <FieldLabel icon={FileText}>Job description</FieldLabel>
              <textarea
                className="input min-h-[220px] resize-y leading-6"
                onChange={(event) => setJdText(event.target.value)}
                placeholder="Paste the job description here..."
                value={jdText}
              />
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-moss hover:text-ink">
                <Upload size={15} />
                Import text file
                <input
                  accept=".txt,.md,.markdown,.csv,.rtf,text/*"
                  className="sr-only"
                  onChange={(event) => handleFileUpload(event, setJdText)}
                  type="file"
                />
              </label>
            </div>

            <div>
              <FieldLabel icon={FileText}>CV</FieldLabel>
              <textarea
                className="input min-h-[220px] resize-y leading-6"
                onChange={(event) => setCvText(event.target.value)}
                placeholder="Paste your CV text here..."
                value={cvText}
              />
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-moss hover:text-ink">
                <Upload size={15} />
                Import text file
                <input
                  accept=".txt,.md,.markdown,.csv,.rtf,text/*"
                  className="sr-only"
                  onChange={(event) => handleFileUpload(event, setCvText)}
                  type="file"
                />
              </label>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 shrink-0" size={16} />
                <span>{error}</span>
              </div>
            )}

            <button className="primary-button" disabled={isAnalyzing} onClick={handleAnalyze} type="button">
              {isAnalyzing ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
              {isAnalyzing ? "Analyzing" : "Analyze"}
            </button>

            {history.length > 0 && (
              <section className="border-t border-stone-200 pt-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-moss">Saved runs</h2>
                  <button
                    className="icon-button w-auto gap-2 px-3"
                    onClick={() => setHistory([])}
                    type="button"
                  >
                    <Trash2 size={15} />
                    Clear
                  </button>
                </div>
                <div className="space-y-2">
                  {history.map((run) => (
                    <button
                      className="w-full rounded border border-stone-200 bg-paper p-3 text-left transition hover:border-leaf hover:bg-white"
                      key={run.id}
                      onClick={() => loadRun(run)}
                      type="button"
                    >
                      <span className="block text-sm font-semibold text-ink">{run.title}</span>
                      <span className="mt-1 block text-xs text-stone-500">
                        {new Date(run.savedAt).toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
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
                      keywordMatch.matched.map((keyword, index) => <Pill key={`${keyword}-${index}`} tone="success">{keyword}</Pill>)
                    ) : (
                      <span className="text-sm text-stone-500">No matches yet.</span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-red-600">Missing</p>
                  <div className="flex flex-wrap gap-2">
                    {keywordMatch.missing.length ? (
                      keywordMatch.missing.map((keyword, index) => <Pill key={`${keyword}-${index}`} tone="danger">{keyword}</Pill>)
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
              {activeTab === "parsed" && <ParsedOutput parsedJD={parsedJD} loading={loading.parse} />}
              {activeTab === "tailored" && (
                <TailoredOutput
                  tailored={tailored}
                  loading={loading.tailor}
                  onCopyMarkdown={handleCopyBulletsMarkdown}
                  onDownloadDocx={handleDownloadResumeDocx}
                  onDownloadMarkdown={handleDownloadResumeMarkdown}
                  onDownloadTxt={handleDownloadBulletsTxt}
                  onRegenerate={regenerateTailoredBullets}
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
                  onRegenerate={regenerateCoverLetter}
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
