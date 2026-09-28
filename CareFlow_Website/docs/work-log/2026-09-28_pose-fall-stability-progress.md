# 2026-09-28 낙상 감지·영상 안정화 진행 기록

## 요청

- 가림·화면 잘림이 있어도 보이는 신체 관절을 스켈레톤으로 표시한다.
- 침대 밖 바닥에 누운 상태가 3초 지속되면 낙상 의심 이벤트를 만들고 알림으로 전달한다.
- 실시간 영상 연결과 화면 표시 끊김을 줄인다.
- Cloud SQL 저장 구조, 사이트 배포, GitHub Main 동기화를 마친다.

## 반영한 코드

- 부분 프레임 인물의 관절을 표시·기하 판정 경로에 전달하도록 Jetson 추론 검증을 완화했다. 표시용 짧은 관절 보정은 판정 입력과 분리했다.
- 침대·제외 구역 밖에서 인물 상자가 낮고 넓게 잡히는 부분 가림 상황을 바닥 눕기 보조 단서로 추가했다. 기존 3초 지속 조건은 유지한다.
- 입력 FPS 및 단계별 추론 지표를 보강하고, overlay가 단기간 추론 공백을 견디도록 했다.
- 낙상 전후 무음 GIF/MP4를 `fall_events`에 저장·조회하는 경로와 크기 제한 마이그레이션을 반영했다.

## 확인된 결과

- 로컬 웹 앱 `npm run build` 성공.
- Jetson Python 소스 `py_compile` 성공, `git diff --check` 통과.
- Cloud SQL Studio의 승인 계정으로 `careflow` DB를 확인했다. `public.fall_events`에는 `evidence_gif`와 `evidence_mp4` 열, 각각 3 MiB·5 MiB 제한 제약, 열 설명이 있다. 테이블 소유자는 `postgres`다.
- Cloud SQL 미디어 열 마이그레이션은 Google Cloud Cloud SQL Studio에서 적용·확인했다. `careflow` DB 연결은 백엔드 후보 `/health/db`에서 정상 응답했다.
- 백엔드 revision `careflow-backend-test-00042-viy`와 웹 revision `careflow-dashboard2-web-00079-tot`이 Ready다. 웹 기본 트래픽을 `00079-tot`에 100% 전환했고, 요청한 공개 URL은 HTTP 200을 반환한다. 연결된 백엔드 `/health/db`도 `required_tables: true`를 반환한다. 로그인 없이 호출한 인증 API가 HTTP 401인 것은 확인했으며, 로그인한 실제 화면과 이벤트 요청은 확인하지 못했다.

## 적용 한계와 대기 작업

- 부분 가림 바닥 판정은 화면상 인물 상자 종횡비·위치와 보호 구역으로 추정하는 보조 휴리스틱이다. 웅크림·앉기·가림이 심한 장면의 오탐/미탐을 실제 Jetson에서 검증하지 않았다. 숨겨진 신체를 모델이 항상 복원한다고 보장할 수 없다.
- Jetson 장치에는 소스를 설치하거나 서비스를 재시작하지 않았다. 실제 낙상 동작 대신 안전한 눕기 시연으로 3초 유지, 이벤트 생성, 서버 저장, 화면 알림을 각각 확인해야 한다.
- 저장소의 현장 확인 기준은 Jetson 서비스/모델, 안전 구역, 3초 낙상·복귀, 이벤트 전달, Safari·Chrome 영상 연속성을 점검하도록 요구한다. 사용자 요청으로 웹 트래픽을 공개 revision으로 전환했지만, Jetson 터미널 자동 조작이 안전 정책으로 차단되어 이 현장 검증은 아직 못 했다.
- GCP CLI로 확인한 결제 계정은 열려 있고 프로젝트 결제 연결도 켜져 있다. 이는 무료 크레딧 잔액 또는 청구액 0원을 증명하지 않는다. Chrome에서 Billing을 열었으나 현재 연결된 `yangjeehoo0925@gmail.com` 계정은 프로젝트 조회 권한이 없어, 승인 계정의 평가판 잔액을 확인하지 못했다.
- 소스 커밋 `9badf23`과 배포 기록 커밋 `f5f1cbc`를 GitHub `main`에 push했다. 공개 트래픽은 `careflow-dashboard2-web-00079-tot`으로 전환했다. 기존 revision `00051-zgc`는 0%로 남겨 롤백할 수 있다.

## 재개 조건

1. Chrome에서 `smarthrd12345@gmail.com` 계정으로 Billing 무료 평가판 잔액·종료일을 확인한다.
2. Jetson 현장 확인 절차에 따라 안전한 눕기 시연으로 3초 판정부터 저장·알림까지 확인하고, Safari·Chrome에서 영상과 overlay 회복을 확인한다.
3. 안전한 Jetson 눕기 시연, 알림·DB 저장, Safari·Chrome 영상 확인을 진행한다. 문제가 있으면 기존 웹 revision `00051-zgc`로 트래픽을 되돌린다.
