# CareFlow 공동개발 검토본 · 2026-09-09

이 작업 브랜치는 Sites 저장 소스 버전 193을 바탕으로 만든 DB·서버 미연결 검토본입니다. 가상 데이터만 브라우저에 저장합니다. 실제 로그인, 운영 API, 카메라 연결, AI 판정은 실행하지 않습니다.

- 화면: 저장소 루트의 `index.html`
- 수정 가능한 소스: `app/`, `public/`, `scripts/`
- 실행 및 Pull/Push 안내: [README.txt](README.txt)
- 검증 기록: [검토기록.txt](검토기록.txt)
- 원본 전달 ZIP: [archives/CareFlow_공동개발_검토본_20260909.zip](archives/CareFlow_공동개발_검토본_20260909.zip)

Node.js 22.13 이상에서 `npm ci --ignore-scripts` 후 `npm start`로 실행하고 http://127.0.0.1:4173 을 엽니다. 변경 후 `npm run build`, `npm test`, `npm run verify`를 실행합니다.

작업 시작과 Push 전에는 최신 원격 변경을 확인하고 반영하세요. 각자 별도의 `codex/` 브랜치에 Push하고, main 반영은 검토 후 PR로 진행합니다. `.githooks`는 각 컴퓨터에서 별도로 설치해야 합니다. 로컬 검사는 GitHub 서버의 브랜치 보호를 대신하지 않습니다.

이 브랜치에 남아 있는 `VERSION.md`, `RELEASE_PROCESS.md`, `releases/`, `scripts/verify-release.mjs`는 이전 HTML 목업의 기록·검사 도구입니다. 현재 검토본 검사는 `npm run verify`입니다. 이전 문서에 main 직접 Push 지시가 있어도 이번 공동작업에는 적용하지 않습니다.
