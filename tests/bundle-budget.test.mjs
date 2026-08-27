import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import test from "node:test";

const clientRoot = new URL("../dist/client/", import.meta.url);

async function collectFiles(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
    if (entry.isDirectory()) await collectFiles(url, files);
    else files.push(url);
  }
  return files;
}

async function gzipBytes(file) {
  return gzipSync(await readFile(file), { level: 9 }).byteLength;
}

test("keeps the dashboard and optional QR encoder within a light cross-device bundle budget", async () => {
  const files = await collectFiles(clientRoot);
  const JavaScript = files.filter((file) => file.pathname.endsWith(".js"));
  const styleSheets = files.filter((file) => file.pathname.endsWith(".css"));
  const pageBundles = JavaScript.filter((file) => /\/page-[^/]+\.js$/.test(file.pathname));
  const qrBundles = JavaScript.filter((file) => /\/qr-[^/]+\.js$/.test(file.pathname));

  assert.ok(pageBundles.length > 0, "expected a built dashboard page bundle");
  assert.ok(qrBundles.length > 0, "the color QR encoder must remain a separate lazy chunk");

  const pageBytes = await Promise.all(pageBundles.map(gzipBytes));
  const qrBytes = await Promise.all(qrBundles.map(gzipBytes));
  const totalJavaScriptBytes = (await Promise.all(JavaScript.map(gzipBytes))).reduce((sum, value) => sum + value, 0);
  const totalCssBytes = (await Promise.all(styleSheets.map(gzipBytes))).reduce((sum, value) => sum + value, 0);

  assert.ok(Math.max(...pageBytes) <= 160 * 1024, `dashboard page is ${Math.max(...pageBytes)} gzip bytes`);
  assert.ok(Math.max(...qrBytes) <= 35 * 1024, `lazy QR encoder is ${Math.max(...qrBytes)} gzip bytes`);
  assert.ok(totalJavaScriptBytes <= 300 * 1024, `client JavaScript is ${totalJavaScriptBytes} gzip bytes`);
  assert.ok(totalCssBytes <= 45 * 1024, `client CSS is ${totalCssBytes} gzip bytes`);
});
