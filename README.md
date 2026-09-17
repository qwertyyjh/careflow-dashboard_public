# CareFlow

요양병원 병실 현황, 낙상 의심 알림과 조치 기록을 관리하는 프로젝트입니다.

## 무엇을 받으면 되나요?

**웹사이트 편집에 필요한 파일은 모두 [CareFlow_Website](CareFlow_Website/) 폴더에 있습니다.** 화면, 이미지, 실행 설정, 백엔드와 젯슨 연결 코드가 함께 들어 있습니다. 비밀번호·개인 환경 설정과 실제 DB 데이터는 포함하지 않습니다.

| 위치 | 용도 |
|---|---|
| **[CareFlow_Website/](CareFlow_Website/)** | 웹사이트 편집·실행에 사용하는 프로젝트 전체 |
| [archive/](archive/) | 버전별 ZIP으로 보관한 이전 안내 문서·시안 |

## 다운로드와 공동 작업

- **파일 확인:** GitHub의 `Code → Download ZIP`으로 내려받아 압축을 풀고 `CareFlow_Website` 폴더를 여세요. GitHub 기본 ZIP 다운로드는 저장소 전체를 받습니다.
- **함께 수정:** 저장소를 Git으로 복제한 뒤 `CareFlow_Website`를 편집하세요. ZIP에는 Git 변경 이력이 없으므로 공동 작업에는 복제를 권장합니다.

```bash
git clone https://github.com/qwertyyjh/careflow-dashboard2.git
cd careflow-dashboard2/CareFlow_Website
npm ci
npm run dev
```

Node.js 22.13.0 이상과 비공개 저장소 접근 권한이 필요합니다. 실행 전 개발용 백엔드 연결 설정을 확인하세요. 설정·테스트·배포 안내는 **[웹사이트 README](CareFlow_Website/README.md)**에 있습니다.

## 어디를 수정하나요?

| 수정할 내용 | CareFlow_Website 안의 위치 |
|---|---|
| 화면과 화면 구성 요소 | `app/` |
| 이미지·아이콘 | `public/` |
| 낙상 알림·젯슨 이벤트 연결 | `app/fall-demo/` |
| 서버 API·DB 저장 처리 | `careflow-backend/` |
| 젯슨 분석·카메라 연결 | `jetson-edge/`, `camera-relay/` |
| 운영 안내·검증 | `docs/`, `tests/` |

웹 빌드와 Docker 빌드의 기준 폴더는 `CareFlow_Website`입니다. 백엔드의 기준 폴더는 `CareFlow_Website/careflow-backend`입니다. GitHub에 올리는 작업과 운영 웹사이트 배포는 별도입니다.

---

## English

All website editing and build files are in **[CareFlow_Website/](CareFlow_Website/)**, including the frontend, backend, and Jetson integration. Versioned ZIP archives of historical documents remain in [archive/](archive/).

Use `Code → Download ZIP` to download the repository, then open `CareFlow_Website`. For collaboration, clone the repository to retain Git history. Run `npm ci` and `npm run dev` inside `CareFlow_Website` with Node.js 22.13.0+. Configure a development backend before testing.

See the [website README](CareFlow_Website/README.md) for setup and validation. Use `CareFlow_Website` as the web/Docker build context and `CareFlow_Website/careflow-backend` for the backend. Credentials and live database data are not included. Publishing source does not deploy the running service.
