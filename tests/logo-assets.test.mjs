import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const assets = [
  new URL("../public/brand/careflow-logo-light.png", import.meta.url),
  new URL("../public/brand/careflow-logo-dark.png", import.meta.url),
];

test("ships compact transparent light and dark CareFlow PNG lockups", async () => {
  for (const asset of assets) {
    const bytes = await readFile(asset);
    const metadata = await stat(asset);
    assert.deepEqual(Array.from(bytes.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 480);
    assert.equal(bytes[24], 8, "PNG must use 8-bit channels");
    assert.equal(bytes[25], 6, "PNG must preserve an RGBA transparent background");
    assert.ok(metadata.size < 100 * 1024, `${asset.pathname} is ${metadata.size} bytes`);
  }
});
