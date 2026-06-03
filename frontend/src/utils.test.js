import assert from "node:assert/strict";
import test from "node:test";

import { buildResumeMarkdown, bulletsToMarkdown, getKeywordMatch, normalizeTerm } from "./utils.js";

test("normalizes terms while preserving common tech punctuation", () => {
  assert.equal(normalizeTerm(" React.js / C++ "), "react.js  c++");
});

test("calculates matched and missing keywords", () => {
  const result = getKeywordMatch(["React", "FastAPI", "React"], "Built React apps");

  assert.equal(result.score, 50);
  assert.deepEqual(result.matched, ["react"]);
  assert.deepEqual(result.missing, ["fastapi"]);
});

test("formats bullets as markdown", () => {
  assert.equal(bulletsToMarkdown(["One", "Two"]), "- One\n- Two");
});

test("builds a resume markdown export with rewrite notes", () => {
  const result = buildResumeMarkdown({
    tailored_bullets: ["Shipped APIs"],
    diff: [{ original: "Made APIs", rewritten: "Shipped APIs" }],
  });

  assert.match(result, /# Tailored Resume Bullets/);
  assert.match(result, /- Shipped APIs/);
  assert.match(result, /Original: Made APIs/);
});
