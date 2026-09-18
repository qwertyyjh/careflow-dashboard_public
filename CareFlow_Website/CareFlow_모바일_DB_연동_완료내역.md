# CareFlow SAMPLE / MOCKUP 대시보드 완료 내역

## 1. 이번 작업의 목표

CareFlow를 실환자 EMR을 대체하지 않는 **SAMPLE / MOCKUP 전용 EMR 보조 대시보드**로 구성했습니다. 데스크탑과 스마트폰에서 같은 데이터를 보고, SAMPLE 환자·활력징후·수액·복약·인수인계·알림을 Supabase DB에 입력하고 표로 확인하는 것이 목표입니다.

> 중요: 현재 사이트와 DB는 발표·학습용 SAMPLE / MOCKUP 데이터 전용입니다. 실환자 정보, 실직원 정보, 실제 처방·투약 정보는 입력하면 안 됩니다.

## 2. 완료한 웹사이트 기능

| 구분 | 완료 내용 |
| --- | --- |
| 상단 메뉴 | Main, Overview, Floor Map, Patients, Nurses, Input, Data Table, Settings 탭 제공 |
| 검색 | 병실·환자 코드·표시 이름을 기준으로 SAMPLE 환자 정보를 필터링 |
| 테마 | 라이트/다크 모드 전환 |
| 알림 | SAMPLE 알림 확인 처리와 미확인 수 집계 |
| 입력 | SAMPLE 환자, 활력징후, 수액, 복약, 인수인계, 알림 입력 폼 |
| 데이터 표 | 환자·활력징후·수액·복약·인수인계·알림을 탭별 표로 조회 |
| 실시간 반영 | Supabase Realtime 이벤트를 수신해 저장·변경 내용을 다시 불러옴 |
| 모바일 | 상단 검색과 아이콘 버튼을 그리드로 배치하고, 메뉴·표는 가로 스크롤을 지원해 겹침을 방지 |
| 레이아웃 기준 | 첨부한 `dashboard-share.html`의 카드형 Overview, 좌우형 Floor Map, 테이블/카드형 Patients, 2열 Nurses 구조를 SAMPLE / MOCKUP으로 재구성 |

## 3. 병동 시나리오

발표용 병동은 아래처럼 고정했습니다.

| 병실 | 인실 | 병상 수 |
| --- | ---: | ---: |
| SAMPLE 101호 | 4인실 | 4 |
| SAMPLE 102호 | 4인실 | 4 |
| SAMPLE 103호 | 4인실 | 4 |
| SAMPLE 201호 | 6인실 | 6 |
| SAMPLE 202호 | 6인실 | 6 |
| 합계 | 5개실 | 24 |

환자 입력 화면에서는 위 병실과 1~6번 SAMPLE 침상을 선택하도록 했습니다. 4인실의 5·6번 침상은 사용하지 않는 방식으로 발표 시나리오를 운영합니다.

## 4. Floor Map 화면

`dashboard-share.html`의 구성 방식을 반영했습니다.

- 왼쪽: SAMPLE 2D 병동 지도, 정상/주의/낙상위험 범례, 병실 카드
- 오른쪽: SAMPLE 미조치 실시간 알림 목록과 확인 버튼
- 병실 카드를 누르면 SAMPLE DB 표 화면으로 이동
- 실제 병동 도면, 카메라 좌표, 실시간 센서 위치는 구현 대상이 아니며 현재는 SAMPLE 발표용 안내 영역으로 명시

## 5. Supabase 연동 구조

| 화면 데이터 | Supabase 테이블 | 읽기/쓰기 조건 |
| --- | --- | --- |
| SAMPLE 환자 | `patients` | `data_origin = 'SAMPLE'` 행만 읽고 입력 |
| 활력징후 | `vital_signs` | SAMPLE 환자에 연결된 SAMPLE 메모만 입력 |
| 수액 | `infusion_records` | SAMPLE 수액명·메모만 입력 |
| 복약 | `medication_orders` | SAMPLE 약품명·용량·일정·메모만 입력 |
| 인수인계 | `handoff_notes` | SAMPLE 교대명·내용만 입력 |
| 알림 | `alarm_events` | SAMPLE 알림 종류·내용만 입력 및 확인 처리 |
| 근무자 | `staff` | SAMPLE 행 조회 전용 |

### 안전 장치

1. 모든 브라우저 조회는 `data_origin = 'SAMPLE'`으로 제한합니다.
2. 익명 브라우저 입력 정책도 `SAMPLE` 접두어와 SAMPLE 환자 연결을 확인합니다.
3. 서비스 역할 키는 웹사이트에 넣지 않았습니다. 브라우저에는 공개용 Supabase anon 연결 키만 사용합니다.
4. Realtime 구독 대상도 SAMPLE 화면에서 사용하는 테이블로 제한합니다.

## 6. 사용 방법

### SAMPLE 정보 입력

1. 상단 `Input` 또는 `+ SAMPLE 데이터 입력`을 누릅니다.
2. 입력 종류를 선택합니다. 예: `수액`, `복약`, `활력징후`.
3. 대상 SAMPLE 환자를 고르고 필요한 값을 입력합니다.
4. `SAMPLE DB에 저장`을 누릅니다.
5. `Data Table` 탭에서 해당 항목을 표로 즉시 확인합니다.

### SAMPLE 데이터 표 확인

1. 상단 `Data Table` 또는 표 아이콘을 누릅니다.
2. 환자/활력징후/수액/복약/인수인계/알림 중 원하는 표를 누릅니다.
3. 스마트폰에서는 표를 좌우로 밀어 모든 열을 확인합니다.

## 7. 재사용 체크리스트

- [ ] 모든 표시값이 SAMPLE 또는 MOCKUP임을 확인한다.
- [ ] 실환자 개인정보와 실제 처방·투약 정보가 없는지 확인한다.
- [ ] PC에서 Input → 저장 → Data Table 표시를 확인한다.
- [ ] 스마트폰에서 메뉴 가로 스크롤, 입력 폼 세로 배치, 표 가로 스크롤을 확인한다.
- [ ] 라이트·다크 모드에서 텍스트와 경고 색의 대비를 확인한다.
- [ ] Supabase RLS가 `data_origin = 'SAMPLE'` 입력·조회만 허용하는지 확인한다.

## 8. 관련 파일

- `app/page.tsx`: 반응형 CareFlow 화면, 입력 폼, DB 표, Supabase Realtime
- `app/globals.css`: 데스크탑/모바일/라이트/다크 레이아웃
- `app/supabase-client.ts`: 브라우저용 공개 Supabase anon 연결
- `db/sample-mockup-realtime.sql`: SAMPLE 조회·알림 확인·Realtime 정책 기록
- `db/sample-mockup-input.sql`: SAMPLE 입력·병동 시나리오 정책 기록

## 9. 검증 기록

| 검증 항목 | 결과 |
| --- | --- |
| 코드 빌드 및 자동 렌더링 테스트 | 통과 (`npm test`, 2개 테스트) |
| ESLint | 통과 (`npm run lint`) |
| 코드 변경 공백 검사 | 통과 (`git diff --check`) |
| SAMPLE 환자 입력 | 공개 anon API로 `201 Created` 확인 |
| 활력징후·수액·복약·인수인계·알림 입력 | 각 공개 anon API 입력이 모두 `201 Created` 확인 |
| RLS 정책 | `data_origin = 'SAMPLE'` 및 SAMPLE 접두어 조건의 익명 입력 정책 확인 |
| Supabase 보안 Advisor | 보안 경고 0건 |
| 병상 시나리오 | SAMPLE 101·102·103호(4인실), 201·202호(6인실) 화면 고정 표시 |
| Sites 배포 | 버전 10, 비공개 배포 성공 |

직접 API 검증을 위해 생성한 행은 모두 `SAMPLE MOCKUP API 검증`으로 명시된 발표용 데이터입니다.
