import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const routePath = new URL("../app/api/ai/route.ts", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("AI LLM and Edge AI controls are absent from the rendered dashboard source", async () => {
  const page = await readFile(pagePath, "utf8");

  assert.doesNotMatch(page, /SampleAiPanel/);
  assert.doesNotMatch(page, /ai-header-button/);
  assert.doesNotMatch(page, /mobile-ai-trigger/);
  assert.doesNotMatch(page, /sample-cloud-ai/);
  assert.doesNotMatch(page, /Edge AI 상태 확인/);
  assert.doesNotMatch(page, /edge-ai-status-popover/);
  assert.doesNotMatch(page, /device-wrap/);
  assert.doesNotMatch(page, /sidebar-device-wrap/);
});

test("AI API always returns a non-operational response without provider calls", async () => {
  const route = await readFile(routePath, "utf8");

  assert.match(route, /AI LLM 기능이 비활성화되어 있습니다/);
  assert.match(route, /status:\s*404/);
  assert.doesNotMatch(route, /GROQ_API_KEY|GEMINI_API_KEY|OPENROUTER_API_KEY/);
  assert.doesNotMatch(route, /api\.groq\.com|generativelanguage\.googleapis\.com|openrouter\.ai/);
});

test("mobile header reserves space for search and theme only", async () => {
  const css = await readFile(cssPath, "utf8");

  assert.match(css, /AI controls are disabled/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) 82px !important/);
  assert.match(css, /grid-template-columns:repeat\(2,38px\) !important/);
  assert.match(css, /theme-toggle\s*\{[\s\S]*?grid-column:2 !important/);
});
