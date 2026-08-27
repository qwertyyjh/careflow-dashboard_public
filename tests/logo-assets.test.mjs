import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const assets = [
  { url: new URL("../public/brand/careflow-logo-light.png", import.meta.url), width: 1200, height: 480 },
  { url: new URL("../public/brand/careflow-logo-dark.png", import.meta.url), width: 1200, height: 480 },
  { url: new URL("../public/brand/careflow-mark-light.png", import.meta.url), width: 1024, height: 1024 },
  { url: new URL("../public/brand/careflow-mark-dark.png", import.meta.url), width: 1024, height: 1024 },
];

test("ships compact transparent light and dark CareFlow lockup and mark PNGs", async () => {
  for (const asset of assets) {
    const bytes = await readFile(asset.url);
    const metadata = await stat(asset.url);
    assert.deepEqual(Array.from(bytes.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(bytes.readUInt32BE(16), asset.width);
    assert.equal(bytes.readUInt32BE(20), asset.height);
    assert.equal(bytes[24], 8, "PNG must use 8-bit channels");
    assert.equal(bytes[25], 6, "PNG must preserve an RGBA transparent background");
    assert.ok(metadata.size < 100 * 1024, `${asset.url.pathname} is ${metadata.size} bytes`);
  }
});
