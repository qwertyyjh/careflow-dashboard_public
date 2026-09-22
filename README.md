<p align="center">
  <img src="CareFlow_Website/public/brand/careflow-logo-light.png" alt="CareFlow" width="360">
</p>

# CareFlow — 요양병원 돌봄·낙상 의심 알림 대시보드

> 병실의 상황을 한눈에, 돌봄의 흐름을 잇다.

[웹사이트 바로가기](https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app) · [전체 프로젝트 파일](CareFlow_Website/) · [프로젝트 소개 MD 보기](CareFlow_Website/docs/CareFlow_README_프로젝트소개_20260918.md) · [MD 파일 다운로드](CareFlow_Website/docs/CareFlow_README_프로젝트소개_20260918.md?raw=1)

![CareFlow 병실 시뮬레이션](CareFlow_Website/public/simulation/room-poses.png)

## 2026-09-22 업데이트

- 상단 검색창에서 병실 번호·환자 이름·환자 코드를 검색하고 결과를 선택해 환자 작업공간으로 이동합니다. `101`, `101호`, `101 김`처럼 검색할 수 있습니다.
- 화면의 SAMPLE·MOCKUP 문구를 정리했습니다. 기존 데이터 구분값과 병원별 접근 권한은 유지합니다.
- Jetson 규칙은 침대·제외 구역 밖의 눕기를 **2.5초 연속** 확인한 뒤 사건을 생성합니다. 불확실한 자세·오래된 프레임은 시간을 누적하지 않으며, 회복 상태 3초 확인 후 다음 사건을 감지합니다.
- 관절 그래픽은 팀 담당 작업을 보존합니다. 웹 배포와 Jetson 설치는 별도이며, 기기의 `fallHoldSeconds: 2.5` 응답 및 현장 시험을 확인하기 전에는 기기 적용 완료로 간주하지 않습니다.

## 1. 프로젝트명

| 항목 | 내용 |
|---|---|
| 프로젝트 | **CareFlow** |
| 주제 | YOLOv8-Pose와 Jetson을 활용한 요양병원 낙상 의심 감지 및 돌봄 대시보드 |
| 팀명 | CareFlow |
| 문서 기준일 | 2026-09-18 |

## 2. 서비스 소개

CareFlow는 요양병원의 병동·병실·환자·돌봄 인력 정보를 한 화면에서 확인하고, 카메라 영상에서 낙상 의심 상황이 발생하면 담당자가 빠르게 확인하고 조치할 수 있도록 돕는 프로젝트입니다.

Jetson이 카메라 영상을 사설 환경에서 분석하고, 침대·제외 구역과 사람의 자세 및 지속 시간을 함께 판단합니다. 새로운 사건을 웹이 받으면 **경고창·알림음을 즉시 실행하는 동시에 DB 저장 요청도 시작**합니다. DB 응답을 기다리느라 경고가 늦어지지 않으며, 저장 실패는 사건별로 다시 시도할 수 있습니다.

CareFlow는 의료진의 현장 판단을 보조하는 도구입니다. 낙상 여부를 확정 진단하거나 사람의 신원을 판별하지 않습니다. 저장소에 포함된 `SAMPLE / MOCKUP` 자료는 시연용입니다.

## 3. 프로젝트 기간

**2026년 9월 2일 ~ 2026년 10월 2일**

| 날짜 | 주요 이정표 |
|---|---|
| 2026-09-16 | 낙상 사건 저장·조회 오류 안내와 재시도 정책 개선 |
| 2026-09-17 | 반복 알림·영상 복구·반응형 화면 개선 |
| 2026-09-18 | 경고창·알림음과 DB 저장 요청의 사실상 동시 처리, 구역 저장·관절 표시 보완, 공개 배포 |
| 현장 확인 예정 | 실제 사람 시험에서 경고음·DB 신규 행·회복 후 두 번째 알림 확인 |

## 4. 주요 기능

| 기능 | 설명 | 관련 코드 |
|---|---|---|
| 통합 돌봄 대시보드 | 병동·병실·침상·환자·직원 정보를 한 화면에서 확인 | [웹 화면](CareFlow_Website/app/) |
| 환자·직원 관리 | 환자 작업공간과 병원·직원 배정 관리 | [HospitalAssignments](CareFlow_Website/app/HospitalAssignments.tsx) |
| 카메라·분석 구역 설정 | 카메라 연결, 침대 영역과 제외 구역 저장 | [fall-demo](CareFlow_Website/app/fall-demo/) |
| 낙상 의심 판정 | 자세·구역·지속 시간·회복 상태를 바탕으로 사건 생성 | [rules.py](CareFlow_Website/jetson-edge/rules.py) |
| 실시간 영상 | WebRTC 우선 연결, 실패 시 최신 프레임 방식으로 자동 복구 | [JetsonLiveVideo](CareFlow_Website/app/fall-demo/JetsonLiveVideo.tsx) |
| 즉시 경고·알림음 | DB 저장 완료를 기다리지 않고 새 사건을 바로 알림 | [FallWarning](CareFlow_Website/app/fall-demo/FallWarning.tsx) |
| 동시 DB 저장 | 경고 표시와 같은 처리 주기에 인증된 저장 POST 시작 | [JetsonSession](CareFlow_Website/app/fall-demo/JetsonSession.tsx) |
| 사건별 재시도 | 저장 지연·실패가 다른 고유 사건의 경고를 막지 않도록 관리 | [요청 정책](CareFlow_Website/app/fall-demo/request-policy.mjs) |
| 병원별 접근 제한 | 로그인과 병원 소속을 검사해 허용된 데이터만 조회·저장 | [백엔드](CareFlow_Website/careflow-backend/) |

## 5. 기술스택

| 구분 | 사용 기술 | 역할 |
|---|---|---|
| 웹 화면 | React 19, TypeScript, CSS | 대시보드·카메라·알림·관리 화면 |
| 웹 실행·빌드 | vinext, Vite 8, Node.js 22.13.0 이상 | 개발 서버와 프로덕션 빌드 |
| 백엔드 | Node.js, Express 5 | 인증 검사·API·사건 저장·조회 |
| 인증 | Firebase Authentication, Firebase Admin | 사용자 로그인과 서버 토큰 검증 |
| 운영 DB | PostgreSQL / Google Cloud SQL | 환자·직원·낙상 사건 데이터 |
| 엣지 AI | NVIDIA Jetson, Python, Ultralytics YOLOv8-Pose/Detect, OpenCV | 사설 영상 분석과 자세·구역 판정 |
| 바닥 분석 | SegFormer B0 | 벽·바닥 영역 보조 판정 |
| 영상·장치 연결 | WebRTC, Tailscale, 카메라 릴레이 | 사설 장치 연결과 실시간 영상 전달 |
| 배포 | Docker, Google Cloud Run | 웹사이트와 백엔드 실행 |
| 협업·검증 | GitHub, Node.js test runner, Python 테스트 | 변경 이력과 자동 회귀 검증 |

Supabase·Drizzle·Cloudflare 관련 파일은 이전 시연·템플릿 및 보조 구성을 위해 남아 있습니다. 모든 항목이 현재 운영 경로에서 사용된다는 뜻은 아닙니다.

## 6. 시스템 아키텍처

```mermaid
flowchart LR
    C[카메라] --> J[NVIDIA Jetson]
    J --> P[YOLOv8 Pose·Detect 분석]
    P --> R[구역·자세·지속 시간 규칙]
    R --> E[고유 사건 ID 생성]
    E --> W[CareFlow 웹사이트]
    U[담당자] --> W
    F[Firebase 인증] --> W
    W -->|즉시 경고·알림음| U
    W -->|동시에 저장 POST| A[Cloud Run 백엔드]
    A --> V[인증·병원 소속·사건 검증]
    V --> D[(Cloud SQL · PostgreSQL)]
    D --> A
    A -->|성공 또는 재시도 정보| W
```

Jetson 영상 분석, 웹 경고, DB 저장은 서로 다른 확인 대상입니다. 자동 테스트와 공개 화면 검증은 완료했지만, 학원에 있는 Jetson 카메라 앞에서 실제 사람을 이용한 전체 현장 시험은 아직 진행하지 않았습니다.

## 7. 유스케이스

```mermaid
flowchart LR
    S[의사·간호사·간호조무사] --> L[로그인]
    L --> B[병동·환자 상태 조회]
    S --> N[낙상 의심 경고 확인]
    N --> H[현장 확인과 조치 기록]
    M[관리자] --> P[병원·직원 배정]
    M --> K[카메라·침대·제외 구역 설정]
    J[Jetson] --> X[낙상 의심 사건 생성]
    X --> N
```

실제 접근 가능 범위는 서버의 로그인·병원 소속 검사 결과에 따릅니다. 침대·구역 표시는 배정 위치를 뜻하며, 영상 속 사람의 신원을 판별한다는 의미가 아닙니다.

## 8. 서비스 흐름도

```mermaid
flowchart TD
    A[카메라와 침대·제외 구역 설정] --> B[Jetson 자세 분석]
    B --> C{위험 자세·구역·지속 조건 충족?}
    C -->|아니요| B
    C -->|예| D[새 고유 사건을 웹으로 전달]
    D --> E[경고창 표시·알림음 실행]
    D --> F[DB 저장 POST 즉시 시작]
    F --> G{저장 결과}
    G -->|성공| H[사건 기록 조회·조치 기록]
    G -->|일시 오류| I[사건별 지연 재시도]
    I --> F
    G -->|401·403| J[자동 재시도 중단·원인 안내]
    E --> K[정상 자세 회복 확인]
    K --> B
```

- 경고와 저장은 같은 사건 처리 주기에서 시작하지만, 네트워크와 DB 처리 시간은 서로 다를 수 있습니다.
- 이미 처리한 동일 사건 ID는 중복 경고·중복 저장을 막습니다.
- 첫 사건 저장이 진행 중이어도 다른 고유 사건은 즉시 경고할 수 있도록 사건별 상태를 분리했습니다.

## 9. ER 다이어그램

아래 그림은 환자·직원·낙상 사건의 핵심 관계만 요약한 것입니다. 운영 DB 전체 컬럼을 나타내는 완전한 스키마는 아닙니다.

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

Jetson 사건은 환자·직원 연결이 없을 수 있습니다. [DB 스크립트](CareFlow_Website/db/)에는 과거 마이그레이션도 포함되어 있으므로 현재 DB 구조 확인 없이 일괄 실행하지 않습니다.

## 10. 화면 구성

| 화면 | 확인·작업 내용 | 소스 위치 |
|---|---|---|
| 로그인 | 계정 인증과 서비스 진입 | `app/` |
| 병동 현황판 | 병동·병실·침상 현황과 환자 선택 | `app/page.tsx` |
| 환자 작업공간 | 환자별 상세 정보 확인·관리 | `app/page.tsx` |
| 병원·직원 관리 | 병원 소속과 직원 배정 확인 | `app/HospitalAssignments.tsx` |
| 카메라·분석 화면 | 연결 상태, 영상, 침대·제외 구역 설정 | `app/fall-demo/` |
| 낙상 경고·기록 | 즉시 경고·알림음, 저장 상태, 조치 기록 | `app/fall-demo/FallWarning.tsx` |

현재 공개 웹사이트는 [CareFlow Cloud Run](https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app)입니다. 로그인과 장치 연결 상태에 따라 보이는 기능이 달라집니다.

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

| 문제 | 원인·판단 | 대응 및 현재 상태 |
|---|---|---|
| DB 저장이 끝난 뒤에야 경고가 보임 | 저장 요청을 기다리는 순서가 경고 표시를 지연 | 경고·알림음을 먼저 실행하고 같은 처리 주기에 저장 POST 시작 |
| 저장 실패가 다음 경고를 막음 | 사건 상태가 하나로 묶여 후속 사건이 대기 | 사건별 표시·저장·재시도 상태를 분리 |
| 침대 구역 저장이 버전 0에 머묾 | 오래된 카메라·영상·부팅 정보로 저장 | 저장 직전에 최신 상태를 다시 읽어 저장 1 = 적용 1 확인 |
| 실시간 영상이 끊기거나 오래된 프레임 표시 | 동시 요청과 늦은 응답이 화면을 덮음 | WebRTC 우선, 프레임 요청 1개 제한, 오래된 응답 폐기 |
| 화면에 비정상적으로 긴 관절선 표시 | 잘못된 관절점 또는 박스 밖 좌표 사용 | 사람 박스 밖 점 제거, 표준 COCO 관절 연결만 표시 |
| 권한 오류 요청이 반복됨 | 401·403은 단순 재요청으로 해결되지 않음 | 자동 재시도 중단 후 원인 안내 |

### 현재 검증 상태

- **확인됨:** 프로덕션 빌드 및 자동 테스트 216개 통과, 프런트 프로덕션 의존성 알려진 취약점 0개.
- **공개 배포 확인:** `careflow-dashboard2-web-r0918-alertsave`가 공개 트래픽 100% 처리, 공개 주소 HTTP 200.
- **브라우저 확인:** 실시간 영상 4 fps, Jetson 분석 응답, 침대 1/1, 저장 버전 1 = Jetson 적용 버전 1.
- **Jetson 확인:** 검증된 N 모델 쌍으로 서비스 실행 및 분석 응답 수신.
- **미검증:** 실제 사람의 안전한 자세 재현 → 경고창·알림음 → DB 신규 행 → 정상 회복 후 두 번째 경고의 전체 현장 흐름.

## 저장소 구조와 실행 방법

GitHub 첫 화면을 단순하게 유지하기 위해 실제 프로젝트 파일을 **`CareFlow_Website` 폴더 하나로 통합**했습니다. 웹·백엔드·Jetson·DB·문서가 이 폴더 안에서 기존 상대 경로를 그대로 유지합니다.

```text
careflow-dashboard2/
├── README.md
├── AGENTS.md
└── CareFlow_Website/
    ├── app/                 # React·TypeScript 웹 화면
    ├── careflow-backend/    # Node.js·Express API
    ├── jetson-edge/         # Jetson·YOLOv8 분석
    ├── camera-relay/        # 카메라 릴레이
    ├── db/                  # DB 스키마·마이그레이션
    ├── docs/                # 운영·협업·작업 문서
    ├── tests/               # 자동 회귀 테스트
    └── package.json         # 웹 실행·빌드 명령
```

```bash
git clone https://github.com/qwertyyjh/careflow-dashboard2.git
cd careflow-dashboard2/CareFlow_Website
npm ci
npm run dev
```

Node.js 22.13.0 이상과 비공개 저장소 접근 권한이 필요합니다. 비밀번호·장치 키·환경 파일·환자 영상·실제 DB 데이터는 저장소에 올리지 않습니다.

- [낙상 경고·DB 동시 처리 작업 보고](CareFlow_Website/CARE_FLOW_낙상_경고_DB_동시처리_작업보고_20260918.md)
- [Jetson 카메라 운영 안내](CareFlow_Website/docs/JETSON-ROOM-CAMERA.md)
- [Jetson 분석 코드 안내](CareFlow_Website/jetson-edge/README.md)
- [프로젝트 소개 MD 보기](CareFlow_Website/docs/CareFlow_README_프로젝트소개_20260918.md)
- [프로젝트 소개 MD 다운로드](CareFlow_Website/docs/CareFlow_README_프로젝트소개_20260918.md?raw=1)

## 참고 자료

README 구성은 [실전 프로젝트 산출문서 작성 ver3](https://smhrd-teachchain.notion.site/ver3)의 README 예시와 12개 산출 항목을 참고했습니다. 프로젝트 사실과 검증 상태는 현재 저장소 코드와 2026-09-18 작업 결과를 기준으로 작성했습니다.

---

## English summary

**CareFlow** is a nursing-care dashboard for ward status, suspected-fall alerts, and response records. A private NVIDIA Jetson analyzes camera input with YOLOv8 Pose/Detect and zone/time rules. For each new event, the browser starts the warning UI and notification sound immediately while starting the authenticated database request in the same processing cycle.

The project uses React, TypeScript, Node.js, Express, Firebase Authentication, PostgreSQL on Cloud SQL, Python, OpenCV, WebRTC, Docker, and Google Cloud Run. All project files are grouped under **[CareFlow_Website](CareFlow_Website/)**. Automated tests and the public deployment were verified, while the complete real-person fall-to-alert-to-database field flow remains pending because the Jetson is at the academy and the user is at home.
