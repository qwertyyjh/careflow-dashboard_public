# CareFlow

요양병원의 병실 현황, 낙상 의심 알림과 조치 기록을 확인하는 웹 대시보드입니다. **YOLOv8-Pose + Jetson**에서 분석한 사건을 웹사이트와 백엔드가 전달·저장합니다. 화면의 `SAMPLE / MOCKUP` 표시는 시연용 자료를 뜻합니다.

[웹사이트 열기](https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app) · [운영 안내](docs/DEMO-OPERATIONS.md) · [젯슨 연결 안내](docs/JETSON-ROOM-CAMERA.md) · [이전 자료](../archive/README.md)

## 현재 반영된 내용

- 낙상 **저장 POST**와 **조회 GET** 실패를 구분해 표시합니다.
- 권한 오류는 자동 재시도를 중지하고, 원인 해결 후 수동으로 재개합니다.
- 일시적인 통신·서버 오류는 5 → 10 → 20 → 40 → 60초 간격으로 재시도합니다.
- 서버 오류 코드와 문의 번호를 기록하며, 새 진단 로그에는 토큰·서명 키·요청 본문을 남기지 않습니다.
- 같은 사건의 중복 저장·팝업 방지를 유지하고, 병원별 접근 권한을 검사합니다.

2026-09-16에 웹사이트와 백엔드의 `r0916-retry` 버전을 배포했습니다. **기존 403 오류의 정확한 원인 해결과 젯슨을 이용한 반복 알림의 최종 검증은 남아 있습니다.** 기능 구현·배포와 현장 검증을 구분합니다.

## 폴더 안내

| 위치 | 내용 |
|---|---|
| `app/` | 웹 화면, 알림, API 전달 경로 |
| `careflow-backend/` | 로그인·병원 권한 검사, PostgreSQL 저장 API |
| `jetson-edge/` | 젯슨 카메라 분석과 낙상 의심 판정 |
| `camera-relay/` | 카메라 연결 보조 코드 |
| `public/` | 화면에서 사용하는 정적 파일 |
| `tests/`, `scripts/` | 테스트와 작업 도구 |
| `docs/` | 운영·개발 참고 문서 |
| **`../archive/`** | **과거 문서·HTML·ZIP 자료 모음** |
| `db/`, `drizzle/`, `supabase/`, `examples/`, `worker/`, `.openai/` | DB·템플릿·기존 연동 관련 구성. 운영 사용 여부를 확인한 뒤 변경 |

이 폴더의 `package.json`, `Dockerfile`, `vite.config.ts` 등은 실행·빌드에 필요합니다. 명령은 이 `CareFlow_Website` 폴더에서 실행하세요. 이전 자료는 저장소 루트의 `archive/`에 보존했습니다. 새 버전 표시 문서는 `docs/releases/`에 생성됩니다.

## 로컬 실행

Node.js **22.13.0 이상**이 필요합니다.

```bash
npm ci
npm run dev
```

백엔드는 별도 터미널에서 실행합니다.

```bash
cd careflow-backend
npm ci
cp .env.example .env
# .env에 승인된 개발 환경 설정을 입력합니다.
npm start
```

로컬 웹사이트의 `CARE_FLOW_API_ORIGIN`은 사용하려는 개발 백엔드 주소로 지정하세요. 지정하지 않으면 코드에 설정된 Cloud Run 백엔드를 사용하므로, 운영 DB에 시험 데이터를 쓰지 않도록 연결 대상을 먼저 확인해야 합니다. `.env`, 비밀번호, 인증 토큰, 장치 서명 키, DB 백업은 Git에 올리지 않습니다.

## 빌드와 테스트

```bash
npm run build
npm test
```

낙상 오류·재시도만 빠르게 확인하려면:

```bash
node --test tests/fall-retry.test.mjs
```

빌드와 이번 변경 관련 테스트는 통과했습니다. 프로젝트 전체 타입·lint 검사에는 기존 문제가 남아 있으며, 실제 카메라 → 저장 → 팝업 검증은 젯슨을 켠 환경에서 별도로 진행해야 합니다.

## 배포와 복원

웹사이트와 백엔드는 Google Cloud Run으로 운영합니다. 배포 전 기존 실행 이미지·설정과 복원 방법을 먼저 백업하고 검증합니다. 소스 푸시만으로 운영 사이트가 다시 배포됐다고 판단하지 않습니다. DB 구조 변경과 비밀 설정 변경은 별도 확인 후 진행합니다.

---

## English

CareFlow is a nursing-care dashboard for room status, suspected-fall alerts, and response records. **YOLOv8-Pose + Jetson** provides edge analysis; the web app and backend deliver and store events. `SAMPLE / MOCKUP` labels identify demonstration data.

- `app/`: web interface and API forwarding; `careflow-backend/`: authentication, hospital access, and PostgreSQL APIs.
- `jetson-edge/`: camera analysis; `docs/`: reference documentation; **`../archive/`**: preserved historical documents, HTML demos, and ZIP files.
- Fall requests now distinguish save/read failures, stop automatic retries for authorization errors, and back off for transient failures. Diagnostic logs exclude tokens, signing secrets, and request bodies.
- Requires Node.js 22.13.0+. Run `npm ci` and `npm run dev`; use `npm run build` and `npm test` for verification. Configure the local web app's `CARE_FLOW_API_ORIGIN` before testing to avoid unintended production writes.
- The web and backend `r0916-retry` release was deployed on September 16, 2026. The original 403 root cause and end-to-end repeated-fall behavior still require investigation and live-device testing.
- Never commit credentials or database backups. Back up the current release before deployment, and keep source publication, deployment, and live verification distinct.
