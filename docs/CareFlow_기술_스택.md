# CareFlow Dashboard 2 기술 스택

작성 기준: 2026-09-15 현재 GitHub `main` 커밋 `82c11e1`과 Google Cloud 배포 구성을 기준으로 정리했습니다.

## 1. 시스템 구성

```text
간호사 PC·태블릿 브라우저
        │ HTTPS
        ▼
React + TypeScript 프런트엔드
(Vinext/Vite, Google Cloud Run)
        │ 동일 출처 API 프록시
        ▼
Node.js + Express 백엔드
(Google Cloud Run)
        ├── Google Identity Platform: 로그인·사용자 신원 확인
        └── Cloud SQL for PostgreSQL: 병원·환자·직원·낙상 의심 이벤트·현장 조치

카메라 → Jetson Nano → YOLOv8-Pose 분석
                     ├── Tailscale 비공개 장치 연결
                     ├── WebRTC/HLS 영상 확인
                     └── 작은 이벤트 데이터만 백엔드에 전달
```

## 2. 계층별 기술 스택

| 영역 | 사용 기술 | 프로젝트에서의 역할 |
|---|---|---|
| 화면 | React 19, React DOM, TypeScript | Dashboard, Camera, Patients, Nurses, Input 화면과 태블릿 현장 조치 UI |
| 빌드·실행 | Vinext, Vite 8, Node.js 22 | React Server Components 기반 빌드와 서버 실행 |
| 스타일 | CSS, Tailwind CSS 4 도구 체계 | 반응형 레이아웃, 라이트·다크 모드, 모바일·태블릿 화면 |
| 브라우저 기능 | Firebase Web SDK, HLS.js, jsQR/QR | 로그인, 영상 재생, Jetson 연결용 QR 처리 |
| 브라우저 AI 보조 | TensorFlow.js, Pose Detection | 필요 시 불러오는 카메라 자세 감지 보조 모듈 |
| API 서버 | Node.js 22, Express 5 | 인증된 API, 병원별 데이터 분리, 카메라 연결, 낙상 의심 이벤트와 현장 조치 기록 |
| 인증 | Google Identity Platform, Firebase Authentication, Firebase Admin SDK | 로그인 세션 검증과 관리자·병원 사용자 권한 확인 |
| 데이터베이스 | Google Cloud SQL for PostgreSQL 18, `pg`, Drizzle ORM 도구 | 병원, 환자, 직원, 이벤트 및 조치 데이터 저장 |
| 카메라·엣지 AI | Jetson Nano, YOLOv8-Pose, Tailscale, WebRTC/HLS | 현장 영상 분석, 비공개 장치 연결, 승인된 실시간 영상 확인 |
| 배포 | Docker, Cloud Build, Artifact Registry, Google Cloud Run | 프런트엔드·백엔드 컨테이너 빌드, 저장 및 공개 서비스 운영 |
| 협업 | Git, GitHub | 소스 버전 관리와 팀 공동 작업 |
| 품질 | Node.js 내장 테스트 러너, ESLint | 기능·보안 경계·반응형 UI 회귀 검사 |

## 3. 웹사이트·서버·DB는 무엇으로 만들었나

먼저 세 용어를 간단히 구분하면 다음과 같습니다.

- **웹사이트:** 사용자가 브라우저에서 보고 조작하는 화면입니다.
- **서버:** 로그인과 권한을 검사하고 DB에서 필요한 정보를 가져와 웹사이트에 전달하는 프로그램과 실행 환경입니다.
- **DB:** 환자·직원·병원·낙상 의심 이벤트·현장 조치 같은 구조화된 데이터를 보관하는 데이터베이스입니다.

### 웹사이트(프런트엔드)

- **주 프로그래밍 언어:** **TypeScript**입니다. JavaScript에 자료형 검사를 추가해 환자·병원·알림 데이터의 형태 오류를 개발 단계에서 줄입니다.
- **화면 작성 형식:** **TSX**입니다. TypeScript 코드 안에 HTML과 비슷한 화면 구조를 작성하는 React 전용 형식입니다.
- **디자인 언어:** **CSS**입니다. 카드 배치, 반응형 화면, 모바일·태블릿 크기와 라이트·다크 모드 색상을 담당합니다.
- **실행 결과:** 브라우저에는 빌드된 HTML·CSS·JavaScript가 전달됩니다. 사용자가 TypeScript 파일을 직접 실행하는 구조는 아닙니다.
- **화면 프레임워크:** React 19, React DOM
- **웹 애플리케이션 실행 구조:** Vinext 1.0 beta와 React Server Components
- **개발·프로덕션 빌드:** Vite 8
- **화면 스타일:** 일반 CSS를 중심으로 구성하고 Tailwind CSS 4 도구도 설치되어 있습니다.
- **브라우저 연동:** Firebase Web SDK로 로그인하고, HLS.js로 HLS 영상을 재생하며, jsQR/QR로 카메라 연결 QR을 처리합니다.
- **브라우저 AI 모듈:** TensorFlow.js와 Pose Detection 패키지가 필요할 때만 로드됩니다.
- **실행 환경:** Node.js 22 기반 Docker 컨테이너로 만들어 Google Cloud Run에서 서비스합니다.

### 웹사이트 공개·배포 방법

1. **소스 작성:** 로컬 프로젝트에서 TypeScript·TSX·CSS와 서버 코드를 수정합니다.
2. **검증:** `npm test`가 Vite/Vinext 프로덕션 빌드와 Node.js 자동 테스트를 실행합니다. 현재 기준 199개 테스트가 통과했습니다.
3. **GitHub 저장:** 검증된 소스를 Git 커밋으로 만들고 GitHub 저장소의 `main` 브랜치에 Push하여 팀원이 같은 버전을 공유합니다.
4. **컨테이너 제작:** Google Cloud Build가 프로젝트의 `Dockerfile`을 읽고 Node.js 22 기반 Docker 이미지를 만듭니다.
5. **이미지 보관:** 만들어진 이미지를 Google Artifact Registry 컨테이너 저장소에 저장합니다.
6. **프런트엔드 배포:** 이미지를 Cloud Run 서비스 `careflow-dashboard2-web`의 새 리비전으로 배포하고 HTTPS 공개 접근 권한을 설정합니다.
7. **백엔드 연결:** 프런트엔드의 `CARE_FLOW_API_ORIGIN` 환경 변수가 Cloud Run 백엔드 `careflow-backend-test`를 가리킵니다.
8. **공개 확인:** Cloud Run이 발급한 `run.app` URL에서 HTTP 200과 CareFlow 화면을 확인하고, 백엔드 `/health` 응답도 별도로 확인합니다.

```text
TypeScript·TSX·CSS 소스
        ↓ Git commit / GitHub main
Google Cloud Build가 Docker 이미지 생성
        ↓
Artifact Registry에 이미지 저장
        ↓
Cloud Run 새 리비전 배포 및 100% 트래픽 연결
        ↓ HTTPS
공개 웹사이트(run.app)
```

### 서버(백엔드 API)

- **서버의 정확한 종류:** Google Cloud Run에서 실행되는 **서버리스 컨테이너형 웹/API 서버**입니다. 서버리스는 물리 서버나 가상머신을 직접 설치·관리하지 않고 Google Cloud가 실행 인프라와 확장을 관리하는 방식입니다.
- **프런트엔드 서버:** `careflow-dashboard2-web` Cloud Run 서비스가 React/Vinext 웹사이트를 사용자에게 HTTPS로 제공합니다.
- **백엔드 서버:** `careflow-backend-test` Cloud Run 서비스가 로그인 검증, 권한 검사, DB 조회·저장과 Jetson 연결용 API를 처리합니다.
- **가상머신 여부:** Compute Engine VM에 직접 설치한 서버가 아닙니다. Docker 컨테이너를 요청량에 따라 실행하는 Cloud Run 관리형 서비스입니다.
- **주 언어:** JavaScript(ECMAScript Module 방식)
- **런타임:** Node.js 22
- **웹 서버 프레임워크:** Express 5
- **인증 검증:** Firebase Admin SDK를 사용해 Google Identity Platform 토큰과 계정 상태를 확인합니다.
- **DB 연결:** PostgreSQL용 Node.js 드라이버인 `pg`와 `pg-connection-string`을 사용합니다.
- **주요 기능:** 병원별 접근 통제, 환자·직원 조회, Jetson 페어링, 카메라 연결, 낙상 의심 이벤트, 알림 확인, 간호사 현장 조치 기록 API입니다.
- **배포 방식:** Docker 이미지 → Cloud Build → Artifact Registry → Google Cloud Run 순서로 배포합니다.

### DB(데이터베이스)

- **DB의 정확한 종류:** 표와 행·열로 데이터를 관리하고 SQL로 조회하는 **관계형 데이터베이스(RDBMS)**입니다.
- **DBMS 제품:** 오픈소스 관계형 데이터베이스인 **PostgreSQL 18**을 사용합니다. MySQL, MariaDB, MongoDB, Firebase Realtime Database를 주 업무 DB로 사용하는 구조가 아닙니다.
- **운영 서비스:** Google이 백업·패치·인스턴스 운영을 지원하는 관리형 DB 서비스인 **Google Cloud SQL for PostgreSQL**입니다.
- **현재 인스턴스:** `careflow-trial-20260915`, 서울 리전 `asia-northeast3`에서 실행되는 Cloud SQL 인스턴스입니다.
- **접속 방식:** 브라우저가 DB에 직접 접속하지 않고 Express 서버만 암호화된 연결 설정으로 접근합니다.
- **데이터 접근 도구:** 서버에서는 `pg`, 프런트엔드 프로젝트의 스키마·마이그레이션 도구로는 Drizzle ORM/Drizzle Kit가 포함되어 있습니다.
- **저장 범위:** 가상 병원, 가상 환자, 직원, 카메라·장치 관계, 낙상 의심 이벤트, 알림 처리 및 현장 조치 기록입니다.
- **분리 원칙:** 일반 사용자는 자신의 병원 데이터만 조회·기록하고, 전역 관리 기능은 별도의 관리자 검증을 거칩니다.

### 한 문장으로 요약

CareFlow는 **React·TypeScript로 만든 웹사이트**, **Node.js·Express로 만든 API 프로그램**, **그 프로그램을 실행하는 Google Cloud Run 서버리스 컨테이너 서버**, 그리고 **Google Cloud SQL에서 운영되는 PostgreSQL 18 관계형 DB**로 구성되어 있습니다.

## 4. 현재 배포 구성

| 구성요소 | 현재 상태 |
|---|---|
| 프런트엔드 | Cloud Run `careflow-dashboard2-web`, 리비전 `careflow-dashboard2-web-00002-8bq` |
| 공개 URL | <https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app> |
| 백엔드 | Cloud Run `careflow-backend-test`, 리비전 `careflow-backend-test-00031-wav` |
| 데이터베이스 | Cloud SQL `careflow-trial-20260915`, PostgreSQL 18, 서울 리전 `asia-northeast3` |
| 소스 저장소 | <https://github.com/qwertyyjh/careflow-dashboard2> |
| 검증 | 프런트엔드 공개 URL HTTP 200, 백엔드 `/health` 정상, 자동 테스트 199개 통과 |

## 5. 주요 데이터·보안 흐름

1. 사용자는 브라우저에서 Google Identity Platform으로 로그인합니다.
2. 프런트엔드는 인증 토큰을 포함해 같은 출처의 API 경로를 호출합니다.
3. 프런트엔드 서버가 요청을 Cloud Run 백엔드로 전달합니다.
4. 백엔드는 토큰, 활성 계정, 관리자 여부와 병원 소속을 확인합니다.
5. 허용된 요청만 Cloud SQL PostgreSQL에 접근하며 병원 단위로 데이터를 분리합니다.
6. Jetson 영상은 Tailscale·WebRTC/HLS 경로로 다루고, 낙상 관련 서버 기록에는 작은 이벤트 정보와 사람이 확인한 현장 조치만 저장합니다.

## 6. 해석 시 주의사항

- 화면과 데이터의 `SAMPLE/MOCKUP` 표시는 실제 환자 정보가 아닌 가상 데이터 범위를 뜻합니다.
- YOLOv8-Pose 결과는 최종 낙상 확정이 아니라 **낙상 의심** 신호입니다. 간호사의 현장 확인과 조치 기록이 필요합니다.
- 코드에 기능이 존재하는 것, Cloud Run이 정상인 것, Jetson 실장치에서 영상·알림이 연속 동작하는 것은 각각 별도의 검증 단계입니다.
- Cloud Run은 최소 인스턴스 0으로 설정할 수 있지만 Cloud Build, Artifact Registry, Cloud Run, Cloud SQL에는 사용량과 설정에 따라 비용이 발생할 수 있습니다.
