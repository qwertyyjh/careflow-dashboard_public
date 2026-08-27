import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssPath = new URL("../app/globals.css", import.meta.url);
const pagePath = new URL("../app/page.tsx", import.meta.url);
const contractMarker = "/* Responsive drawer harness: do not add menu layout rules after this block. */";

async function readContract() {
  const css = await readFile(cssPath, "utf8");
  const markerIndex = css.lastIndexOf(contractMarker);
  assert.notEqual(markerIndex, -1, "responsive drawer contract block must exist");
  assert.equal(css.indexOf(contractMarker, markerIndex + 1), -1, "responsive drawer contract must be unique");
  return css.slice(markerIndex);
}

test("uses an explicit root class for the open-menu state", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /mobileMenuOpen\s*\?\s*" menu-open"\s*:\s*""/);
  assert.match(page, /className=\{`html-header\$\{mobileMenuOpen\s*\?\s*" menu-open"/);
});

test("desktop drawer contract keeps the whole header above a 200px drawer", async () => {
  const css = await readContract();
  assert.match(css, /--careflow-drawer-width:\s*200px/);
  assert.match(css, /--careflow-desktop-header-height:\s*67px/);
  assert.match(css, /\.app\.menu-open\s*>\s*\.html-header[\s\S]*position:\s*fixed\s*!important/);
  assert.match(css, /\.app\.menu-open\s*>\s*\.html-header[\s\S]*z-index:\s*120\s*!important/);
  assert.match(css, /\.app\.menu-open\s+\.html-sidebar[\s\S]*top:\s*var\(--careflow-desktop-header-height\)\s*!important/);
  assert.match(css, /\.app\.menu-open\s+\.mobile-menu-button[\s\S]*display:\s*grid\s*!important/);
});

test("mobile drawer contract preserves the header and bounds every control", async () => {
  const css = await readContract();
  assert.match(css, /--careflow-mobile-header-height:\s*106px/);
  assert.match(css, /\.app\.menu-open\s*>\s*\.html-header[\s\S]*background:\s*var\(--panel\)\s*!important/);
  assert.match(css, /\.app\.menu-open\s+\.html-sidebar[\s\S]*top:\s*var\(--careflow-header-height,\s*var\(--careflow-mobile-header-height\)\)\s*!important/);
  assert.match(css, /\.app\.menu-open\s+\.html-sidebar[\s\S]*width:\s*var\(--careflow-drawer-width\)\s*!important/);
  assert.match(css, /grid-template-columns:\s*repeat\(3,\s*42px\)\s*!important/);
  assert.match(css, /grid-template-rows:\s*42px\s+42px\s+22px\s*!important/);
  assert.match(css, /sidebar-control-actions\s*>\s*:nth-child\(5\)[\s\S]*grid-row:\s*2\s*!important/);
  assert.match(css, /sidebar-control-actions\s*>\s*:nth-child\(6\)[\s\S]*grid-row:\s*2\s*!important/);
  assert.match(css, /sidebar-account-button[\s\S]*white-space:\s*nowrap\s*!important/);
});
