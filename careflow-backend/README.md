# CareFlow Backend

Google Identity Platform에서 사용자 정체성을 확인하고, 학원 `careflow` PostgreSQL을 응용 데이터와 계정 프로필의 기준으로 사용합니다. 브라우저는 PostgreSQL에 직접 연결하지 않습니다.

## 실행

```bash
npm install
cp .env.example .env
npm start
```

확인 주소:

- `http://localhost:8080/health`
- `http://localhost:8080/health/db`

`/health/db`는 필수 테이블 5개의 존재를 확인합니다. 실제 학원 PostgreSQL 정보는 `.env`에 직접 입력하되 Git에 커밋하지 않습니다.

최초 1회 `db/google-cloud-postgres-auth.sql`을 실행해 계정 프로필 스키마를 준비합니다. 기존 `auth_usernames`는 유지되며, 사용자가 처음 로그인할 때 필요한 `profiles` 행을 백엔드가 복구합니다.

Supabase Auth 계정을 이전할 때는 관리자가 생성한 임시 JSON의 권한을 `600`으로 설정한 뒤 먼저 드라이런합니다. `--apply`를 추가해야만 Google Identity Platform과 PostgreSQL이 변경됩니다.

```bash
node scripts/import-supabase-auth-export.mjs /private/path/auth-export.json
node scripts/import-supabase-auth-export.mjs /private/path/auth-export.json --apply
```

임시 JSON에는 이메일과 bcrypt 비밀번호 해시가 포함되므로 Git에 커밋하지 않고, 이전 후 즉시 삭제합니다.
