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

## 현재 DB 구조 (2026-09-14)

`patients`(환자), `staff`(담당자), `fall_events`(낙상 사건) 3개 테이블을 사용합니다. 이름 열은 `name`이며, 기존 화면에는 `display_name` 별칭으로 전달합니다. `/health/db`에서 이 구조를 확인합니다.

- 환자 30명 유지. 가상 간호사 6명·의사 3명 추가. 기존 계정 프로필 3개 보존.
- 낙상 사건에는 환자·감지 위치와 시각·방식·영상 경로·확인 및 처리 기록을 함께 저장합니다.
- 기존 연결 코드 테이블은 삭제했습니다. 코드 연결 API는 410 응답을 반환합니다.
- 새 로그인 계정은 생성하지 않았습니다. 가상 담당자 행은 로그인 권한을 갖지 않습니다.
- 이벤트 등록 담당자는 실제 인증 계정 및 병원에 연결되어야 합니다. 기존 병원 미지정 프로필은 임의로 소속을 부여하지 않았습니다.
- 브라우저 사건 API 호환 경로 `/api/fall-demo/events`와 `/api/fall-events/events`를 제공합니다. Jetson 실제 장치의 영구 DB 저장 연결은 별도 구현 사항입니다.

## 연결 복구에 필요한 사항

배포된 서버는 DB의 자체 서명 인증서를 신뢰하지 못해 연결이 실패한 상태입니다. DB 관리자가 확인해 제공한 CA 인증서와 인증서에 맞는 서버 주소를 `DB_SSL_CA` 및 연결 설정에 적용해야 합니다. 인증서 검증을 끄지 않습니다.

실제 비밀번호와 인증서는 Git에 올리지 않습니다. 변경 전 전체 `public` 테이블 백업과 복원 SQL은 맥북의 `outputs/CareFlow_DB_3개테이블_20260914/private-backup/`에 보관했습니다. 이 폴더는 이 저장소 외부에 있습니다.

기존 `db/google-cloud-postgres-auth.sql` 등 과거 테이블을 생성하는 SQL을 현재 DB에 재실행하지 마세요. 실행 이력은 `db/three-table-consolidation.sql`을 참고하세요.
