import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);

test("retired Edge AI status controls cannot return through the duplicate regression suite", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.doesNotMatch(page, /edge-ai-status-popover/);
  assert.doesNotMatch(page, /mobile-device-button/);
  assert.doesNotMatch(page, /device-wrap/);
});

test("retired Edge AI compatibility styles have no rendered trigger or dialog", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.doesNotMatch(page, /className="[^"]*device-popover/);
  assert.doesNotMatch(page, /aria-label="SAMPLE Edge AI 상태"/);
});
