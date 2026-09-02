# CareFlow PostgreSQL 전환 1차 조사 결과

작성일: 2026-09-02  
상태: 조사만 완료 · 구현과 배포는 아직 시작하지 않음

## 한눈에 보기

화면은 식당이고, Supabase는 지금 쓰는 주방입니다. `careflow PostgreSQL`은 새 주방이고, DBeaver는 주방을 확인하는 도구입니다.

현재는 재료 일부(`profiles`, `signup_allowlist`)를 새 주방에 옮긴 상태로 보입니다. 하지만 주문받기, 출입 확인, 파일 보관, 실시간 알림까지 모두 새 주방으로 바꾼 것은 아닙니다.

**결론: 지금 웹사이트의 Supabase 연결을 끊고 PostgreSQL만 사용하면 안 됩니다.** 먼저 백엔드 API와 로그인·파일·실시간 기능을 준비하고 시험해야 합니다.

## 이번 조사에서 확인한 사실

### 1. 웹사이트 코드

- [`app/supabase-client.ts`](/Users/jeehooyang/Documents/ChatGPT/실전%20프로젝트/careflow-dashboard2/app/supabase-client.ts)가 `@supabase/supabase-js`로 Supabase에 연결합니다.
- [`app/page.tsx`](/Users/jeehooyang/Documents/ChatGPT/실전%20프로젝트/careflow-dashboard2/app/page.tsx)는 `patients`, `staff`, `profiles`, `signup_allowlist` 등 여러 테이블을 사용합니다.
- 같은 파일에서 Supabase Auth, Edge Functions, Storage, Realtime도 사용합니다.
- 따라서 테이블만 바꾸는 작업이 아니라 웹사이트의 데이터 통로 전체를 바꾸는 작업입니다.

### 2. DBeaver 화면

사용자가 제공한 화면에서 원본 Supabase 연결은 `postgres`로 보이고, 새 대상은 `careflow` 데이터베이스의 `careflow_mirror` 스키마로 보입니다.

- 대상 `careflow_mirror.profiles` 탭에서 3개 행이 보입니다.
- 대상 `careflow_mirror.signup_allowlist` 탭에서 3개 행이 보입니다.
- 이 화면은 데이터가 보인다는 증거입니다. 원본과 대상의 전체 행 수가 완전히 같은지는 별도의 `COUNT(*)` 비교가 필요합니다.

### 3. 원본 보존과 Git 상태

- 프로젝트: `careflow-dashboard2`
- 현재 브랜치: `codex/careflow-dashboard2`
- 작업 폴더에 기존 수정 파일이 하나 있어 그대로 보존했습니다.
- 로컬 백업: [`careflow-dashboard2-before-postgresql-migration-2026-09-02.tar.gz`](/Users/jeehooyang/Documents/ChatGPT/실전%20프로젝트/backups/careflow-dashboard2-before-postgresql-migration-2026-09-02.tar.gz)
- GitHub 원격 확인은 인증 정보가 없어 완료되지 않았습니다. 따라서 이번 조사에서는 GitHub pull/push가 성공했다고 말할 수 없습니다.

## 새 PostgreSQL로 옮기려면 남은 일

1. 모든 테이블의 구조와 행 수를 원본·대상에서 비교합니다.
2. 기본키, 외래키, 인덱스, 기본값, 제약조건을 확인합니다.
3. 서버 안에 백엔드 API를 만들고 DB 비밀번호를 브라우저에 넣지 않습니다.
4. 웹사이트의 Supabase 테이블 호출을 백엔드 API 호출로 바꿉니다.
5. Supabase Auth를 계속 쓸지, 새 로그인 시스템을 만들지 결정합니다.
6. Storage와 Realtime을 계속 쓸지, 별도 저장소·WebSocket을 만들지 결정합니다.
7. 테스트 사이트에서 기능을 확인한 뒤에만 실제 연결을 바꿉니다.

## 보안 주의사항

- PostgreSQL 비밀번호와 관리자 키는 `NEXT_PUBLIC_` 환경변수에 넣지 않습니다.
- 브라우저에는 공개 가능한 클라이언트 설정만 둡니다.
- 서버 API에서 로그인한 사용자의 권한을 다시 확인해야 합니다.
- 원본 Supabase를 바로 삭제하거나 끊지 않습니다.
- 이번 문서는 보안 조사 항목을 정리한 것이며, 공식 Codex Security 스캔을 실행했다는 뜻은 아닙니다.

## 현재 구현 / 다음 조사 / 이번 범위 제외

### 현재 구현

- 웹사이트 코드는 아직 Supabase SDK를 사용합니다.
- DBeaver에는 `careflow_mirror` 대상 테이블과 일부 데이터가 보입니다.
- 원본 프로젝트의 로컬 백업을 따로 저장했습니다.

### 다음 조사

- 짧은 SQL로 원본과 대상의 `COUNT(*)` 및 주요 열을 비교합니다.
- 웹사이트가 실제로 사용하는 모든 Supabase 기능 목록을 확정합니다.
- 백엔드 후보와 서버 비밀값 보관 방식을 정합니다.

### 이번 범위 제외

- 웹사이트 코드 변경
- 데이터베이스 추가 쓰기·삭제
- 배포와 도메인 연결 변경
- Supabase 연결 해제
- 로그인 시스템 교체

## 참고한 공식 문서

- [Supabase PostgreSQL 연결 방법](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase API 보안](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
