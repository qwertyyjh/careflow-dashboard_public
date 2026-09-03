# CareFlow Backend

초기 연결 확인용 백엔드입니다. 기존 CareFlow 프론트엔드와 Supabase를 변경하지 않습니다.

## 실행

```bash
npm install
cp .env.example .env
npm start
```

확인 주소:

- `http://localhost:8080/health`
- `http://localhost:8080/health/db`

`/health/db`는 데이터베이스에서 `SELECT 1`만 실행합니다. 실제 학원 PostgreSQL 정보는 `.env`에 직접 입력하되 Git에 커밋하지 않습니다.
