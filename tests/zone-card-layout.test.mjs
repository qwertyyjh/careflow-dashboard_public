import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("room status details are rendered as two contained lines", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /className="zone-card-detail"[\s\S]*SAMPLE 환자 \{room\.count\}\/\{room\.beds\}명[\s\S]*MOCKUP 센서/);
  assert.doesNotMatch(page, /SAMPLE 환자 \{room\.count\}\/\{room\.beds\}명 · MOCKUP 센서/);
});

test("room status detail lines can wrap inside narrow cards", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.zone-card \.zone-card-detail\s*\{[\s\S]*white-space:normal/);
  assert.match(css, /\.zone-card \.zone-card-detail > span \{ display:block; \}/);
});
