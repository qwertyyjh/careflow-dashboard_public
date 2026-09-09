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

test("keeps the initial dashboard within 300 KiB and loads camera AI only on demand", async () => {
  const files = await collectFiles(clientRoot);
  const JavaScript = files.filter((file) => file.pathname.endsWith(".js"));
  const styleSheets = files.filter((file) => file.pathname.endsWith(".css"));
  const pageBundles = JavaScript.filter((file) => /\/page-[^/]+\.js$/.test(file.pathname));
  const qrBundles = JavaScript.filter((file) => /\/qr-[^/]+\.js$/.test(file.pathname));

  assert.ok(pageBundles.length > 0, "expected a built dashboard page bundle");
  assert.ok(qrBundles.length > 0, "the color QR encoder must remain a separate lazy chunk");

  const pageBytes = await Promise.all(pageBundles.map(gzipBytes));
  const qrBytes = await Promise.all(qrBundles.map(gzipBytes));
  const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', clientRoot), 'utf8'));
  const walk = (roots) => {
    const seen = new Set();
    const visit = key => {
      assert.ok(manifest[key], `missing build dependency ${key}`);
      if (seen.has(key)) return;
      seen.add(key);
      for (const imported of manifest[key].imports ?? []) visit(imported);
    };
    roots.forEach(visit);
    return seen;
  };
  const initial = walk(['app/page.tsx', ...Object.keys(manifest).filter(k => manifest[k].isEntry)]);
  const ai = Object.keys(manifest).filter(k => /tensorflow/.test(k));
  const hls = Object.keys(manifest).filter(k => /hls\.js/.test(k));
  assert.ok(ai.length >= 2, 'expected separate optional camera AI libraries');
  assert.equal(hls.length, 0, 'removed Aqara player must not ship an HLS chunk');
  for (const key of [...ai, ...hls]) assert.ok(!initial.has(key), `${key} must not load at startup`);
  const size = async keys => (await Promise.all([...keys].map(k => gzipBytes(new URL(manifest[k].file, clientRoot))))).reduce((a,b) => a+b, 0);
  const initialBytes = await size(initial);
  assert.ok(initialBytes <= 300 * 1024, `initial JavaScript is ${initialBytes} gzip bytes`);
  assert.ok(await size(walk(ai)) <= 220 * 1024, 'optional pose inference exceeds 220 KiB');
  assert.ok(await size(walk(hls)) <= 160 * 1024, 'optional HLS exceeds 160 KiB');
  const totalJavaScriptBytes = (await Promise.all(JavaScript.map(gzipBytes))).reduce((sum, value) => sum + value, 0);
  const totalCssBytes = (await Promise.all(styleSheets.map(gzipBytes))).reduce((sum, value) => sum + value, 0);

  assert.ok(Math.max(...pageBytes) <= 160 * 1024, `dashboard page is ${Math.max(...pageBytes)} gzip bytes`);
  assert.ok(Math.max(...qrBytes) <= 35 * 1024, `lazy QR encoder is ${Math.max(...qrBytes)} gzip bytes`);
  assert.ok(totalJavaScriptBytes <= 680 * 1024, `client JavaScript is ${totalJavaScriptBytes} gzip bytes`);
  assert.ok(totalCssBytes <= 45 * 1024, `client CSS is ${totalCssBytes} gzip bytes`);
});
