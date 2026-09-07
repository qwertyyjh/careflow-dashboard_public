import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const cssPath = new URL("../app/globals.css", import.meta.url);

test("quick action buttons expose a clear hover/focus description", async () => {
  const page = await readFile(pagePath, "utf8");
  for (const label of [
    "SAMPLE 환자·간호 데이터 입력",
    "SAMPLE 알람센터",
    "로그아웃",
    "다크 테마로 전환",
  ]) {
    assert.ok(page.includes(label), `missing tooltip label: ${label}`);
  }
  assert.doesNotMatch(page, /SAMPLE AI 보조 패널|SAMPLE AI 열기/);
  assert.match(page, /data-tooltip=\{dark \? "라이트 테마로 전환" : "다크 테마로 전환"\}/);
});

test("tooltip descriptions appear on hover and keyboard focus", async () => {
  const css = await readFile(cssPath, "utf8");
  assert.match(css, /\.sidebar-control-actions \.circle-btn\[data-tooltip\]::after/);
  assert.match(css, /\.sidebar-control-actions \.circle-btn\[data-tooltip\]:hover::after/);
  assert.match(css, /\.sidebar-control-actions \.circle-btn\[data-tooltip\]:focus-visible::after/);
  assert.match(css, /@media \(hover:hover\) and \(pointer:fine\)/);
});

test("camera workspace exposes webcam and keeps patient tab selection interactive", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /\["SAMPLE 영상", "웹캠", "스마트폰 카메라", "Aqara 카메라", "Jetson Nano"\]/);
  assert.match(page, /navigator\.mediaDevices\?\.getUserMedia/);
  assert.match(page, /kind=\{dataKind\} setKind=\{setDataKind\}/);
});
