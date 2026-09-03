import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssPath = new URL("../app/menu-layout.css", import.meta.url);
const globalsPath = new URL("../app/globals.css", import.meta.url);
const pagePath = new URL("../app/page.tsx", import.meta.url);

async function readContract() {
  const css = await readFile(cssPath, "utf8");
  assert.doesNotMatch(css, /:has\(/, "the final layout contract must not depend on :has()");
  return css;
}

async function readMobileContract() {
  const css = await readFile(globalsPath, "utf8");
  const marker = "/* Mobile visual contract v2: one control row, clean drawer, stacked bottom tabs. */";
  const start = css.lastIndexOf(marker);
  assert.notEqual(start, -1, "expected the final mobile visual contract");
  return css.slice(start);
}

test("uses an explicit root class for the open-menu state", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /mobileMenuOpen\s*\?\s*" menu-open"\s*:\s*""/);
  assert.match(page, /className=\{`html-header\$\{mobileMenuOpen\s*\?\s*" menu-open"/);
});

test("every sidebar navigation item preserves the desktop drawer", async () => {
  const page = await readFile(pagePath, "utf8");
  const goBlock = page.match(/const go = \(next: Tab,[\s\S]*?const toggleSidebar/);
  const topNavigation = page.match(/<nav className="sidebar-top-nav"[\s\S]*?<\/nav>/);
  const sidebarNavigation = page.match(/<nav className="sidebar-menu"[\s\S]*?<\/nav>/);
  assert.ok(goBlock, "expected the shared navigation handler");
  assert.ok(topNavigation, "expected the drawer top navigation");
  assert.ok(sidebarNavigation, "expected the drawer sidebar navigation");
  assert.match(goBlock[0], /preserveDesktopDrawer = true/);
  assert.match(goBlock[0], /window\.matchMedia\("\(max-width: 1100px\)"\)\.matches/);
  assert.match(goBlock[0], /if \(shouldCloseDrawer\)[\s\S]*setMobileMenuOpen\(false\)[\s\S]*setSidebarCollapsed\(true\)/);
  assert.match(topNavigation[0], /go\("main", true\)/);
  assert.match(topNavigation[0], /go\("camera", true\)/);
  assert.match(sidebarNavigation[0], /sidebarItems\.map[\s\S]*onClick=\{\(\) => go\(item\.tab\)\}/);
  assert.match(sidebarNavigation[0], /onClick=\{\(\) => go\("admin"\)\}/);
});

test("root container cannot collapse the body into a legacy grid column", async () => {
  const css = await readContract();
  assert.match(css, /body\s+\.app\.app\s*\{[^}]*display:\s*block\s*!important/);
  assert.match(css, /body\s+\.app\.app\s*\{[^}]*width:\s*100%\s*!important/);
  assert.match(css, /\.app\.app\.menu-open\.menu-open[\s\S]*grid-template-columns:\s*none\s*!important/);
});

test("desktop drawer contract keeps the whole header above a compact 190px drawer", async () => {
  const css = await readContract();
  assert.match(css, /--menu-desktop-width:\s*190px/);
  assert.match(css, /--menu-desktop-header-height:\s*67px/);
  assert.match(css, /\.app\.menu-open\.menu-open\s*>\s*\.html-header\s*\{[^}]*position:\s*fixed\s*!important/);
  assert.match(css, /\.app\.menu-open\.menu-open\s*>\s*\.html-header\s*\{[^}]*z-index:\s*120\s*!important/);
  assert.match(css, /\.app\.menu-open[\s\S]+\.html-sidebar[\s\S]*top:\s*var\(--menu-desktop-header-height\)\s*!important/);
  assert.match(css, /\.app\.menu-open[\s\S]+\.content[\s\S]*grid-column:\s*2\s*!important/);
  assert.match(css, /\.app\.menu-open\.menu-open\s+\.mobile-menu-button[\s\S]*display:\s*grid\s*!important/);
  assert.match(css, /\.mobile-menu-button,[\s\S]*\.mobile-device-button\s*\{[^}]*width:\s*38px\s*!important/);
  assert.match(css, /\.mobile-menu-button,[\s\S]*\.mobile-device-button\s*\{[^}]*height:\s*38px\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.mobile-menu-button\s*\{[^}]*width:\s*40px\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.mobile-menu-button\s*\{[^}]*font-size:\s*20px\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.mobile-device-button\s*\{[^}]*width:\s*40px\s*!important/);
  assert.match(css, /header\.html-header\.html-header\s+\.mobile-device-button\s*\{[^}]*font-size:\s*16px\s*!important/);
});

test("desktop drawer keeps account and footer copy inside the narrower rail", async () => {
  const css = await readContract();
  assert.match(css, /sidebar-control-actions\s+\.sidebar-account-button\s*\{[^}]*width:\s*100%\s*!important/);
  assert.match(css, /sidebar-control-actions\s+\.sidebar-account-button\s*\{[^}]*font-size:\s*10px\s*!important/);
  assert.match(css, /sidebar-footer\s+\.sample-mode\s*\{[^}]*font-size:\s*9px\s*!important/);
  assert.match(css, /sidebar-footer\s+\.sample-mode\s*\{[^}]*justify-content:\s*center\s*!important/);
  assert.match(css, /sidebar-footer\s+\.sample-mode\s*\{[^}]*text-align:\s*center\s*!important/);
  assert.match(css, /sidebar-footer\s+p\s*\{[^}]*font-size:\s*7px\s*!important/);
  assert.match(css, /sidebar-footer\s+p\s*\{[^}]*text-align:\s*center\s*!important/);
});

test("patient focus data uses two wide rows and reserves the final full row for handoff", async () => {
  const css = await readContract();
  const page = await readFile(pagePath, "utf8");
  assert.match(css, /\.patient-focus-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)\s*!important/);
  assert.match(css, /\.patient-focus-grid div:last-child\s*\{\s*grid-column:\s*1\s*\/\s*-1\s*!important/);
  assert.match(css, /\.patient-focus-grid b\s*\{[^}]*overflow-wrap:\s*anywhere\s*!important/);
  const patientFocus = page.match(/<div className="patient-focus-grid">[\s\S]*?<\/div>\n\s{6}\{qrToken/);
  assert.ok(patientFocus, "expected the patient focus grid");
  assert.match(patientFocus[0], /알림·조치 이력[\s\S]*인수인계/);
});

test("patient metric values keep Korean status phrases from splitting by character", async () => {
  const css = await readContract();
  assert.match(css, /\.patient-values b\s*\{[^}]*font-size:\s*14px\s*!important/);
  assert.match(css, /\.patient-values b\s*\{[^}]*overflow-wrap:\s*normal\s*!important/);
  assert.match(css, /\.patient-values b\s*\{[^}]*word-break:\s*keep-all\s*!important/);
});

test("mobile header keeps all six requested controls on one row", async () => {
  const css = await readMobileContract();
  assert.match(css, /@media \(max-width:1100px\)/);
  assert.match(css, /header\.html-header[\s\S]*display:flex\s*!important[\s\S]*flex-wrap:wrap\s*!important[\s\S]*height:136px\s*!important/);
  assert.match(css, /\.mobile-brand-row\s*\{\s*display:contents\s*!important/);
  assert.match(css, /\.mobile-brand-row\s*>\s*\.device-wrap\s*\{[^}]*display:grid\s*!important/);
  assert.match(css, /\.mobile-search-toggle,[\s\S]*\.ai-header-button,[\s\S]*\.theme-toggle\s*\{[^}]*display:grid\s*!important/);
  assert.match(css, /\.mobile-reference-nav\s*\{[^}]*height:42px\s*!important/);
  assert.match(css, /\.mobile-mode-banner\s*\{[^}]*height:36px\s*!important/);
});

test("mobile drawer begins below the control row without a green masthead", async () => {
  const css = await readMobileContract();
  assert.match(css, /\.html-sidebar\.mobile-open\s*\{[^}]*top:58px\s*!important/);
  assert.match(css, /\.html-sidebar\.mobile-open\s*\{[^}]*width:230px\s*!important/);
  assert.match(css, /\.html-sidebar\.mobile-open\s*>\s*\.sidebar-brand-row\s*\{\s*display:none\s*!important/);
  assert.doesNotMatch(await readContract(), /@media\s*\(max-width:\s*760px\)/);
  assert.match(await readContract(), /@media\s*\(min-width:\s*1101px\)/);
});

test("logo color follows theme instead of drawer state", async () => {
  const css = await readContract();
  assert.match(css, /--careflow-logo-light:\s*#e7f5ef/);
  assert.match(css, /--careflow-logo-dark:\s*#232938/);
  assert.match(css, /\.app\.app:not\(\.dark\)\s+\.brand-mark\s*\{[^}]*background:\s*var\(--careflow-logo-light\)\s*!important/);
  assert.match(css, /\.app\.app\.dark\s+\.brand-mark\s*\{[^}]*background:\s*var\(--careflow-logo-dark\)\s*!important/);
});

test("logo shell stays front-facing while its three bars lean upward-right", async () => {
  const css = await readContract();
  assert.match(css, /body\s+\.app\.app\s+\.brand-mark\s*\{[^}]*transform:\s*none\s*!important/);
  assert.match(css, /body\s+\.app\.app\s+\.brand-mark\s*>\s*i\s*\{[^}]*transform:\s*rotate\(12deg\)\s*!important/);
  assert.match(css, /\.brand-mark\s*>\s*i:nth-child\(2\)\s*\{[^}]*height:\s*66%\s*!important/);
  assert.match(css, /\.brand-mark\s*>\s*i:nth-child\(3\)\s*\{[^}]*height:\s*38%\s*!important/);
});

test("mobile brand stays compact beside the header actions", async () => {
  const css = await readMobileContract();
  assert.match(css, /\.mobile-brand-row\s*>\s*\.brand\s*\{[^}]*flex:1 1 auto\s*!important/);
  assert.match(css, /\.mobile-brand-row\s*>\s*\.brand b\s*\{[^}]*font-size:20px\s*!important/);
  assert.match(css, /\.mobile-brand-row\s*>\s*\.brand small\s*\{[^}]*font-size:9px\s*!important/);
});

test("AI removal keeps the mobile drawer controls mapped by role", async () => {
  const page = await readFile(pagePath, "utf8");
  const css = await readMobileContract();
  assert.match(page, /className="circle-btn sidebar-input-button"/);
  assert.match(css, /AI removal drawer repair/);
  assert.match(css, /Specificity lock for the open drawer/);
  assert.match(css, /sidebar-input-button\s*\{[^}]*grid-column:1\s*!important;[^}]*grid-row:1\s*!important/);
  assert.match(css, /bell-button\s*\{[^}]*grid-column:2\s*!important;[^}]*grid-row:1\s*!important/);
  assert.match(css, /auth-logout-button\s*\{[^}]*grid-column:1\s*!important;[^}]*grid-row:2\s*!important;[^}]*width:42px\s*!important/);
  assert.match(css, /sidebar-account-button\s*\{[^}]*grid-column:1\s*\/\s*-1\s*!important;[^}]*grid-row:3\s*!important/);
  assert.match(css, /height:calc\(100dvh - 58px - 85px - env\(safe-area-inset-bottom\)\)\s*!important/);
});

test("quick actions stay centered in the requested two-by-two order", async () => {
  const css = await readFile(globalsPath, "utf8");
  const marker = "/* Final quick-action contract: four controls are a centered 2x2 grid.";
  const start = css.lastIndexOf(marker);
  assert.notEqual(start, -1, "expected the final quick-action contract");
  const contract = css.slice(start);
  assert.match(contract, /grid-template-areas:\"input bell\" \"logout theme\" \"account account\"\s*!important/);
  assert.match(contract, /sidebar-input-button\s*\{\s*grid-area:input\s*!important/);
  assert.match(contract, /bell-button\s*\{\s*grid-area:bell\s*!important/);
  assert.match(contract, /auth-logout-button\s*\{\s*grid-area:logout\s*!important/);
  assert.match(contract, /theme-toggle\s*\{\s*grid-area:theme\s*!important/);
  assert.match(contract, /sidebar-account-button\s*\{[\s\S]*grid-area:account\s*!important/);
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /aria-label=\"SAMPLE 알람센터\"/);
});

test("bottom navigation stacks each icon above its label", async () => {
  const css = await readMobileContract();
  assert.match(css, /\.mobile-bottom-nav\s*>\s*button\s*\{[^}]*flex-direction:column\s*!important/);
  assert.match(css, /\.mobile-bottom-nav\s*>\s*button\s*>\s*\.mobile-bottom-nav-icon\s*\{[^}]*display:grid\s*!important/);
});

test("closed menu gives the main content the full viewport width", async () => {
  const css = await readContract();
  assert.match(css, /\.app\.sidebar-collapsed[\s\S]+\.app-body[\s\S]*width:\s*100%\s*!important/);
  assert.match(css, /\.app\.sidebar-collapsed[\s\S]+\.content[\s\S]*width:\s*100%\s*!important/);
  assert.match(css, /\.app\.sidebar-collapsed[\s\S]+\.html-sidebar[\s\S]*visibility:\s*hidden\s*!important/);
});

test("drawer tooltips cannot render oversized ghost controls", async () => {
  const css = await readContract();
  assert.match(css, /\[data-tooltip\]::before[\s\S]*display:\s*none\s*!important/);
  assert.match(css, /\[data-tooltip\]::after[\s\S]*content:\s*none\s*!important/);
});
