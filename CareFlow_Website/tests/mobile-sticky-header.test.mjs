import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("mobile header stays fixed while the mode banner is hidden", () => {
  const contract = css.slice(css.lastIndexOf("/* Final mobile scroll contract"));
  assert.match(contract, /position:fixed !important/);
  assert.match(contract, /height:100px !important/);
  assert.match(contract, /padding-top:100px !important/);
  assert.match(contract, /\.mobile-mode-banner,[\s\S]*display:none !important/);
  assert.match(contract, /:has\(\.search\.mobile-search-open\)[\s\S]*height:142px !important/);
});
