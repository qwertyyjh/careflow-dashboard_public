import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the CareFlow authentication shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /CareFlow/);
  assert.match(html, /Google Identity Platform 설정값을 확인해 주세요|Google Identity Platform 인증 상태를 확인하는 중입니다|CareFlow에 로그인/);
  assert.match(html, /auth-shell/);
});

test("contains the requested interactive feature markers", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /setDark/);
  assert.match(page, /setCameraVisible\(\(visible\) => !visible\)/);
  assert.match(page, /setTab/);
  assert.match(page, /InputPanel/);
  assert.match(page, /DataPanel/);
  assert.match(page, /SAMPLE 201/);
  assert.match(page, /4인실 3개 · 6인실 2개 · 총 24병상/);
  assert.match(page, /data_origin", "SAMPLE/);
  assert.match(page, /acknowledged_at/);
  assert.match(page, /identityAuth/);
  assert.match(page, /signInWithPopup/);
  assert.match(page, /firebaseAuthErrorLabels/);
  assert.match(page, /auth\/email-already-in-use/);
  assert.match(page, /Firebase Authentication 서버에 연결하지 못했습니다/);
  assert.match(page, /Google Cloud SQL 데이터베이스/);
  assert.doesNotMatch(page, /Supabase DB 오류/);
  assert.match(page, /sendEmailVerification/);
  assert.match(page, /window\.matchMedia\("\(min-width: 1101px\)"\)/);
});
