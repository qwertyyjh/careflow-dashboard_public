# CareFlow Dashboard 2 팀 협업·Supabase 연결 상태 점검

작성일: 2026-08-25  
대상 사이트: <https://careflow-dashboard2.abraham0925.chatgpt.site/?v=12>  
대상 로컬 프로젝트: `/Users/jeehooyang/Documents/ChatGPT/실전 프로젝트/careflow-dashboard2`

## 결론

가능합니다. 다만 다음 세 가지를 분리해서 권한을 부여해야 합니다.

| 협업 대상 | 현재 상태 | 팀원이 작업하려면 |
|---|---|---|
| 배포 사이트 보기 | 공개 사이트 | URL 공유만으로 가능 |
| Supabase DB·Auth·SQL 관리 | 현재 계정만 관리 가능 | Supabase 조직 팀원으로 초대 |
| 웹사이트 소스 수정 | 현재 Sites 내부 원격 저장소 사용 | 비공개 GitHub 저장소 또는 별도 소스 저장소에 팀원 초대 |

가장 중요한 제한은 현재 Supabase 조직이 **Free 플랜**이라는 점입니다. Supabase 공식 문서에 따르면 프로젝트별 역할(Project-scoped role)은 Team·Enterprise 플랜에서만 제공됩니다. 따라서 Free 플랜에서 팀원을 초대하면 Dashboard2만이 아니라 같은 조직의 다른 프로젝트가 함께 보일 수 있습니다. [Supabase Access Control 공식 문서](https://supabase.com/docs/guides/platform/access-control)

따라서 지금 바로 초대하기 전에, 팀원에게 기존 CareFlow 프로젝트도 보이는 것을 허용할지 결정해야 합니다.

## 1. 현재 연결 상태 확인 결과

### Supabase

- 조직: `abraham0925@hanmail.net's Org`
- 조직 ID: `ttwomdlyyeloxqjtsmzr`
- 요금제: `free`
- Dashboard2 연결 프로젝트: `CareFlow Dashboard 2`
- 프로젝트 ID: `radwgghzhfumkxlsgpvu`
- API URL: `https://radwgghzhfumkxlsgpvu.supabase.co`
- 지역: `ap-northeast-1`
- 상태: `ACTIVE_HEALTHY`
- 데이터베이스: PostgreSQL 17.6.1.155
- 개발 브랜치: 없음
- 확인된 마이그레이션: 7개

로컬 브라우저 클라이언트도 `app/supabase-client.ts`에서 위 `radwgghzhfumkxlsgpvu` 프로젝트 URL과 브라우저 공개용 publishable key를 사용하도록 되어 있습니다. `service_role` 키는 브라우저 클라이언트에 사용하지 않습니다.

기존 CareFlow 프로젝트인 `xdkomxuskhhgubzkfppr`는 별도로 존재하며, 이번 점검에서 Dashboard2 연결 대상으로 확인되지 않았습니다. Dashboard2와 기존 프로젝트를 분리하려는 기존 원칙은 유지해야 합니다.

### DB 테이블·RLS

현재 Dashboard2 프로젝트의 `public` 테이블은 모두 RLS가 활성화되어 있습니다. 확인된 행 수는 SAMPLE 데이터 기준으로 적고, 테이블 주석에도 실환자·실직원 데이터 입력 금지가 표시되어 있습니다.

주요 테이블:

- `patients`, `staff`, `qr_tokens`
- `vital_signs`, `infusion_records`, `medication_orders`
- `handoff_notes`, `alarm_rules`, `alarm_events`, `audit_events`
- `sample_therapy_schedule_entries`, `sample_billing_records`
- `sample_export_files`, `sample_handoff_drafts`, `sample_handoff_shift_states`
- `profiles`

다만 RLS가 켜져 있다는 사실만으로 팀원별 권한이 완성되는 것은 아닙니다. 현재 SAMPLE용 SQL에는 `anon` 역할에 SAMPLE 행의 읽기·입력·수정 권한을 주는 정책이 있습니다. 따라서 이 DB는 현재 **팀원만 사용하는 운영 DB가 아니라, SAMPLE/MOCKUP 검증용 DB**로 취급해야 합니다.

근거 파일:

- `db/sample-mockup-realtime.sql`
- `db/sample-mockup-input.sql`
- `db/sample-handoff-board.sql`

## 2. Sites 배포 상태

Sites에서 확인한 현재 상태는 다음과 같습니다.

- Sites 프로젝트: `CareFlow Dashboard 2`
- 상태: `active`
- 현재 운영 URL: `https://careflow-dashboard2.abraham0925.chatgpt.site`
- 최신 저장 버전: 29
- 현재 사용자 역할: `owner`
- 사이트 접근: `public`
- 허용된 편집자: 0명
- 외부 방문자: 0명
- 현재 편집 권한을 가진 사람: 소유자 1명

제공된 URL의 `?v=12`는 URL 쿼리 문자열이며, Sites가 표시한 최신 버전 29와는 별개의 값으로 판단됩니다.

현재 URL은 팀원이 볼 수 있는 공개 실행 화면이지, 팀원이 소스코드나 Sites 배포 설정을 직접 수정하는 공동 편집 화면은 아닙니다.

## 3. Supabase 팀 협업 방식

### 선택지 A — 현재 Free 플랜 조직에 Developer로 초대

팀원이 DB 구조·SQL·Auth·Storage·Edge Function을 함께 개발해야 하고, 같은 조직의 다른 프로젝트가 보이는 것을 허용할 수 있다면 다음 방식이 가장 간단합니다.

1. Supabase Dashboard에서 현재 조직의 Team 설정을 엽니다.
2. 팀원의 Supabase 계정 이메일로 초대합니다.
3. 가능하면 `Developer` 역할을 선택합니다.
4. 팀원이 초대를 수락한 뒤 Dashboard2 프로젝트에 접근하는지 확인합니다.
5. 팀원에게 DB 비밀번호, JWT Secret, `service_role` 키를 별도로 보내지 않습니다.

Supabase 공식 문서상 Developer는 프로젝트 콘텐츠에 접근할 수 있지만 프로젝트 설정을 변경할 수 없는 역할입니다. 다만 Free 플랜에서는 프로젝트 단위 역할 분리가 제공되지 않으므로, 조직 전체 프로젝트 접근 범위를 반드시 확인해야 합니다. 초대 링크는 24시간 유효합니다. [Supabase Access Control](https://supabase.com/docs/guides/platform/access-control)

### 선택지 B — Team·Enterprise에서 Dashboard2만 프로젝트 범위로 초대

기존 CareFlow 프로젝트를 팀원에게 보이면 안 된다면 이 방식이 더 적합합니다.

- Team·Enterprise 플랜에서 프로젝트 범위 `Developer` 역할을 사용합니다.
- 팀원은 Dashboard2만 보고, 다른 프로젝트는 보지 않도록 제한합니다.
- 비용과 플랜 변경 여부를 먼저 확인해야 합니다.

### 선택지 C — 별도 조직 또는 별도 개발 프로젝트 사용

현재 Free 플랜을 유지하면서 기존 프로젝트와의 가시성을 분리해야 한다면, Dashboard2를 별도 조직 또는 별도 개발 프로젝트에서 관리하는 방법을 검토할 수 있습니다. 이 경우 프로젝트 이전·환경변수·Auth·Storage·Realtime·마이그레이션을 다시 검증해야 하므로, 즉시 실행할 변경은 아닙니다.

## 4. 웹사이트 소스 협업 방식

현재 로컬 프로젝트는 Git 저장소이지만 `origin`은 GitHub가 아닌 Sites 내부 원격 저장소입니다. 현재 확인된 작업 상태에는 다음 변경이 남아 있습니다.

- `design-qa.md` 수정
- `GitHub_협업_공유_가이드.md` 신규 파일

따라서 소스 협업은 다음 순서를 권장합니다.

1. 먼저 위 미커밋 변경을 확인합니다.
2. 실제 키·비밀번호·개인정보·실데이터가 없는지 검사합니다.
3. 비공개 GitHub 저장소에 `careflow-dashboard2` 소스를 올립니다.
4. 팀원을 GitHub Collaborator로 초대합니다.
5. 각자 기능 브랜치에서 작업합니다.
6. Pull Request 검토 후 `main`에 병합합니다.
7. 빌드·테스트 후 승인된 버전만 Sites에 배포합니다.

GitHub에 올리는 것은 소스 협업을 위한 것이며, 현재 운영 Sites가 자동으로 변경된다는 뜻은 아닙니다. `.env`, `SUPABASE_SERVICE_ROLE_KEY`, 비밀번호, OTP, 실제 환자·직원 정보는 올리지 않습니다.

## 5. 권한을 혼동하면 안 되는 부분

### Supabase Dashboard 팀원과 CareFlow 앱 사용자는 다릅니다

- Supabase 조직 초대: DB·Auth·SQL·Storage 등 개발 관리 권한
- CareFlow 앱 회원가입: 배포된 웹앱을 사용하는 최종 사용자 계정
- GitHub Collaborator: 소스코드를 읽고 수정하는 권한
- Sites 접근: 배포 사이트를 보는 권한 또는 Sites 프로젝트 관리 권한

CareFlow 앱에서 팀원이 회원가입했다고 해서 Supabase SQL Editor나 DB 설정을 사용할 수 있는 것은 아닙니다. 반대로 Supabase 조직에 초대했다고 해서 웹앱의 로그인 계정이 자동으로 생성되는 것도 아닙니다.

## 6. 현재 보안 점검에서 확인된 사항

### 정상으로 확인된 사항

- 브라우저 코드는 Supabase `publishable` key를 사용합니다.
- `service_role` 키는 Edge Function의 서버 측 환경변수에서만 참조됩니다.
- `public` 테이블 모두 RLS가 활성화되어 있습니다.
- Dashboard2는 기존 CareFlow 프로젝트와 별도 Supabase 프로젝트입니다.
- 현재 DB 테이블과 주석은 SAMPLE/MOCKUP 사용을 전제로 합니다.

### 조치 전 검토가 필요한 경고

Supabase Security Advisor에서 다음 3개 경고를 확인했습니다.

1. `public.is_username_available(candidate text)` 함수가 `SECURITY DEFINER`이고 `anon` 역할에서 실행 가능합니다.
2. 같은 함수가 `authenticated` 역할에서도 실행 가능합니다.
3. Supabase Auth의 유출 비밀번호 보호 기능이 비활성화되어 있습니다.

사용자명 중복 확인을 공개 함수로 제공하려는 의도가 없다면 `EXECUTE` 권한을 제한하거나 `SECURITY INVOKER`로 전환하거나 노출되지 않는 스키마로 이동해야 합니다. 이 변경은 로그인·회원가입 동작에 영향을 줄 수 있으므로 별도 승인 후 마이그레이션과 테스트가 필요합니다.

또한 현재 SAMPLE 정책은 `anon` 역할에 데이터를 쓸 수 있게 합니다. 실제 환자·직원 데이터로 전환할 때에는 다음을 먼저 해야 합니다.

- `anon` 쓰기 정책 제거
- `authenticated` 및 역할별 정책으로 전환
- `auth.uid()` 또는 서버 측 권한 검증 추가
- 실제 데이터용 프로젝트·스토리지 분리
- 감사 로그와 백업·복구 절차 확인

Security Advisor remediation links:

- [SECURITY DEFINER 함수 실행 권한 경고](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [유출 비밀번호 보호](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

## 7. 권장 결정

현재 목적이 “나와 팀원이 Dashboard2 SAMPLE/MOCKUP을 함께 개발”하는 것이라면 다음 조합을 권장합니다.

1. 소스코드: 비공개 GitHub 저장소 + 팀원 Collaborator + 브랜치/PR
2. Supabase: 현재 프로젝트를 계속 사용하되, Free 플랜 조직 초대 전에 기존 프로젝트 가시성 확인
3. DB 관리: 팀원에게는 우선 Developer 수준만 부여
4. 웹앱 사용: 팀원별 CareFlow 테스트 계정 사용
5. Sites: 공개 URL은 검증용으로 사용하고, 병합·검증된 소스만 배포
6. 데이터: 실제 환자·직원 정보는 입력하지 않고 SAMPLE/MOCKUP만 유지

기존 CareFlow 프로젝트를 팀원에게 보이면 안 된다면, Free 플랜의 조직 전체 권한으로 초대하지 말고 Team 플랜의 프로젝트 범위 권한 또는 별도 조직·개발 프로젝트를 먼저 결정해야 합니다.

## 8. 이번 점검의 범위와 제한

- Supabase 조직·프로젝트·테이블·RLS 활성화 상태·Security Advisor를 읽기 전용으로 확인했습니다.
- Sites 프로젝트 상태와 접근 정책을 읽기 전용으로 확인했습니다.
- 로컬 `careflow-dashboard2` 소스와 Git 상태를 읽기 전용으로 확인했습니다.
- 사이트·DB·권한·소스·배포를 변경하지 않았습니다.
- 제공된 공개 URL은 읽기 시도했으나 현재 셸 환경에서는 DNS 해석이 되지 않았습니다. 따라서 실제 배포 브라우저 번들의 최신 publishable key를 직접 추출해 검증하지는 못했고, Sites 상태와 로컬 소스·Supabase 프로젝트 정보를 대조했습니다.
- Codex Security 표준 스캔은 보안 사전 점검에서 독립 검토 워커 기능이 사용 불가하고 활성 멀티에이전트 용량이 확인되지 않아 완료되지 않았습니다. 이번 문서의 보안 항목은 Supabase Security Advisor 결과와 로컬 소스 정적 확인을 구분해 기록한 것입니다.

## 9. 변경하지 않은 항목

- Supabase 조직 초대
- Supabase 프로젝트 권한 변경
- RLS 정책 및 함수 변경
- Auth 설정 변경
- Sites 공개/비공개 접근 정책 변경
- GitHub 저장소 생성 또는 업로드
- Sites 배포
