export function normalizeTerm(value) {
  return value.toLowerCase().replace(/[^a-z0-9+#.\s-]/g, "").trim();
}

export function getKeywordMatch(keywords, cvText) {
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

export function bulletsToMarkdown(bullets) {
  return bullets.map((bullet) => `- ${bullet}`).join("\n");
}

export function buildResumeMarkdown(tailored) {
  if (!tailored) return "";

  return [
    "# Tailored Resume Bullets",
    "",
    bulletsToMarkdown(tailored.tailored_bullets),
    "",
    "## Rewrite Notes",
    "",
    ...tailored.diff.flatMap((item) => [
      `Original: ${item.original}`,
      `Rewritten: ${item.rewritten}`,
      "",
    ]),
  ].join("\n").trim();
}
