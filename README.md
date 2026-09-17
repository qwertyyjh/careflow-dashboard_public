<p align="center">
  <img src="CareFlow_Website/public/brand/careflow-logo-light.png" alt="CareFlow" width="360">
</p>

# CareFlow — 요양병원 돌봄·낙상 의심 알림 대시보드

> 병실 현황부터 낙상 의심 알림과 조치 기록까지, 돌봄에 필요한 정보를 한 화면에서 확인합니다.

[웹사이트](https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app) · [편집할 소스](CareFlow_Website/) · [설치·실행 안내](CareFlow_Website/README.md) · [구조·낙상 알림 안내](CareFlow_Website/docs/CARE_FLOW_구조와_낙상알림_안내.md) · [이전 버전 자료](archive/README.md)

## 1. 프로젝트명

| 항목 | 내용 |
|---|---|
| 프로젝트 | CareFlow |
| 주제 | YOLOv8-Pose와 Jetson을 활용한 요양병원 낙상 의심 감지 및 돌봄 대시보드 |
| 팀명 | CareFlow |
| 문서 기준일 | 2026-09-17 |

## 2. 서비스 소개

CareFlow는 요양병원의 병동·병실·환자 현황과 낙상 의심 사건을 함께 확인하는 웹 프로젝트입니다. 카메라 영상을 Jetson에서 분석하고, 웹사이트에서 사건 알림을 확인한 뒤 담당자의 조치 내용을 기록하는 흐름을 구현합니다.

침대·바닥 구역과 자세의 지속 시간을 함께 판단해 단순한 눕기와 위험 상황을 구분하도록 구성했습니다. 의료진의 현장 확인을 돕는 보조 도구이며, 낙상을 확정 진단하는 서비스는 아닙니다. 화면의 `SAMPLE / MOCKUP`은 시연용 자료입니다.

## 3. 프로젝트 기간

**2026년 9월 2일 ~ 2026년 10월 2일**

아래는 이 저장소 작업에서 확인한 개발 이정표입니다.

| 날짜 | 이정표 |
|---|---|
| 2026-09-16 | 낙상 저장·조회 실패 안내와 재시도 정책 개선, 웹사이트·백엔드 배포 |
| 2026-09-17 | 웹 관련 소스를 `CareFlow_Website`로 통합, 과거 자료를 버전별 ZIP으로 정리 |
| 2026-09-17 | 반복 낙상 재감지 조건, 3초 영상 정지 복구, 1280×720 영상 설정 및 화면 폭별 메뉴 개선 |
| 후속 검증 | Jetson 재가동 후 새로운 사건 생성 → 저장 → 반복 팝업 흐름 확인 |

## 4. 주요 기능

| 기능 | 설명 | 관련 코드 |
|---|---|---|
| 병동·병실 현황 | 병실과 침상 상태, 환자 정보를 화면에서 확인 | [app](CareFlow_Website/app/) |
| 환자·직원 관리 | 환자 작업공간과 병원·직원 배정 관리 | [HospitalAssignments](CareFlow_Website/app/HospitalAssignments.tsx) |
| 카메라·분석 구역 설정 | 카메라 연결 및 침대·바닥 구역 설정 | [fall-demo](CareFlow_Website/app/fall-demo/) |
| 낙상 의심 판정 | 자세·구역·지속 시간과 회복 상태를 바탕으로 사건 생성 | [rules.py](CareFlow_Website/jetson-edge/rules.py) |
| 알림·조치 기록 | 사건 조회, 알림 확인, 담당자 조치 기록 | [백엔드](CareFlow_Website/careflow-backend/src/server.js) |
| 오류 안내·재시도 | 저장과 조회 오류 구분, 권한 오류 중단, 일시 오류 재시도 | [request-policy](CareFlow_Website/app/fall-demo/request-policy.mjs) |
| 영상 복구 | 3초 동안 프레임이 갱신되지 않으면 최신 JPEG 화면을 요청하고 WebRTC 연결을 자동 재시도 | [JetsonLiveVideo](CareFlow_Website/app/fall-demo/JetsonLiveVideo.tsx) |
| 화면 폭별 메뉴 | 761px 이상은 데스크톱 배치를 유지하며 축소, 760px 이하는 폭 160px의 모바일 메뉴 사용 | [menu-layout.css](CareFlow_Website/app/menu-layout.css) |
| 병원별 접근 제한 | 인증과 소속 검사를 거쳐 해당 병원의 데이터 접근 | [백엔드](CareFlow_Website/careflow-backend/) |

새 Jetson 사건의 팝업은 서버 저장을 기다리지 않고 표시하며, 저장 실패는 별도로 안내합니다. 경고 닫기는 해당 사건의 저장을 요청하며 새 사건 수신은 계속됩니다. 카메라·경고에는 배정한 환자 자리를 표시하고, 현재 시연 101호 1번은 김O영 환자 자리(SAMPLE)로 구분합니다. [알림 전달·팀 점검 자료 검토](CareFlow_Website/docs/ALERT-DELIVERY-20260917.md)

구현·배포와 실제 장치 검증은 구분합니다. 기존 403 오류의 정확한 원인과 반복 낙상 알림의 최종 현장 검증은 남아 있습니다.

현재 확인한 웹캠의 최대 지원 모드는 MJPEG 1280×720, 30fps입니다. 영상 전체를 자르지 않고 표시하도록 설정했습니다. 실제 수신 속도와 지연은 네트워크 상태에 따라 달라지며, 3초는 복구 시작 기준이지 복구 완료 보장이 아닙니다.

## 5. 기술스택

설치 기준은 저장소의 `package.json`과 소스입니다.

| 구분 | 사용 기술 | 역할 |
|---|---|---|
| 웹 화면 | React 19, TypeScript, CSS | 대시보드·알림·관리 화면 |
| 웹 실행·빌드 | vinext, Vite 8, Node.js 22.13.0 이상 | 웹 개발 서버와 배포 빌드 |
| 백엔드 | Node.js, Express 5 | 인증 검사·API·이벤트 저장 |
| 인증 | Firebase Authentication, Firebase Admin | 로그인과 서버 토큰 검증 |
| 운영 DB | PostgreSQL / Google Cloud SQL | 환자·직원·낙상 사건 데이터 |
| 장치 분석 | Python, Ultralytics YOLOv8, OpenCV, Jetson | 영상 분석과 자세·구역 판정 |
| 연결 | Tailscale, 카메라 릴레이, WebRTC 관련 코드 | 사설 장치 연결과 영상 전달 |
| 배포 | Docker, Google Cloud Run | 웹사이트·백엔드 서비스 실행 |
| 협업·검증 | GitHub, Node.js test runner, Python 테스트 | 소스 이력·자동 검증 |

Supabase·Drizzle·Cloudflare 관련 구성도 저장소에 남아 있습니다. 과거 시연·템플릿 구성이 포함되므로, 모든 항목이 현재 운영 경로에서 사용된다는 의미는 아닙니다.

## 6. 시스템 아키텍처

현재 코드의 주요 연결을 요약한 그림입니다. 브라우저가 Jetson 상태를 수신하고 서버 저장 API를 호출하는 경로를 구분했습니다.

```mermaid
flowchart LR
    C[카메라] --> J[Jetson · 영상 분석]
    J --> R[자세·구역·지속 시간 판정]
    R --> E[사건 ID · 서명된 이벤트]
    E -->|상태 수신| W[CareFlow 웹사이트]
    U[사용자] --> W
    F[Firebase 인증] -->|인증 토큰| W
    W -->|이벤트 저장·조회| A[Cloud Run · 백엔드 API]
    A --> V[인증 · 병원 소속 · 사건 검증]
    V --> D[(Cloud SQL · PostgreSQL)]
    A -->|조회 결과·오류 안내| W
```

영상 표시·분석 응답·팝업·DB 저장은 각각 별도의 확인 대상입니다. 팝업이 한 번 나타났다는 사실만으로 사건 저장까지 성공했다고 판단하지 않습니다.

## 7. 유스케이스

```mermaid
flowchart LR
    S[의사 · 간호사 · 간호조무사] --> L[로그인]
    L --> B[권한 범위의 병동·환자 조회]
    S --> N[낙상 의심 알림 확인]
    N --> H[현장 확인 및 조치 기록]
    M[관리자] --> P[병원·직원 배정 관리]
    M --> K[카메라 연결·분석 구역 관리]
    J[Jetson] --> X[낙상 의심 사건 생성]
    X --> N
```

위 그림은 사용자별 업무 흐름의 요약입니다. 실제 접근 여부는 서버의 계정·소속 검사 결과에 따릅니다.

## 8. 서비스 흐름도

```mermaid
flowchart TD
    A[카메라 연결 · 분석 구역 설정] --> B[Jetson에서 자세 분석]
    B --> C{위험 자세·구역·지속 조건 충족?}
    C -->|아니요| B
    C -->|예| D[사건 생성 · 웹 수신]
    D --> E[알림 처리]
    D --> F[서버에 저장 요청]
    F --> G{응답 결과}
    G -->|성공| H[기록 조회 · 조치 기록]
    G -->|401 또는 403| I[자동 재시도 중단 · 원인 안내]
    I --> J[원인 해결 후 수동 재시도]
    J --> F
    G -->|일시적 통신·서버 오류| K[간격을 늘려 재시도]
    K --> F
    E --> L[정상 자세 회복 · 새 사건 조건 확인]
    L --> B
```

- 일시 오류는 5 → 10 → 20 → 40 → 60초 간격으로 재시도하며, 서버의 재시도 대기 안내를 반영합니다.
- 이미 처리한 사건 ID는 중복 저장·팝업을 막습니다. 두 번째 테스트에서는 새로운 사건이 생성되는지도 확인해야 합니다.
- 403은 요청 거절을 뜻합니다. HTTP 메서드와 응답 내용을 함께 확인해야 조회 권한과 저장 경로 문제를 구분할 수 있습니다.

## 9. ER 다이어그램

환자·직원·낙상 사건의 **핵심 관계 요약**입니다. 현재 운영 DB 전체 스키마를 추출한 그림은 아니며, 병원 소속 조건과 보조 테이블·모든 컬럼은 생략했습니다.

```mermaid
erDiagram
    PATIENTS o|--o{ FALL_EVENTS : patient_id
    STAFF o|--o{ FALL_EVENTS : staff_id
    STAFF o|--o{ FALL_EVENTS : handled_by
    PATIENTS {
        uuid id PK
        string hospital_domain_id
    }
    STAFF {
        uuid id PK
        string hospital_domain_id
    }
    FALL_EVENTS {
        uuid id PK
        string hospital_domain_id
        uuid patient_id FK
        uuid staff_id FK
        uuid handled_by FK
        string source_id
        string detection_method
        datetime detected_at
        string fall_status
        datetime processed_at
        string handling_note
    }
```

Jetson 사건은 환자·직원 연결이 없을 수 있습니다. 병원 경계를 함께 검사하며, 조치 담당자와 최초 연결 직원은 구분합니다. [DB 변경 스크립트](CareFlow_Website/db/)에는 과거 마이그레이션도 있으므로 현재 DB 구조 확인 없이 일괄 실행하지 않습니다.

## 10. 화면 구성

| 화면 | 확인·작업 내용 | 소스 위치 |
|---|---|---|
| 로그인 | 계정 인증과 서비스 진입 | `app/` |
| 병동 현황판 | 병동·병실·침상 현황과 환자 선택 | `app/page.tsx` |
| 환자 작업공간 | 환자별 상세 정보 확인·관리 | `app/page.tsx` |
| 병원·직원 관리 | 병원 소속과 직원 배정 확인 | `app/HospitalAssignments.tsx` |
| 카메라·분석 화면 | 연결 상태, 영상, 침대·바닥 구역 설정 | `app/fall-demo/` |
| 낙상 알림·기록 | 사건 확인, 저장·조회 실패 안내, 조치 기록 | `app/fall-demo/FallWarning.tsx` |

창 크기·회전·폴더블 접기 상태가 바뀌면 실제 화면 폭에 따라 메뉴를 전환합니다. 좁은 콘텐츠 영역에서는 카메라 설정을 영상 아래에 배치합니다. 특정 폴더블 기기의 실물 검증은 아직 수행하지 않았습니다.

화면은 [현재 웹사이트](https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app)에서 확인할 수 있습니다. 로그인 및 장치 연결 상태에 따라 이용 범위가 달라집니다. 공개용 화면 캡처는 확인 후 추가합니다.

| 시연 영상 | 링크 |
|---|---|
| CareFlow 시연 | |

## 11. 팀원 역할

| 구분 | 이름 | 담당 업무 |
|---|---|---|
| 팀장 | 김수영 | 세부 업무 분장 확인 후 추가 |
| 팀원 | 양지후 | 세부 업무 분장 확인 후 추가 |

웹 화면, 서버·DB, AI·Jetson, 배포·검증의 개인별 담당 범위는 확인 후 기재합니다.

## 12. 트러블슈팅

| 문제 | 확인한 내용 | 대응 및 남은 확인 |
|---|---|---|
| 알림은 떴지만 Network에 403 표시 | 팝업 성공과 DB 저장 성공은 별개이며 Initiator만으로 GET/POST를 확정할 수 없음 | 조회·저장 실패를 구분하고 오류 코드·문의 번호 표시. 당시 403의 정확한 원인은 추가 확인 필요 |
| 권한 오류의 반복 요청 | 401/403은 반복 요청만으로 해결되지 않음 | 자동 재시도를 중단하고 원인 해결 후 수동 재개 |
| 일시 오류의 잦은 재요청 | 통신·서버 오류와 권한 오류를 구분할 필요 | 대기 간격을 늘리고 서버의 재시도 안내 반영 |
| 같은 상황에서 새 알림이 안 뜸 | 동일 사건 ID 처리, 미확인 상태 유지, 정상 자세 회복 조건 등이 원인 후보 | 중복 방지는 유지. Jetson 재가동 후 새 사건 생성과 반복 팝업 검증 필요 |
| 저장소에서 편집할 파일을 찾기 어려움 | 실행 파일과 과거 문서가 섞여 있었음 | `CareFlow_Website`로 소스 통합, `archive`에 버전별 ZIP 보관 |

### 검증 상태

- **확인됨:** 2026-09-17 환자 자리·경고 닫기 저장 수정 후 웹 빌드 및 Node.js 테스트 215개 통과. Safari의 실제 CSS 검증 페이지에서 320~1440px의 9개 폭으로 메뉴 배치와 가로 넘침 확인.
- **배포 기록:** 웹 `r0917-idle`에 팀 아이콘 변경, 영상 복구·고화질 설정, 화면 폭별 메뉴와 경고 닫기 저장 요청·새 사건 알림·환자 자리 표시와 숨겨진 영상 전송 중지를 함께 반영했습니다. Cloud Run 운영 트래픽 100% 전환과 HTTP 응답을 확인했습니다.
- **미검증:** Jetson 재가동 후 실제 영상 → 새 사건 → 인증된 저장 → DB 행 → 반복 팝업의 전체 흐름.
- **기존 과제:** 프로젝트 전체 타입·lint 문제, 모델 정확도·오탐률·지연 시간의 정량 검증. 확인되지 않은 성능 수치는 기재하지 않습니다.

## 다운로드·실행·공동 작업

**편집할 폴더는 `CareFlow_Website`입니다.** 파일만 확인하려면 GitHub의 `Code → Download ZIP`으로 저장소를 받아 압축을 푸세요. 공동 수정에는 Git 복제를 사용합니다.

```bash
git clone https://github.com/qwertyyjh/careflow-dashboard2.git
cd careflow-dashboard2/CareFlow_Website
npm ci
npm run dev
```

Node.js 22.13.0 이상과 비공개 저장소 접근 권한이 필요합니다. 테스트 전 개발용 백엔드 연결을 설정하세요. 비밀번호·장치 키·환경 파일·실제 DB 데이터는 저장소에 포함하지 않습니다.

- [웹·백엔드 실행 및 테스트 안내](CareFlow_Website/README.md)
- [Docker는 왜 사용하나요](CareFlow_Website/docs/Docker는_왜_사용하나요.md)
- [웹사이트·Jetson 구조와 낙상 알림 안내](CareFlow_Website/docs/CARE_FLOW_구조와_낙상알림_안내.md)
- [Jetson 연결 안내](CareFlow_Website/docs/JETSON-ROOM-CAMERA.md)
- [Jetson 분석 코드와 실행 안내](CareFlow_Website/jetson-edge/README.md)
- [버전별 압축 자료](archive/README.md)

웹/Docker 빌드 기준 폴더는 `CareFlow_Website`, 백엔드는 `CareFlow_Website/careflow-backend`입니다. 소스 Push와 운영 서비스 배포는 별도이며, 배포 전에는 이전 버전 복원 가능 여부를 확인합니다.

## 참고 자료

README 구성은 [실전 프로젝트 산출문서 작성 ver3](https://smhrd-teachchain.notion.site/ver3)의 12개 항목과 제공된 예시 이미지를 참고했습니다. 프로젝트 내용은 이 저장소의 코드·설정 및 확인된 작업 기록을 기준으로 작성했습니다.

---

## English summary

**CareFlow** is a nursing-care dashboard for ward status, suspected-fall alerts, and response records. Jetson analyzes camera input using YOLOv8-based pose processing and zone/time rules. The browser receives device events and calls an authenticated backend, which validates hospital access and stores records in PostgreSQL on Cloud SQL.

The stack includes React 19, TypeScript, vinext/Vite, Node.js, Express, Firebase Authentication, Python/OpenCV, Docker, and Cloud Run. Source files are grouped under **[CareFlow_Website](CareFlow_Website/)**; historical documents are stored as versioned ZIPs in **[archive](archive/)**.

Save/read errors are distinguished. Authorization errors stop automatic retries; transient failures use increasing delays. The patient-place and dismiss-to-save update passed the web build and 215 Node.js tests on September 17, 2026. Navigation follows viewport width, with mobile layout at 760px and below. Real foldable-device validation remains outstanding. Repeated-fall behavior and the complete device-to-database flow still require live-device validation. No model accuracy or clinical effectiveness is claimed.

Team: **CareFlow**. Project period: **September 2 – October 2, 2026**. Team leader: **김수영**; team member: **양지후**. Individual responsibilities await confirmation; the demo video link is left blank. See the Korean sections above for architecture, use cases, workflow, core ER relationships, screens, and troubleshooting.
