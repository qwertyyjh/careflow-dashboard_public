# CareFlow SAMPLE DB 안내서 V2

> 작성 기준: 2026-08-21  
> 운영 원칙: 기존 CareFlow Supabase 프로젝트 1개만 사용  
> 대상: CareFlow 교대 인수인계 기능과 기존 SAMPLE/MOCKUP 기능

이 문서는 V1 안내서를 보완한 V2입니다. 기존 V1 파일은 보존하며, 새 교대 인수인계 기능이 기존 DB에 어떻게 추가되었는지 설명합니다.

## 1. 최종 DB 구조

새로운 웹사이트용 운영 DB를 따로 사용하지 않습니다.

```text
기존 CareFlow 웹사이트
        │
        └── 기존 Supabase 프로젝트
              ├── 기존 CareFlow 13개 테이블
              ├── sample_handoff_drafts
              └── sample_handoff_shift_states
```

새로 만든 별도 Supabase 프로젝트는 현재 웹사이트 연결 대상이 아닙니다. 기존 DB의 데이터와 SAMPLE 정책을 그대로 유지하고, 교대 인수인계에 필요한 두 테이블만 추가했습니다.

| 구분 | 사용 여부 |
|---|---|
| 기존 CareFlow Supabase DB | 사용함 |
| 새로 만든 별도 Supabase DB | 사용하지 않음 |
| 실제 환자·직원 정보 | 사용 금지 |
| SAMPLE/MOCKUP 데이터 | 사용함 |
| 브라우저 키 | publishable key만 사용 |
| service_role/secret key | 브라우저에 노출하지 않음 |

## 2. V2에서 추가된 테이블

### 2.1 `sample_handoff_drafts` — 교대별 임시 작성 내용

간호사가 인수인계 내용을 작성하다가 화면을 닫아도, 기존 DB에 SAMPLE 임시 내용이 남도록 하는 테이블입니다.

| 컬럼 | 의미 |
|---|---|
| `id` | 임시 작성 행의 고유 ID |
| `patient_id` | 대상 SAMPLE 환자 |
| `shift_name` | `SAMPLE Day`, `SAMPLE Evening`, `SAMPLE Night` |
| `content` | `SAMPLE`로 시작하는 임시 인계 내용 |
| `updated_at` | 마지막 저장 시각 |
| `data_origin` | 항상 `SAMPLE` |
| `(patient_id, shift_name)` | 환자·교대별 중복 방지 |

화면에서 글을 입력한 뒤 입력 칸을 벗어나면 기존 DB에 저장됩니다. 따라서 새로고침 후에도 같은 기기와 같은 SAMPLE DB에서 임시 내용을 다시 읽을 수 있습니다.

### 2.2 `sample_handoff_shift_states` — 승인·잠금 상태

교대 전체의 인수인계 승인 상태를 저장합니다.

| 컬럼 | 의미 |
|---|---|
| `shift_date` | 승인 대상 날짜 |
| `shift_name` | Day·Evening·Night 교대 |
| `status` | `SAMPLE 작성중` 또는 `SAMPLE 잠금` |
| `approved_at` | 최종 승인 시각 |
| `approved_by` | SAMPLE 승인자 표시값 |
| `approval_signature` | SAMPLE 디지털 승인 표시값 |
| `data_origin` | 항상 `SAMPLE` |
| `(shift_date, shift_name)` | 같은 날·같은 교대의 중복 상태 방지 |

`SAMPLE 잠금`으로 저장되면 해당 교대의 입력 버튼이 비활성화됩니다. 현재 화면은 SAMPLE/MOCKUP이므로 승인자는 `SAMPLE 간호사`, 서명은 `SAMPLE 디지털 승인`으로 표시합니다.

## 3. 기존 테이블과의 연결

새 테이블은 기존 테이블을 대체하지 않습니다.

| 기능 | 읽는 테이블 | 저장하는 테이블 |
|---|---|---|
| 환자·병실 보드 | `patients` | 없음 |
| 기존 인수인계 기록 | `handoff_notes` | `handoff_notes` |
| 작성 중인 인수인계 | `patients`, `sample_handoff_drafts` | `sample_handoff_drafts` |
| 최종 승인·잠금 | `sample_handoff_shift_states` | `sample_handoff_shift_states` |
| 교대 인수인계 XLSX | `patients`, `handoff_notes`, 활력·복약 테이블 | `sample_export_files` |
| 기존 알림·활력·복약 | 기존 업무 테이블 | 기존 업무 테이블 |

`handoff_notes`에는 최종적으로 저장된 인수인계 내용을 남기고, `sample_handoff_drafts`에는 아직 최종 저장하지 않은 작성 중 내용을 남깁니다.

## 4. RLS와 공개 접근 범위

새 테이블도 기존 DB의 SAMPLE 정책과 같은 방식으로 RLS를 적용했습니다.

- 모든 새 테이블은 RLS가 켜져 있습니다.
- 브라우저 `anon` 역할은 `data_origin = 'SAMPLE'` 행만 조회할 수 있습니다.
- 교대 이름은 `SAMPLE Day`, `SAMPLE Evening`, `SAMPLE Night`만 허용합니다.
- 임시 내용과 승인자·서명 표시값은 `SAMPLE`로 시작해야 합니다.
- 실제 환자·직원 정보를 저장하는 정책은 추가하지 않았습니다.
- 브라우저 코드에는 publishable key만 사용합니다.

> 공개 publishable key가 보이는 것 자체는 정상입니다. 중요한 보호 장치는 service-role 키를 사용하지 않는 것과 RLS 정책입니다.

## 5. 화면 사용 순서

1. CareFlow 상단 메뉴에서 `Shift Handoff`를 엽니다.
2. 현재 시간에 맞는 Day·Evening·Night가 자동 선택됩니다.
3. 필요하면 교대 버튼으로 화면을 바꿉니다.
4. `식사 미수행`, `배변 체크 필요`, `투약 예정` 퀵필터를 선택합니다.
5. 현재 교대 칸에 SAMPLE 인계 내용을 입력합니다.
6. 입력 칸에서 벗어나면 임시 내용이 `sample_handoff_drafts`에 저장됩니다.
7. `저장`을 누르면 최종 인계 내용이 기존 `handoff_notes`에 추가됩니다.
8. 모두 확인한 뒤 `근무 인수인계 완료 승인`을 누릅니다.
9. 승인되면 `sample_handoff_shift_states`에 잠금·시각·SAMPLE 승인 표시가 저장됩니다.
10. `XLSX 다운로드` 또는 `인쇄`로 인수인계장을 출력합니다.

## 6. V2 DB 확인 SQL

Supabase SQL Editor에서 아래 SQL을 실행하면 새 기능의 구조와 SAMPLE 행을 확인할 수 있습니다.

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('sample_handoff_drafts', 'sample_handoff_shift_states');

select id, patient_id, shift_name, content, updated_at
from public.sample_handoff_drafts
where data_origin = 'SAMPLE'
order by updated_at desc;

select shift_date, shift_name, status, approved_at, approved_by
from public.sample_handoff_shift_states
where data_origin = 'SAMPLE'
order by shift_date desc, shift_name;
```

## 7. 무료 한도 사용 규칙

- 기존 Supabase 프로젝트 하나만 사용합니다.
- 새 기능용 테이블은 2개만 추가했습니다.
- SAMPLE 행만 입력합니다.
- 입력 중인 내용을 매 키 입력마다 저장하지 않고, 입력 칸을 벗어날 때 저장합니다.
- 인수인계 XLSX는 필요할 때만 생성합니다.
- 실제 파일 업로드·대량 시드·반복 자동 생성은 사용하지 않습니다.
- 무료 사용량은 Supabase Dashboard의 `Settings → Usage`에서 확인합니다.

## 8. 점검 체크리스트

- [ ] 웹사이트가 기존 Supabase URL을 사용한다.
- [ ] 새 DB URL이 `app/supabase-client.ts`에 남아 있지 않다.
- [ ] `sample_handoff_drafts`에 RLS가 켜져 있다.
- [ ] `sample_handoff_shift_states`에 RLS가 켜져 있다.
- [ ] 새 테이블의 SAMPLE 정책이 정상이다.
- [ ] 기존 `handoff_notes` 저장이 정상이다.
- [ ] 교대 승인 후 잠금 상태가 DB에 저장된다.
- [ ] XLSX에 SAMPLE 표시가 포함된다.
- [ ] 실제 환자·직원 정보는 입력하지 않는다.

## 9. 주의사항

현재 CareFlow는 SAMPLE/MOCKUP 발표용 시스템입니다. `approved_by`와 `approval_signature`는 실제 법적 전자서명이 아닙니다. 실제 병원 운영에 사용하려면 Supabase Auth, 직원별 권한, 서버 측 승인 검증, 감사 로그, 개인정보 보호 설계를 별도로 추가해야 합니다.
