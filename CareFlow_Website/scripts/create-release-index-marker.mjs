import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [version, buildNumber] = process.argv.slice(2);

if (!version || !/^[A-Za-z0-9._-]+$/.test(version)) {
  throw new Error("Usage: npm run release:marker -- vYYYY.MM.DD-name [build-number]");
}

if (buildNumber && !/^\d+$/.test(buildNumber)) {
  throw new Error("build-number must contain digits only.");
}

const displayName = `index.html (${version}${buildNumber ? ` · build ${buildNumber}` : ""})`;
const archivePath = resolve("docs/releases");
mkdirSync(archivePath, { recursive: true });
const outputPath = resolve(archivePath, `${displayName}.md`);

if (existsSync(outputPath)) {
  throw new Error(`${displayName}.md already exists. Choose a new version or build number.`);
}

writeFileSync(
  outputPath,
  `# ${displayName}\n\n` +
    `GitHub 목록에서 배포 기준을 빠르게 구분하기 위한 버전 표시 파일입니다.\n\n` +
    `- 릴리스 태그: \`${version}\`\n` +
    `- Sites 빌드 번호: ${buildNumber ?? "배포 후 기록"}\n` +
    `- 실제 운영 진입점: \`index.html\` (빌드 과정에서 자동 생성)\n\n` +
    `이 파일은 운영용 \`index.html\`을 대체하지 않으며, 배포 전에 Git 태그와 함께 커밋합니다.\n`,
  "utf8",
);

console.log(outputPath);
