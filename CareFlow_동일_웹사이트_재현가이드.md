# CareFlow SAMPLE/MOCKUP 대시보드 재현 가이드

## 목적과 보안 기준

- 요양병원 EMR **보조** 대시보드의 발표용 SAMPLE/MOCKUP 구현이다.
- Supabase 내부 테이블·열 이름은 영어, 화면 문구는 한국어로 유지한다.
- QR에는 식별정보를 넣지 않고, 실제 환자·수납·연락처는 입력하거나 저장하지 않는다.
- 브라우저에는 Supabase `anon` 키만 사용하며 `service_role` 키는 절대 넣지 않는다.

## 화면 구조

1. 상단 고정 헤더: CareFlow 로고, 연결 상태, 검색, 입력·표·테마 버튼, 가로 스크롤 메뉴.
2. `Main`: 안전 알림, 모니터링 환자, 수액·복약·활력징후 요약, 근무자, 병실 현황.
3. `Overview`/`Floor Map`: 4인실 3개(101·102·103)와 6인실 2개(201·202), 총 24병상.
4. `Patients`: 동일한 Supabase SAMPLE 환자 표·카드 보기.
5. `Input`: 환자·활력징후·수액·복약·인수인계·알림 입력과 환자 관리.
6. `Data Table`: 환자·활력징후·수액·복약·인수인계·알림을 표로 조회.
7. `Excel`: 치료·수납 입력, XLSX 생성, Storage 보관함 목록·다운로드.

## 반응형 규칙

- 데스크탑: 병렬 카드/표를 사용한다.
- 760px 이하: 헤더를 한 열 그리드로 전환하고, 검색창은 `minmax(0,1fr)`, 원형 버튼은 고정 폭으로 둔다. 절대 배치를 쓰지 않아 아이콘·검색창 겹침을 막는다.
- 상단 헤더와 검색창은 `position: sticky; top: 0; z-index: 30`으로 스크롤 중에도 유지한다.
- 데이터 표는 가로 스크롤을 제공하고, 환자 관리 표는 라벨이 있는 세로 카드로 전환한다.
- 간격 토큰은 `--careflow-shape-gap` 하나를 사용해 카드·섹션·2열 영역 모두 같은 여백을 유지한다.
- `Overview` 상단 4개 요약 카드는 `minmax(184px, 1fr)` 높이 규칙으로 동일하게 맞추고, 병실 5개 카드는 동일한 `88px` 높이와 `--careflow-shape-gap` 간격으로 배치한다. 모바일에서는 병실 카드를 한 열로 전환해 잘림과 겹침을 방지한다.

## 환자 관리 기능

`Input` 화면 아래의 **SAMPLE 환자·병실 순서 관리**에서 다음을 제공한다.

- 환자 추가: SAMPLE 코드·표시 이름·병동·병실·침상·특이사항을 입력한다.
- 병실 변경: 4인실은 1~4번, 6인실은 1~6번만 허용하고, 이미 사용 중인 침상은 저장하지 않는다.
- 순서 변경: 위로/아래로 버튼이 `display_order`를 서로 바꾼다.
- 삭제: `deleted_at`을 기록하는 논리 삭제다. 관련 SAMPLE 기록은 보존되고 화면 목록에서만 숨는다.

## Supabase 구성

| 용도 | 테이블/저장소 | 핵심 필드 |
| --- | --- | --- |
| 환자 | `patients` | `data_origin`, `display_order`, `deleted_at` |
| 의료 기록 | `vital_signs`, `infusion_records`, `medication_orders`, `handoff_notes`, `alarm_events` | `data_origin='SAMPLE'` |
| 엑셀 | `sample_therapy_schedule_entries`, `sample_billing_records`, `sample_export_files` | 생성·수정 시각 |
| 파일 | `sample-exports` Storage | `SAMPLE/` 경로만 사용 |

적용 SQL은 [db/sample-patient-management.sql](db/sample-patient-management.sql)에 있다. RLS는 SAMPLE 행만 읽기·쓰기하도록 두며, 실제 운영 전환 시에는 Supabase Auth, 직원 역할별 정책, 감사 로그, 별도 비밀키 서버를 추가해야 한다.

## 재현 순서

1. `npm install` 후 `.env`에 **anon 키만** 넣는다.
2. Supabase에서 기존 SAMPLE 스키마를 적용하고 `db/sample-patient-management.sql`을 실행한다.
3. `npm run dev`로 PC와 모바일 폭에서 확인한다.
4. `npm run lint`, `npm test`, `git diff --check`를 통과시킨다.
5. 배포 전 실제 데이터·키·파일이 들어 있지 않은지 재검토한다.

## 이번 작업 완료 내역

- 환자 추가, 중복 침상 방지, 병실·침상 변경, 순서 이동, 논리 삭제를 구현했다.
- 목록 조회가 `display_order` 순서 및 `deleted_at IS NULL` 조건을 사용하도록 바꿨다.
- 데스크탑과 모바일의 환자 관리 UI에 같은 데이터와 기능을 제공한다.
- 공유용 정적 파일은 [CareFlow_SAMPLE_공유용_대시보드.html](CareFlow_SAMPLE_공유용_대시보드.html)이며 Supabase 키·실제 DB 연결이 없다.
- Overview 카드 크기·간격 보정: 데스크탑 4개 요약 카드와 5개 병실 카드에 동일한 높이·간격 규칙을 반영했고, 모바일에서는 병실 카드를 한 열로 정렬하도록 갱신했다.

## 실제 사이트와 동일한 HTML 공유본

- [CareFlow_웹사이트_100퍼센트_동일본.html](CareFlow_웹사이트_100퍼센트_동일본.html)은 현재 배포된 CareFlow 사이트를 iframe으로 표시한다.
- 따라서 원본 사이트의 디자인, 데스크탑·모바일 반응형 레이아웃, 라이트·다크 모드, 전체 탭, SAMPLE 환자 관리, Supabase 실시간 연동을 동일하게 유지한다.
- 이 HTML은 인터넷 연결이 필요하다. 완전 오프라인 단일 HTML로 만들 경우 Supabase 실시간 연결과 서버 기능을 그대로 유지할 수 없으므로, 원본과 100% 동일한 동작을 보장할 수 없다.
- 인증 오류가 발생하는 환경에서는 [CareFlow_SAMPLE_공유용_대시보드_3_오류수정본.html](CareFlow_SAMPLE_공유용_대시보드_3_오류수정본.html)을 사용한다. 인증 페이지를 iframe에 넣지 않고 새 탭에서 원본 사이트를 열어 `auth.openai.com`의 iframe 연결 거부를 피한다.

## 독립형 SAMPLE/MOCKUP HTML 공유본

- [CareFlow_SAMPLE_공유용_대시보드_독립형_목업.html](CareFlow_SAMPLE_공유용_대시보드_독립형_목업.html)은 배포 사이트·iframe·Supabase에 연결하지 않는 단일 HTML 파일이다.
- 화면은 CareFlow의 SAMPLE/MOCKUP 디자인 구조를 반영하며, 메뉴 이동, 라이트·다크 모드, 검색, 알림 확인, 환자 추가·삭제·순서 변경, 숫자 입력, 표 화면, 엑셀 작업 버튼이 브라우저 안에서 반응한다.
- 입력·삭제·순서 변경은 새로고침 전까지의 브라우저 메모리에서만 동작한다. 새로고침하면 초기 SAMPLE 데이터로 돌아가며 실제 환자 정보나 실제 업무 기록은 저장하지 않는다.
- `SAMPLE XLSX 목업 생성`은 발표용 반응 확인 버튼이며 실제 XLSX 파일 생성·다운로드·DB 저장은 하지 않는다. 실제 연동이 필요한 경우에는 원본 웹사이트와 Supabase 연결판을 별도로 사용한다.
- 따라서 팀원에게 공유할 때는 인터넷·로그인·Supabase 권한이 필요 없는 독립형 목업 파일을 사용한다.

## 검증 기록

- `npm run lint` 통과
- `npm test` 통과: 빌드 및 렌더링 테스트 2/2
- `git diff --check` 통과
