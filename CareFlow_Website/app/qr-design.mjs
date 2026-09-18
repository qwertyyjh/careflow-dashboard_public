const DEFAULT_COLOR = "#173b34";
const WHITE = { r: 255, g: 255, b: 255 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hexToRgb(value) {
  const normalized = /^#[0-9a-f]{6}$/i.test(value) ? value.slice(1) : DEFAULT_COLOR.slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  return `#${[r, g, b]
    .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

function relativeLuminance({ r, g, b }) {
  const channels = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function colorContrastOnWhite(value) {
  const foreground = relativeLuminance(hexToRgb(value));
  return (relativeLuminance(WHITE) + 0.05) / (foreground + 0.05);
}

export function normalizeQrColor(value, minimumContrast = 7) {
  let rgb = hexToRgb(value);
  let normalized = rgbToHex(rgb);
  for (let step = 0; step < 24 && colorContrastOnWhite(normalized) < minimumContrast; step += 1) {
    rgb = { r: rgb.r * 0.9, g: rgb.g * 0.9, b: rgb.b * 0.9 };
    normalized = rgbToHex(rgb);
  }
  return normalized;
}

export function partitionIndex(row, column, size, partitions, axis) {
  const count = clamp(Math.trunc(partitions) || 1, 1, 4);
  if (count === 1) return 0;
  const position = axis === "vertical" ? row : column;
  return Math.min(count - 1, Math.floor((position * count) / size));
}

export function isQrFunctionCell(row, column, size) {
  const inside = (top, left, width) => row >= top && row < top + width && column >= left && column < left + width;
  const finderAndFormatArea = inside(0, 0, 9) || inside(0, size - 9, 9) || inside(size - 9, 0, 9);
  const timingPattern = row === 6 || column === 6;
  const fixedDarkModule = row === size - 8 && column === 8;
  return finderAndFormatArea || timingPattern || fixedDarkModule;
}

export function renderQrRgba({
  matrix,
  pixelSize,
  colors,
  partitions = 1,
  axis = "horizontal",
  marginModules = 4,
}) {
  const outputSize = clamp(Math.trunc(pixelSize), 64, 1024);
  const margin = clamp(Math.trunc(marginModules), 4, 12);
  const moduleCount = matrix.size + margin * 2;
  const palette = Array.from({ length: clamp(Math.trunc(partitions) || 1, 1, 4) }, (_, index) =>
    hexToRgb(normalizeQrColor(colors[index] ?? colors[0] ?? DEFAULT_COLOR)),
  );
  const data = new Uint8ClampedArray(outputSize * outputSize * 4);

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = 255;
  }

  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (!matrix.get(row, column)) continue;
      const paletteIndex = isQrFunctionCell(row, column, matrix.size)
        ? 0
        : partitionIndex(row, column, matrix.size, palette.length, axis);
      const color = palette[paletteIndex];
      const xStart = Math.floor(((column + margin) * outputSize) / moduleCount);
      const xEnd = Math.floor(((column + margin + 1) * outputSize) / moduleCount);
      const yStart = Math.floor(((row + margin) * outputSize) / moduleCount);
      const yEnd = Math.floor(((row + margin + 1) * outputSize) / moduleCount);

      for (let y = yStart; y < yEnd; y += 1) {
        for (let x = xStart; x < xEnd; x += 1) {
          const offset = (y * outputSize + x) * 4;
          data[offset] = color.r;
          data[offset + 1] = color.g;
          data[offset + 2] = color.b;
        }
      }
    }
  }

  return { data, size: outputSize };
}
