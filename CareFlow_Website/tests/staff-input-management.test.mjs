import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const page = fs.readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("SAMPLE data input exposes doctor and nurse records", () => {
  assert.match(page, /\| "staff"/);
  assert.match(page, /staff=\{allStore\.staff\}/);
  assert.match(page, /staff: "의사·간호사"/);
  assert.match(page, /from\("staff"\)\.insert/);
  assert.match(page, /role: value\("role"\) \|\| "간호사"/);
  assert.match(page, /option value="의사">의사/);
  assert.match(page, /option value="간호사">간호사/);
});

test("staff records support editing and automatic name ordering", () => {
  assert.match(page, /function StaffManagement/);
  assert.match(page, /from\("staff"\)\s*\.update\(/);
  assert.doesNotMatch(page, /SAMPLE 의료진 순서 저장|display_order/);
  assert.match(page, /onSaved\(\);/);
  const backend = fs.readFileSync(new URL("../careflow-backend/src/fall-events.js", import.meta.url), "utf8");
  assert.match(backend, /ORDER BY name,id/);
  assert.match(backend, /ORDER BY ward,room,bed,name,id/);
});

test("staff management stays usable on narrow screens", () => {
  assert.match(css, /\.staff-manager-row \{[\s\S]*?grid-template-columns:1fr;/);
  assert.match(css, /\.staff-edit-form \{ grid-template-columns:1fr; \}/);
  assert.match(css, /\.staff-edit-form \.primary-button \{ width:100%; \}/);
});
