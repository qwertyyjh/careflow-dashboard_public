# CareFlow SAMPLE DB 초보자 안내서

> 작성 기준: 2026-08-20 · Supabase 프로젝트 `xdkomxuskhhgubzkfppr` · `public` 스키마
>
> 이 문서는 실환자용 운영 DB 설명서가 아닙니다. 현재 CareFlow는 SAMPLE/MOCKUP 데이터만 다루며, 실제 환자·직원 정보를 입력하면 안 됩니다.

## 1. 먼저 알아둘 핵심

CareFlow DB는 “환자 한 명을 중심으로 여러 기록을 연결하는 구조”입니다.

![CareFlow SAMPLE DB 관계도](assets/careflow-db-overview.svg)

### 한눈에 보는 상태

| 항목 | 현재 확인값 | 쉬운 뜻 |
|---|---:|---|
| Supabase 프로젝트 | `xdkomxuskhhgubzkfppr` | Safari에서 열어 둔 프로젝트와 앱이 같은 DB를 사용함 |
| 리전 | `ap-northeast-1` | 일본 도쿄 리전 |
| DB 상태 | `ACTIVE_HEALTHY` | Supabase 프로젝트 자체는 정상 상태 |
| PostgreSQL | `17.6.1.155` | DB 엔진 버전 |
| 공개 접근 | publishable/anon 키 | 브라우저에서 SAMPLE 정책 범위만 접근 |
| 테이블 수 | 13개 | 기본 업무 10개 + SAMPLE 확장 3개 |
| RLS | 13개 모두 활성화 | 행 단위 접근 정책이 켜져 있음 |
| 현재 SAMPLE 행 | 20행 | 환자 4, 직원 3, 알림 4, 활력 2, 수액 2, 복약 2, 인수인계 2, XLSX 목록 1 등 |

## 2. 데이터가 이동하는 흐름

```mermaid
flowchart LR
  A[CareFlow 입력 화면] --> B{SAMPLE 조건 확인}
  B -->|통과| C[(Supabase public)]
  B -->|실패| D[오류 코드 + 한국어 설명]
  C --> E[Overview / Patients / Data Table]
  C --> F[Realtime 변경 알림]
  C --> G[Excel 작업공간]
```

정리하면 다음과 같습니다.

1. 사용자가 웹 화면에서 SAMPLE 값을 입력합니다.
2. 브라우저가 `data_origin = 'SAMPLE'`과 `SAMPLE` 접두어 정책을 함께 보냅니다.
3. DB의 RLS와 CHECK 제약조건이 한 번 더 검사합니다.
4. 통과하면 저장되고, 화면 카드·표·알림에 다시 반영됩니다.
5. 실패하면 화면에 오류 코드와 한국어 뜻이 표시됩니다.

## 3. 테이블 전체 요약

행 수는 `data_origin = 'SAMPLE'`인 현재 행만 센 값입니다.

| 테이블 | 현재 SAMPLE 행 | 화면에서 하는 일 | 초보자식 설명 |
|---|---:|---|---|
| `patients` | 4 | 환자·병실·침상 관리 | 환자 기본 카드 |
| `staff` | 3 | 간호 스테이션 | SAMPLE 직원과 역할 |
| `qr_tokens` | 0 | QR 진입 기반 | 개인정보 대신 토큰 해시 보관 |
| `vital_signs` | 2 | 활력징후 | 체온·혈압·맥박·산소포화도 |
| `infusion_records` | 2 | 수액 | 총량·잔량·속도·상태 |
| `medication_orders` | 2 | 복약 | 약품·용량·경로·일정 |
| `alarm_rules` | 0 | 알림 조건 | 어떤 상황에 알릴지 정의 |
| `alarm_events` | 4 | 알림 센터 | 실제 발생한 SAMPLE 알림 |
| `handoff_notes` | 2 | 인수인계 | 교대 때 전달할 내용 |
| `audit_events` | 0 | 감사 기록 기반 | 누가 무엇을 했는지 남기는 자리 |
| `sample_therapy_schedule_entries` | 0 | Excel 치료 일정 | SAMPLE 물리치료 시간표 |
| `sample_billing_records` | 0 | Excel 수납 기록 | SAMPLE 금액·수납 상태 |
| `sample_export_files` | 1 | Excel 보관함 | 생성된 XLSX 파일의 목록 |

### 행 수 그래프

```mermaid
xychart-beta
  title "현재 SAMPLE 행 수"
  x-axis [patients, staff, vital, infusion, medication, handoff, alarms, exports]
  y-axis "행 수" 0 --> 4
  bar [4, 3, 2, 2, 2, 2, 4, 1]
```

## 4. 테이블별 컬럼 사전

### 4.1 `patients` — 환자 기본정보

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 환자 행의 고유 ID |
| `patient_code` | text | 화면에 표시하는 SAMPLE 환자 코드 |
| `display_name` | text | SAMPLE 표시 이름 |
| `birth_year` | smallint | 출생연도 자리; 현재 화면 입력에는 사용하지 않음 |
| `gender` | text | `미상`, `남`, `여` 중 하나 |
| `ward` | text | 병동 |
| `room` | text | 병실 |
| `bed` | text | 침상 번호 |
| `status` | text | `입원`, `전원`, `퇴원` 중 하나 |
| `emergency_note` | text | SAMPLE 특이사항 |
| `created_at` / `updated_at` | timestamptz | 생성·수정 시각 |
| `data_origin` | text | `SAMPLE` 또는 `REAL`; 현재 앱은 SAMPLE만 사용 |
| `display_order` | integer | 화면 목록 순서 |
| `deleted_at` | timestamptz | 논리 삭제 시각; 실제 행은 지우지 않음 |

> 이번 오류의 원인: 웹 코드가 `SAMPLE 입원`을 보냈지만 DB의 `status` 허용값은 `입원·전원·퇴원`뿐이었습니다. 현재 코드는 `입원`을 저장하고 화면에서만 SAMPLE 표식을 붙입니다.

### 4.2 `staff` — 직원

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 직원 고유 ID |
| `auth_user_id` | uuid, nullable | Supabase 로그인 사용자 연결 ID |
| `display_name` | text | 표시 이름 |
| `role` | text | `의사`, `간호사`, `간호조무사`, `관리자` |
| `active` | boolean | 현재 활성 여부 |
| `created_at` | timestamptz | 생성 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.3 `qr_tokens` — QR 접근 토큰

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 토큰 행 ID |
| `patient_id` | uuid | 어느 환자용 토큰인지 |
| `token_hash` | text | QR 원문 대신 저장하는 해시 |
| `expires_at` / `revoked_at` | timestamptz | 만료·폐기 시각 |
| `last_scanned_at` | timestamptz | 마지막 스캔 시각 |
| `created_at` | timestamptz | 생성 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.4 `vital_signs` — 활력징후

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 측정 행 ID |
| `patient_id` | uuid | 측정 대상 환자 |
| `recorded_by` | uuid, nullable | 기록한 직원 |
| `measured_at` | timestamptz | 측정 시각 |
| `temperature_c` | numeric(4,1), nullable | 체온; 25~45 범위 |
| `systolic_bp` / `diastolic_bp` | smallint, nullable | 수축기·이완기 혈압 |
| `pulse` | smallint, nullable | 맥박 |
| `oxygen_saturation` | numeric(5,2), nullable | 산소포화도 |
| `note` | text, nullable | SAMPLE 측정 메모 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.5 `infusion_records` — 수액

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 수액 기록 ID |
| `patient_id` | uuid | 대상 환자 |
| `recorded_by` | uuid, nullable | 기록 직원 |
| `fluid_name` | text | 수액 이름 |
| `total_volume_ml` | integer | 전체 용량 |
| `remaining_volume_ml` | integer, nullable | 남은 용량 |
| `rate_ml_per_hour` | numeric(8,2), nullable | 시간당 속도 |
| `started_at` / `expected_end_at` | timestamptz, nullable | 시작·예상 종료 |
| `status` | text | `예정`, `진행중`, `완료`, `중단` |
| `note` / `created_at` | text/timestamptz | 메모·생성 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.6 `medication_orders` — 복약

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 복약 지시 ID |
| `patient_id` | uuid | 대상 환자 |
| `medication_name` | text | 약품명 |
| `dose` | text | 용량 |
| `route` | text | 투여 경로 |
| `schedule_text` | text | 복약 일정 |
| `next_due_at` | timestamptz, nullable | 다음 복약 예정 시각 |
| `status` | text | `복용예정`, `복용완료`, `보류`, `중단` |
| `prescribed_by` | uuid, nullable | 처방 직원 |
| `note` / `created_at` | text/timestamptz | 메모·생성 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.7 `alarm_rules` — 알림 규칙

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 규칙 ID |
| `patient_id` | uuid, nullable | 특정 환자 규칙; 비어 있으면 공통 규칙 가능 |
| `alarm_type` | text | 수액·복약·체온·활력징후·인수인계 |
| `threshold` | numeric, nullable | 숫자 기준값 |
| `schedule_text` | text, nullable | 시간 조건 |
| `severity` | text | 정보·주의·긴급 |
| `enabled` | boolean | 규칙 켜짐 여부 |
| `created_at` / `data_origin` | timestamptz/text | 생성 시각·SAMPLE 구분 |

### 4.8 `alarm_events` — 발생 알림

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 알림 ID |
| `patient_id` | uuid | 대상 환자 |
| `rule_id` | uuid, nullable | 발생시킨 규칙 |
| `alarm_type` | text | 알림 종류 |
| `message` | text | 화면에 보여줄 내용 |
| `severity` | text | 정보·주의·긴급 |
| `occurred_at` | timestamptz | 발생 시각 |
| `acknowledged_at` / `acknowledged_by` | timestamptz/uuid, nullable | 확인 시각·확인 직원 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.9 `handoff_notes` — 인수인계

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 인수인계 ID |
| `patient_id` | uuid | 대상 환자 |
| `author_id` | uuid, nullable | 작성 직원 |
| `shift_name` | text | 오전·오후 등 교대 이름 |
| `content` | text | 전달 내용 |
| `priority` | text | 일반·중요·긴급 |
| `created_at` | timestamptz | 작성 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.10 `audit_events` — 감사 기록

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 감사 행 ID |
| `actor_id` | uuid, nullable | 행동한 직원 |
| `patient_id` | uuid, nullable | 관련 환자 |
| `action` | text | 수행한 행동 |
| `target_table` / `target_id` | text/uuid, nullable | 대상 테이블·행 |
| `created_at` | timestamptz | 기록 시각 |
| `data_origin` | text | SAMPLE/REAL 구분 |

### 4.11 `sample_therapy_schedule_entries` — SAMPLE 치료 일정

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 일정 ID |
| `data_origin` | text | 반드시 SAMPLE |
| `patient_id` | uuid | 대상 환자 |
| `schedule_date` / `time_slot` | date/time | 치료 날짜·시간 |
| `bed_number` | smallint | 1~6번 침상 |
| `therapy_type` | text | SAMPLE 물리치료 등 |
| `status` | text | SAMPLE로 시작하는 상태 |
| `note` | text | SAMPLE 메모 |
| `created_at` / `updated_at` | timestamptz | 생성·수정 시각 |

### 4.12 `sample_billing_records` — SAMPLE 수납

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 수납 ID |
| `data_origin` | text | 반드시 SAMPLE |
| `patient_id` | uuid | 대상 환자 |
| `billing_date` | date | 수납 날짜 |
| `item_name` | text | SAMPLE 수납 항목 |
| `amount_won` | numeric(12,0) | 금액; 0 이상 |
| `payment_status` | text | SAMPLE 수납 상태 |
| `note` | text | SAMPLE 메모 |
| `created_at` / `updated_at` | timestamptz | 생성·수정 시각 |

### 4.13 `sample_export_files` — SAMPLE XLSX 목록

| 컬럼 | 형식 | 의미 |
|---|---|---|
| `id` | uuid | 파일 목록 ID |
| `data_origin` | text | 반드시 SAMPLE |
| `file_name` | text | SAMPLE로 시작하는 파일명 |
| `export_type` | text | physical_therapy·billing·patient_status·medication_infusion |
| `storage_bucket` | text | `sample-exports` |
| `storage_path` | text | `SAMPLE/`로 시작하는 경로 |
| `file_size_bytes` | bigint | 파일 크기 |
| `created_at` / `updated_at` | timestamptz | 생성·수정 시각 |
| `created_by` / `last_edited_by` | text | SAMPLE 작업 주체 |
| `note` | text | SAMPLE 설명 |
| `workbook_metadata` | jsonb | XLSX 생성 메타데이터 |

## 5. RLS를 아주 쉽게 이해하기

RLS(Row Level Security)는 “DB 문을 열어 두더라도 어떤 행까지 볼 수 있는지”를 정하는 안전장치입니다.

| 접근 주체 | 허용 범위 | 예 |
|---|---|---|
| 익명 브라우저(`anon`) | SAMPLE 행만 | `data_origin = 'SAMPLE'` |
| 익명 브라우저 입력 | SAMPLE 접두어 조건까지 충족 | 환자 코드·이름·병동·병실·침상은 모두 `SAMPLE`로 시작 |
| 로그인 직원(`authenticated`) | 활성 직원 정책에 맞는 업무 데이터 | `staff.auth_user_id = auth.uid()`와 `active = true` |
| REAL 데이터 | 현재 화면의 입력 대상 아님 | 실제 운영 전에는 별도 인증·권한 설계 필요 |

현재 확인된 중요한 정책은 다음과 같습니다.

- `patients`는 익명 사용자가 SAMPLE 환자만 조회·추가·수정할 수 있습니다.
- `alarm_events`는 익명 사용자가 SAMPLE 알림만 조회·추가·확인 처리할 수 있습니다.
- 직원용 로그인 정책도 존재하지만, 현재 공개 SAMPLE 화면은 익명 SAMPLE 정책으로 동작합니다.
- 서비스 역할 키(`service_role`)는 브라우저 코드에 넣지 않았습니다.

## 6. 제약조건 때문에 저장이 실패하는 경우

오류가 나면 빨간 글씨에 다음처럼 표시됩니다.

```text
오류 코드 23514(데이터 제약조건 위반): 환자 상태 값은 입원·전원·퇴원 중 하나여야 합니다.
```

| 코드 | 한국어 의미 | 자주 생기는 원인 |
|---|---|---|
| `23514` | 데이터 제약조건 위반 | 허용 목록 밖의 상태·값 입력 |
| `23505` | 중복 데이터 오류 | 이미 등록된 환자 코드·고유 파일명 사용 |
| `23503` | 연결된 데이터가 없어 저장할 수 없음 | 존재하지 않는 환자 ID로 기록 저장 |
| `42501` | DB 권한 없음 | RLS 또는 권한 정책이 허용하지 않음 |
| `PGRST116` | 조회 결과가 없음 | 단일 행을 기대했지만 결과가 없음 |

## 7. 무료 요금제 50% 이내 사용을 위한 운영 규칙

현재 커넥터에서는 Supabase의 월간 대역폭·Storage·MAU 사용량을 직접 읽을 수 없으므로 “현재 정확히 몇 %”라고 단정할 수 없습니다. 대신 이번 작업과 앱의 운영 범위를 다음처럼 제한했습니다.

```mermaid
flowchart TD
  A[입력] --> B[SAMPLE 접두어 검사]
  B --> C[기존 public 테이블에 한 건 저장]
  C --> D[화면 새로고침/Realtime 반영]
  B -->|실패| E[저장하지 않고 오류 표시]
  F[대량 시드·새 테이블·반복 업로드 금지] -.-> C
```

- 기존 13개 테이블만 사용합니다.
- SAMPLE 행만 추가합니다. REAL 환자 정보는 저장하지 않습니다.
- 환자 한 건 입력은 `patients` 한 행만 추가합니다.
- 반복 클릭을 막는 저장 중 상태를 유지합니다.
- XLSX는 꼭 필요할 때만 만들고, Storage에 반복 업로드하지 않습니다.
- 기존 데이터 삭제 대신 `deleted_at` 논리 삭제를 사용합니다.
- 무료 한도 수치 확인이 필요하면 Supabase Dashboard의 `Settings → Usage`에서 대역폭·Storage·MAU를 확인해야 합니다.

## 8. 화면별로 어떤 테이블을 보는가

| 화면 | 주로 읽는 테이블 | 저장하는 테이블 |
|---|---|---|
| Main / Overview | `patients`, `staff`, `alarm_events`, `vital_signs`, `infusion_records`, `medication_orders` | 없음 또는 알림 확인 시 `alarm_events` |
| Patients | `patients` | `patients` |
| Input - 환자 | `patients` | `patients` |
| Input - 활력징후 | `patients` | `vital_signs` |
| Input - 수액 | `patients` | `infusion_records` |
| Input - 복약 | `patients` | `medication_orders` |
| Input - 인수인계 | `patients` | `handoff_notes` |
| Input - 알림 | `patients` | `alarm_events` |
| Data Table | 위 업무 테이블 전체 | 없음 |
| Excel | `patients`, `vital_signs`, `infusion_records`, `medication_orders`, `sample_therapy_schedule_entries`, `sample_billing_records` | `sample_therapy_schedule_entries`, `sample_billing_records`, `sample_export_files` |

## 9. 사용자가 실제로 입력할 때의 안전한 예

| 입력 칸 | 안전한 SAMPLE 예 |
|---|---|
| 환자 코드 | `SAMPLE-P-008` |
| 표시 이름 | `SAMPLE 샘플환자 H` |
| 병동 | `SAMPLE 요양병동` |
| 병실 | `SAMPLE 202` |
| 침상 | `SAMPLE 1` |
| 특이사항 | `SAMPLE MOCKUP 특이사항 없음` |
| 상태 | 화면에서 자동 저장되는 `입원` |

실제 이름, 주민등록번호, 생년월일, 전화번호, 주소, 진료기록은 이 SAMPLE DB에 입력하지 마십시오.

## 10. 데스크탑에서 사용하는 순서

### 10.1 웹페이지 열기

1. Safari 또는 Chrome을 엽니다.
2. [CareFlow 웹페이지](https://careflow-dashboard.abraham0925.chatgpt.site)를 엽니다.
3. 화면 왼쪽의 `SAMPLE / MOCKUP 모드` 표시를 확인합니다.
4. 실제 환자 이름이 아니라 `SAMPLE 샘플환자` 형식의 데이터만 사용합니다.

데스크탑에서는 위쪽 메뉴가 한 줄로 보입니다.

```text
Main · Overview · Floor Map · Patients · Nurses · Input · Data Table · Excel · Settings
```

### 10.2 데스크탑에서 환자 추가하기

1. 위쪽 메뉴에서 `Input`을 누릅니다.
2. 입력 카드의 `환자` 탭을 선택합니다.
3. 다음처럼 SAMPLE 값을 입력합니다.

   | 입력 칸 | 예시 |
   |---|---|
   | 환자 코드 | `SAMPLE-P-008` |
   | 표시 이름 | `SAMPLE 샘플환자 H` |
   | 병동 | `SAMPLE 요양병동` |
   | 병실 | `SAMPLE 202호 · 6인실` |
   | 침상 번호 | `1` |
   | 특이사항 | `SAMPLE MOCKUP 특이사항 없음` |

4. `SAMPLE DB에 저장`을 누릅니다.
5. 성공 문구를 확인합니다.
6. `Patients` 또는 `Data Table`에서 새 환자가 보이는지 확인합니다.

### 10.3 데스크탑에서 환자 편집·순서 변경·삭제하기

`Patients` 메뉴의 `SAMPLE 환자·병실 순서 관리` 표에서 작업합니다.

| 하고 싶은 일 | 화면 조작 | DB에서 일어나는 일 |
|---|---|---|
| 병실·침상 편집 | 값을 바꾸고 `저장` | `patients.room`, `patients.bed` 수정 |
| 목록 순서 올리기 | `↑ 위로` | 두 환자의 `display_order` 교환 |
| 목록 순서 내리기 | `↓ 아래` | 두 환자의 `display_order` 교환 |
| 환자 삭제 | `SAMPLE 삭제` → 확인 | `deleted_at` 기록 후 화면에서 숨김 |

삭제는 행을 완전히 없애는 것이 아니라 기록을 남기는 “논리 삭제”입니다.

```mermaid
sequenceDiagram
  participant U as 사용자
  participant W as CareFlow 웹페이지
  participant R as Supabase RLS
  participant P as patients 테이블
  U->>W: SAMPLE 환자 입력 또는 편집
  W->>R: SAMPLE 조건과 값 전송
  R->>P: 허용된 행만 INSERT/UPDATE
  P-->>W: 저장 결과
  W-->>U: 성공 또는 오류 코드+한국어 설명
```

## 11. 모바일에서 사용하는 순서

### 11.1 모바일 웹페이지 열기

1. iPhone 또는 Android의 Safari/Chrome에서 [CareFlow 웹페이지](https://careflow-dashboard.abraham0925.chatgpt.site)를 엽니다.
2. 세로 화면에서는 메뉴와 카드가 위아래로 쌓입니다.
3. 표가 좁으면 표 영역을 좌우로 밀어 열을 확인합니다.
4. 오른쪽 위 `+` 버튼은 입력, 표 모양 버튼은 `SAMPLE DB 표`, 달 모양 버튼은 테마 전환입니다.

### 11.2 모바일에서 환자 추가하기

1. 오른쪽 위 `+` 또는 `+ SAMPLE 데이터 입력`을 누릅니다.
2. `환자` 탭을 선택합니다.
3. 입력 칸을 위에서 아래로 채웁니다.
4. 화면을 위로 밀어 `SAMPLE DB에 저장` 버튼을 누릅니다.
5. 성공 문구를 확인한 뒤 `Patients` 또는 `Data Table`로 이동합니다.

저장 성공 문구가 보이기 전에는 입력이 끝난 것으로 보지 않습니다. 입력 중 새로고침하면 저장하지 않은 값이 사라질 수 있습니다.

### 11.3 모바일에서 환자 편집·삭제하기

1. `Patients` 메뉴로 이동합니다.
2. 해당 환자 행을 찾습니다.
3. 병실·침상 값을 바꾼 뒤 행 안의 `저장`을 누릅니다.
4. 순서를 바꾸려면 `↑ 위로` 또는 `↓ 아래`를 누릅니다.
5. 삭제하려면 `SAMPLE 삭제`를 누르고 확인 창에서 다시 확인합니다.

## 12. 데스크탑·모바일에서 Excel 파일 만들기

Excel 파일 자체와 파일 목록은 다릅니다. 실제 `.xlsx` 파일은 비공개 Storage에 보관하고, DB에는 파일명·경로·크기 등의 목록을 남깁니다.

```mermaid
flowchart LR
  A[환자·활력·수액·복약 데이터] --> B[Excel 메뉴]
  B --> C{파일 종류 선택}
  C --> D[브라우저에서 XLSX 생성]
  D --> E[비공개 sample-exports 보관함]
  D --> F[sample_export_files 파일 목록]
  E --> G[다운로드]
  F --> G
```

### 12.1 데스크탑 Excel 작업

1. 위쪽 메뉴에서 `Excel`을 누릅니다.
2. `SAMPLE 엑셀 작업공간`에서 작업 종류를 선택합니다.
3. 치료 일정이나 수납 기록을 작성하고 저장 버튼을 누릅니다.
4. Excel 보관함에서 파일 종류를 선택합니다.
5. `SAMPLE XLSX 생성`을 누릅니다.
6. 파일명·생성 시각·크기를 확인하고 `SAMPLE 다운로드`를 누릅니다.

### 12.2 모바일 Excel 작업

1. 화면 안의 `Excel` 메뉴로 이동합니다.
2. 날짜, 환자, 치료 베드 또는 수납 항목을 입력합니다.
3. 저장 성공 문구를 확인합니다.
4. 화면 아래 `SAMPLE 엑셀 보관함`까지 스크롤합니다.
5. 파일 행의 `SAMPLE 다운로드`를 누릅니다.
6. iPhone은 `파일에 저장`, Android는 다운로드 알림 또는 파일 앱에서 저장 위치를 확인합니다.

모바일에서 만든 파일도 데스크탑에서 같은 DB와 보관함을 통해 확인할 수 있습니다.

### 12.3 Excel 작업이 사용하는 DB

| 작업 | 사용하는 테이블 | 쉬운 설명 |
|---|---|---|
| 치료 일정 저장 | `sample_therapy_schedule_entries` | 날짜·시간·침상별 SAMPLE 일정 |
| 수납 기록 저장 | `sample_billing_records` | 환자별 SAMPLE 금액과 상태 |
| XLSX 파일 목록 저장 | `sample_export_files` | 파일명·경로·크기·생성 시각 |
| 파일 보관 | Storage `sample-exports` | 실제 SAMPLE 파일 보관함 |

## 13. 네 사람이 함께 사용할 때의 역할

이 문서는 네 사람 모두가 개발자나 전공자가 아니라는 전제로 작성했습니다. SQL 명령어를 외우거나 코드를 수정할 필요 없이, 웹페이지의 버튼·입력 칸·성공 문구를 기준으로 작업하면 됩니다.

| 사람 | 주로 확인할 것 | 해도 되는 작업 | 주의할 점 |
|---|---|---|---|
| 나 | 입력 담당 | SAMPLE 환자 추가, 병실 편집, Excel 생성 | 저장 성공 문구 확인 |
| 팀장 | 확인 담당 | 환자 수, 알림, 파일 목록 확인 | 삭제 전 SAMPLE 코드 재확인 |
| 멘토 1 | 쉬운 설명 담당 | Table Editor의 표와 안내서 대조 | SQL을 직접 실행할 필요 없음 |
| 멘토 2 | 발표·검증 담당 | 데스크탑/모바일 비교, 오류 기록 | 오류 행을 임의로 지우지 않기 |

### 함께 작업할 때의 5분 점검표

- [ ] `SAMPLE / MOCKUP 모드`가 보이는가?
- [ ] 실제 개인정보가 아닌 SAMPLE 값만 입력했는가?
- [ ] 환자 코드가 `SAMPLE-`로 시작하는가?
- [ ] 저장 성공 문구 또는 오류 코드와 한국어 설명을 확인했는가?
- [ ] 삭제 전 환자 코드·병실·파일명을 다시 확인했는가?

## 14. 확인 기록

- Supabase 프로젝트 상태: `ACTIVE_HEALTHY`
- `patients.status` 제약조건: `입원`, `전원`, `퇴원`
- 보안 Advisor: 경고 0건
- 성능 Advisor: 사용되지 않은 인덱스 정보가 일부 있으나, 현재 요청에서는 인덱스 삭제를 하지 않음
- 현재 배포 화면: [CareFlow 요양병원 보조 대시보드](https://careflow-dashboard.abraham0925.chatgpt.site)
