import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssPath = new URL("../app/globals.css", import.meta.url);

test("sidebar quick-action icons use one shared scale and a separate logout scale", async () => {
  const css = await readFile(cssPath, "utf8");
  const marker = "/* Sidebar menu icon scale: one visual size for quick actions, with a quieter logout glyph. */";
  const start = css.lastIndexOf(marker);
  assert.notEqual(start, -1, "expected the final sidebar icon sizing contract");
  const contract = css.slice(start);

  assert.match(contract, /circle-btn:not\(\.auth-logout-button\)[^{]*\{[^}]*font-size:24px !important/);
  assert.match(contract, /circle-btn:not\(\.auth-logout-button\) > \.icon\s*\{[^}]*width:1em !important[^}]*height:1em !important/);
  assert.match(contract, /icon-table\s*\{[^}]*transform:scale\(1\.22\) !important/);
  assert.match(contract, /auth-logout-button \.logout-glyph\s*\{[^}]*font-size:20px !important/);
});
