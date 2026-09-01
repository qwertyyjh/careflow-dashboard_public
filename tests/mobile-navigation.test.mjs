import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);
const menuCssPath = new URL("../app/menu-layout.css", import.meta.url);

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
  assert.match(css, /\.app\.app \{ display:block !important;[\s\S]*padding-bottom:calc\(74px \+ env\(safe-area-inset-bottom\)/);
  assert.match(css, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\) !important/);
  assert.match(css, /\.mobile-bottom-nav:has\(> button:nth-child\(6\)\)/);
});

test("mobile top actions put search before AI and keep theme on the right", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /body \.app\.app > header\.html-header > \.html-actions > \.search,[\s\S]*display:none !important/);
  assert.match(css, /body \.app\.app > header\.html-header > \.html-actions \.mobile-search-toggle[\s\S]*display:grid !important/);
  assert.match(css, /body \.app\.app > header\.html-header > \.html-actions \.ai-header-button[\s\S]*display:grid !important/);
  assert.match(css, /body \.app\.app > header\.html-header > \.html-actions \.theme-toggle[\s\S]*display:grid !important/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) 126px !important/);
  assert.match(css, /grid-template-rows:58px 42px 36px !important/);
  assert.match(css, /grid-template-columns:repeat\(3,38px\) !important/);
  assert.match(css, /grid-column:1 \/ -1 !important/);
  assert.match(css, /:has\(\.search\.mobile-search-open\)/);
});

test("mobile reference header exposes six tabs and the mode banner", async () => {
  const page = await readFile(pagePath, "utf8");
  const css = await readFile(cssPath, "utf8");
  assert.match(page, /className="mobile-reference-nav"/);
  for (const label of ["Main", "Overview", "Floor Map", "Patients", "Nurses", "Input"]) {
    assert.match(page, new RegExp(`label: "${label}"`));
  }
  assert.match(page, /className="mobile-mode-banner"/);
  assert.match(css, /\.mobile-reference-nav, \.mobile-mode-banner \{ display:none; \}/);
  assert.match(css, /\.mobile-reference-nav \{ grid-column:1 \/ -1 !important; grid-row:2 !important;/);
});

test("mobile header keeps all controls in one row and uses a clean drawer", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.mobile-brand-row \{\s*display:contents !important;/);
  assert.match(css, /\.html-actions \{\s*display:contents !important;/);
  assert.match(css, /\.app\.app\.menu-open > header\.html-header \{[\s\S]*background:var\(--panel\) !important/);
  assert.match(css, /\.app\.app\.menu-open \.html-sidebar\.mobile-open \{[\s\S]*top:58px !important/);
});

test("mobile bottom navigation stacks icon above label", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.mobile-bottom-nav > button \{[\s\S]*flex-direction:column !important/);
  assert.match(css, /\.mobile-bottom-nav-icon \{[\s\S]*place-items:center !important/);
});

test("mobile bottom navigation enlarges icons while reducing labels to roughly 70 percent", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(menuCss, /mobile-bottom-nav > button > \.mobile-bottom-nav-icon \{[\s\S]*width:\s*28px\s*!important/);
  assert.match(menuCss, /mobile-bottom-nav-icon > \.icon \{[\s\S]*font-size:\s*28px\s*!important/);
  assert.match(menuCss, /span:not\(\.mobile-bottom-nav-icon\) \{[\s\S]*font-size:\s*11px\s*!important/);
});

test("mobile iOS control treatment is isolated from the desktop dashboard", async () => {
  const page = await readFile(pagePath, "utf8");
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(page, /if \(n === "patient"\)/);
  assert.doesNotMatch(page, /patient:\s*"infusion"/);
  assert.match(page, /className="icon icon-patient"[\s\S]*?<svg viewBox="0 0 24 24"/);
  assert.match(menuCss, /iOS-inspired mobile control system/);
  assert.match(menuCss, /@media \(max-width: 1100px\)[\s\S]*backdrop-filter:\s*blur\(18px\) saturate\(135%\)/);
  assert.match(menuCss, /mobile-bottom-nav > button > \.mobile-bottom-nav-icon \{[\s\S]*width:\s*42px\s*!important/);
  assert.match(menuCss, /icon-patient svg \{[\s\S]*stroke-width:\s*1\.8/);
  assert.match(menuCss, /auth-logout-button \{[\s\S]*background:\s*rgba\(196, 71, 64, \.24\)/);
});

test("mobile header actions match Edge AI size and keep deliberate gaps", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(menuCss, /Mobile control regression contract/);
  assert.match(menuCss, /mobile-device-button,[\s\S]*mobile-search-toggle,[\s\S]*ai-header-button,[\s\S]*theme-toggle[\s\S]*width:\s*38px\s*!important/);
  assert.match(menuCss, /mobile-search-toggle,[\s\S]*ai-header-button\s*\{[\s\S]*margin-right:\s*6px\s*!important/);
});

test("late-loaded menu stylesheet cannot restore the retired two-row mobile header", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.doesNotMatch(menuCss, /\.html-header\.html-header \{[\s\S]*flex-direction: column !important/);
  assert.doesNotMatch(menuCss, /\.html-actions \{[\s\S]*grid-template-columns: minmax\(0, 1fr\) 40px 40px !important/);
  assert.doesNotMatch(menuCss, /\.html-sidebar \{[\s\S]*top: var\(--careflow-header-height, 106px\) !important/);
});

test("mobile search replaces the tab and mode rows instead of covering the control row", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(menuCss, /header\.html-header\.mobile-search-open[\s\S]*height:\s*126px\s*!important/);
  assert.match(menuCss, /mobile-search-open(?:\.mobile-search-open)?\s*>\s*\.mobile-reference-nav,[\s\S]*display:\s*none\s*!important/);
  assert.match(menuCss, /search\.mobile-search-open\s*\{[^}]*top:\s*58px\s*!important/);
  assert.match(menuCss, /search\.mobile-search-open\s*\{[^}]*height:\s*44px\s*!important/);
});

test("compact mobile header keeps equal brand breathing room without grey tab dividers", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(menuCss, /header\.html-header[\s\S]*height:\s*126px\s*!important/);
  assert.match(menuCss, /mobile-reference-nav\s*\{[\s\S]*height:\s*36px\s*!important/);
  assert.match(menuCss, /mobile-reference-nav\s*\{[\s\S]*margin-top:\s*7px\s*!important/);
  assert.match(menuCss, /mobile-reference-nav\s*\{[\s\S]*border-top:\s*0\s*!important/);
  assert.match(menuCss, /mobile-reference-nav\s*\{[\s\S]*border-bottom:\s*0\s*!important/);
  assert.match(menuCss, /mobile-mode-banner\s*\{[\s\S]*height:\s*32px\s*!important/);
});

test("mobile drawer cannot leave the desktop navigation as a viewport-wide green bar", async () => {
  const menuCss = await readFile(menuCssPath, "utf8");
  assert.match(menuCss, /header\.html-header\.html-header\s*>\s*\.html-nav\.html-nav,[\s\S]*display:\s*none\s*!important/);
  assert.match(menuCss, /header\.html-header\.html-header\s*>\s*\.html-nav\.html-nav,[\s\S]*width:\s*0\s*!important/);
  assert.match(menuCss, /header\.html-header\.html-header\s*>\s*\.html-nav\.html-nav,[\s\S]*border:\s*0\s*!important/);
});
