import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("mobile navigation exposes the four workspaces and admin-only settings", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /className="mobile-bottom-nav"/);
  assert.match(page, /label: "대시보드"/);
  assert.match(page, /label: "환자"/);
  assert.match(page, /label: "입력"/);
  assert.match(page, /label: "알림"/);
  assert.match(page, /label: "관리자", tab: "admin"/);
  assert.match(page, /label: "설정", tab: "settings"/);
  assert.match(page, /\.\.\.\(isAdmin \?/);
});

test("mobile navigation is fixed to the bottom and reserves safe-area space", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.mobile-bottom-nav\s*\{\s*position:fixed/);
  assert.match(css, /padding:7px 8px calc\(7px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /\.app \{ padding-bottom:calc\(76px \+ env\(safe-area-inset-bottom\)\)/);
  assert.ok(css.includes(".mobile-bottom-nav { grid-template-columns:repeat(5,minmax(0,1fr)); }"));
  assert.match(css, /\.mobile-bottom-nav:has\(> button:nth-child\(6\)\)/);
});

test("mobile top actions put search before AI and keep theme on the right", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.html-actions \.search \{ display:none !important; \}/);
  assert.match(css, /\.html-actions \.mobile-search-toggle \{ display:grid !important; grid-column:1; grid-row:1; \}/);
  assert.match(css, /\.html-actions \.ai-header-button \{ display:grid !important; grid-column:2; grid-row:1; \}/);
  assert.match(css, /\.html-actions \.theme-toggle \{ display:grid !important; grid-column:3; grid-row:1; \}/);
  assert.match(css, /\.html-header \{[\s\S]*flex-wrap:wrap !important/);
  assert.match(css, /body \.app\.app > header\.html-header\.html-header > \.html-actions \.search \{ display:none !important; \}/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) auto !important/);
  assert.match(css, /grid-template-columns:repeat\(3,38px\) !important/);
  assert.match(css, /grid-column:1 \/ -1 !important/);
  assert.match(css, /:has\(\.search\.mobile-search-open\)/);
});
