import fs from "node:fs";

const read = (path) => fs.readFileSync(path, "utf8");
const version = read("VERSION.md");
const match = version.match(/\| 릴리스 버전 \| (v[0-9.]+) \|[\s\S]*?\| 빌드 번호 \| ([0-9]+) \|/);

if (!match) throw new Error("VERSION.md에서 릴리스 버전과 빌드 번호를 찾지 못했습니다.");

const release = match[1];
const build = match[2];
const notePath = "releases/" + release + "-build-" + build + ".md";
const archivePath = version.match(/\| 직전 복제본 아카이브 \| ([^|]+) \|/)?.[1].trim();

for (const path of ["index.html", "README.md", notePath, archivePath]) {
  if (!fs.existsSync(path)) throw new Error("필수 릴리스 파일이 없습니다: " + path);
}

const source = read("index.html");
const prohibited = [/fetch\s*\(/i, /XMLHttpRequest/i, /WebSocket/i, /service[_-]?role/i, /process\.env/i, /auth\.openai/i];
const found = prohibited.filter((pattern) => pattern.test(source));
if (found.length) throw new Error("정적 복제본 금지 항목을 발견했습니다: " + found.map(String).join(", "));

console.log("release verification passed: " + release + " build " + build);
