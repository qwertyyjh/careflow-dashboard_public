import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("patient workspace exposes view-specific ascending and descending sort choices", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /type PatientSortOrder/);
  assert.match(page, /환자 가나다순/);
  assert.match(page, /환자 가나다 역순/);
  assert.match(page, /병실순 \(1호부터\)/);
  assert.match(page, /병실 역순 \(마지막 호부터\)/);
  assert.match(page, /병동순 \(1동부터\)/);
  assert.match(page, /병동 역순 \(마지막 동부터\)/);
  assert.match(page, /id="patient-sort-order"/);
  assert.match(page, /setSortOrder\(event\.target\.value as PatientSortOrder\)/);
});

test("patient workspace sorts Korean names and numeric ward or room values", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /new Intl\.Collator\("ko-KR",\s*\{[\s\S]*numeric: true/);
  assert.match(page, /function comparePatients\(/);
  assert.match(page, /order === "name-asc" \|\| order === "name-desc"/);
  assert.match(page, /order === "room-asc" \|\| order === "room-desc"/);
  assert.match(page, /order === "ward-desc"/);
  assert.match(page, /\[\.\.\.displayPatients\]\.sort\(/);
  assert.match(page, /sortedPatients\.filter\(/);
});

test("patient sort control remains readable on mobile", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.patient-sort-control\s*\{[^}]*display:flex/);
  assert.match(css, /\.patient-sort-control select\s*\{[^}]*min-height:34px/);
  assert.match(css, /@media \(max-width:760px\)[\s\S]*\.patient-sort-control\s*\{[^}]*flex-direction:column/);
  assert.match(css, /\.patient-sort-control select\s*\{[^}]*width:100%/);
});
