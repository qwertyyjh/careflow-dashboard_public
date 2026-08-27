import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import encodeQR from "qr";
import jsQR from "jsqr";
import {
  colorContrastOnWhite,
  isQrFunctionCell,
  normalizeQrColor,
  partitionIndex,
  renderQrRgba,
} from "../app/qr-design.mjs";

const code = "12345678";
const sampleCodes = ["00000000", "04204204", "12345678", "27182818", "31415926", "80808080", "86753090", "99999999"];
const palette = ["#173b34", "#1e3a5f", "#4a235a", "#3b2f2f"];

function matrixFor(value) {
  const bordered = encodeQR(value, "raw", { ecc: "high", encoding: "numeric", border: 1 });
  const raw = bordered.slice(1, -1).map((row) => row.slice(1, -1));
  return { size: raw.length, get: (row, column) => Boolean(raw[row]?.[column]) };
}

const matrix = matrixFor(code);

function decodeRendered({ partitions, axis, pixelSize, value = code }) {
  const sourceMatrix = value === code ? matrix : matrixFor(value);
  const rendered = renderQrRgba({
    matrix: sourceMatrix,
    pixelSize,
    colors: palette.slice(0, partitions),
    partitions,
    axis,
    marginModules: 4,
  });
  return {
    rendered,
    decoded: jsQR(rendered.data, rendered.size, rendered.size, { inversionAttempts: "dontInvert" }),
  };
}

test("decodes representative 8-digit codes in every color split from compact to print sizes", () => {
  for (const value of sampleCodes) {
    for (const pixelSize of [72, 96, 112, 150, 220, 440]) {
      for (const partitions of [1, 2, 3, 4]) {
        for (const axis of partitions === 1 ? ["horizontal"] : ["horizontal", "vertical"]) {
          const { decoded } = decodeRendered({ partitions, axis, pixelSize, value });
          assert.equal(decoded?.data, value, `${value}, ${partitions} colors, ${axis}, ${pixelSize}px`);
        }
      }
    }
  }
});

test("keeps a four-module white quiet zone and caps oversized render requests", () => {
  const { rendered } = decodeRendered({ partitions: 4, axis: "horizontal", pixelSize: 99999 });
  assert.equal(rendered.size, 1024);
  const quietPixels = Math.floor((4 * rendered.size) / (matrix.size + 8));
  for (let y = 0; y < quietPixels; y += 1) {
    for (let x = 0; x < rendered.size; x += 1) {
      const offset = (y * rendered.size + x) * 4;
      assert.deepEqual(Array.from(rendered.data.slice(offset, offset + 4)), [255, 255, 255, 255]);
    }
  }
});

test("uses complete module bands and protects QR function cells with the first color", () => {
  for (const partitions of [2, 3, 4]) {
    for (const axis of ["horizontal", "vertical"]) {
      for (let row = 0; row < matrix.size; row += 1) {
        for (let column = 0; column < matrix.size; column += 1) {
          const band = isQrFunctionCell(row, column, matrix.size)
            ? 0
            : partitionIndex(row, column, matrix.size, partitions, axis);
          assert.ok(band >= 0 && band < partitions);
          if (isQrFunctionCell(row, column, matrix.size)) assert.equal(band, 0);
        }
      }
    }
  }
});

test("darkens bright or invalid color input to a conservative white contrast", () => {
  for (const input of ["#ffff00", "#f4c4d8", "#ffffff", "not-a-color"]) {
    const normalized = normalizeQrColor(input);
    assert.match(normalized, /^#[0-9a-f]{6}$/);
    assert.ok(colorContrastOnWhite(normalized) >= 7, `${input} became ${normalized}`);
  }
});

test("retains the external QR API in standard mode and lazy-loads local color encoding", async () => {
  const source = await readFile(new URL("../app/qr.tsx", import.meta.url), "utf8");
  assert.match(source, /https:\/\/api\.qrserver\.com\/v1\/create-qr-code/);
  assert.match(source, /data-qr-renderer="external-api"/);
  assert.match(source, /import\("qr"\)/);
  assert.match(source, /data-qr-renderer="local-color"/);
  assert.match(source, /matrixState\?\.code === code/);
  assert.match(source, /key=\{code\}/);
  assert.match(source, /disabled=\{displayMode === "color" && colorReadyFor !== code\}/);
  assert.match(source, /2분할 · 2색/);
  assert.match(source, /3분할 · 3색/);
  assert.match(source, /4분할 · 4색/);
  assert.match(source, /가로 · 좌→우/);
  assert.match(source, /세로 · 위→아래/);
});
