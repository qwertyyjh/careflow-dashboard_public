import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("SAMPLE 2D ward map exposes selectable ward layouts and room actions", async () => {
  const page = await readFile(pagePath, "utf8");
  const css = await readFile(cssPath, "utf8");
  assert.match(page, /wardMapDefinitions/);
  assert.match(page, /setSelectedWardMap\(ward\.id\)/);
  assert.match(page, /role="tablist" aria-label="SAMPLE 병동 지도 선택"/);
  assert.match(page, /className="ward-map-canvas"/);
  assert.match(page, /onClick=\{\(\) => onTab\("emr"\)\}/);
  assert.match(css, /\.ward-map-canvas\s*\{/);
  assert.match(css, /\.ward-map-room\s*\{/);
  assert.match(css, /@media \(max-width:760px\)\s*\{[\s\S]*\.ward-map-room-grid\s*\{[^}]*grid-template-columns:repeat\(2/);
});
