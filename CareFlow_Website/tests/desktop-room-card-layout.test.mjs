import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("desktop room cards keep related status details on one row", () => {
  const contract = css.slice(css.lastIndexOf("/* Desktop room status cards"));
  assert.match(contract, /@media \(min-width:761px\)/);
  assert.match(contract, /display:grid/);
  assert.match(contract, /grid-template-columns:31px minmax\(0,1fr\) auto/);
  assert.match(contract, /\.zone-card-detail \{[\s\S]*display:flex/);
  assert.match(contract, /\.zone-card-detail span \{[\s\S]*white-space:nowrap/);
  assert.match(contract, /\.zone-card > \.state \{[\s\S]*position:static/);
});
