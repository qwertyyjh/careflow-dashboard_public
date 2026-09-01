import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/menu-layout.css", import.meta.url);

test("Edge AI status trigger owns an accessible, independently closable popover", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /mobile-device-button[\s\S]*?onClick=\{\(\) => setDevice\(\(open\) => !open\)\}/);
  assert.match(page, /aria-controls="edge-ai-status-popover"/);
  assert.match(page, /id="edge-ai-status-popover"[\s\S]*?role="dialog"[\s\S]*?aria-label="SAMPLE Edge AI 상태"/);
  assert.match(page, /popover-close[\s\S]*?setDevice\(false\)/);
});

test("final responsive CSS anchors the Edge AI card to its trigger instead of the viewport bottom", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /header\.html-header\.html-header\s+\.device-wrap\s*\{[^}]*position:\s*relative\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.device-popover\s*\{[^}]*position:\s*absolute\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.device-popover\s*\{[^}]*right:\s*0\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.device-popover\s*\{[^}]*max-width:\s*calc\(100vw\s*-\s*28px\)\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.device-popover\s*\{[^}]*top:\s*calc\(100%\s*\+\s*10px\)\s*!important/);
});

test("mobile Edge AI status sheet stays inside the viewport below the control row", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /The status sheet belongs in the first content band/);
  assert.match(css, /@media \(max-width: 1100px\)[\s\S]*device-popover\s*\{[^}]*position:\s*fixed\s*!important/);
  assert.match(css, /device-popover\s*\{[^}]*top:\s*58px\s*!important/);
  assert.match(css, /device-popover\s*\{[^}]*left:\s*8px\s*!important/);
  assert.match(css, /device-popover\s*\{[^}]*width:\s*min\(300px, calc\(100vw - 16px\)\)\s*!important/);
  assert.match(css, /device-popover\s*\{[^}]*max-height:\s*calc\(100dvh - 74px\)\s*!important/);
});

test("mobile controls retain circular geometry and centered logout glyph", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /sidebar-control-actions\s+\.auth-logout-button\s*\{[^}]*position:\s*relative\s*!important/);
  assert.match(css, /auth-logout-button\s+\.logout-glyph\s*\{[^}]*inset:\s*0\s*!important/);
  assert.match(css, /auth-logout-button\s+\.logout-glyph\s*\{[^}]*transform:\s*none\s*!important/);
  assert.match(css, /device-popover\s+\.popover-close\s*\{[^}]*inline-size:\s*28px\s*!important/);
  assert.match(css, /device-popover\s+\.popover-close\s*\{[^}]*block-size:\s*28px\s*!important/);
  assert.match(css, /device-popover\s+\.popover-close\s*\{[^}]*border-radius:\s*50%\s*!important/);
  assert.match(css, /device-popover\s+\.popover-close\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1\s*!important/);
});
