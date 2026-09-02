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

test("staff records support editing and persistent display ordering", () => {
  assert.match(page, /function StaffManagement/);
  assert.match(page, /from\("staff"\)\s*\.update\(/);
  assert.match(page, /display_order: index \+ 1/);
  assert.match(page, /SAMPLE 의료진 순서 저장/);
  assert.match(page, /onSaved\(\);/);
  assert.match(page, /select\("id,display_name,role,active,data_origin,display_order"\)/);
  assert.match(page, /order\("display_order", \{ ascending: true \}\)/);
});

test("staff management stays usable on narrow screens", () => {
  assert.match(css, /\.staff-manager-row \{[\s\S]*?grid-template-columns:1fr;/);
  assert.match(css, /\.staff-edit-form \{ grid-template-columns:1fr; \}/);
  assert.match(css, /\.staff-edit-form \.primary-button \{ width:100%; \}/);
});
