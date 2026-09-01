# GitHub 복제본 릴리스·아카이브 절차

매번 같은 순서로 진행합니다.

1. 현재 GitHub main과 작업 파일을 확인합니다.
2. VERSION.md의 릴리스 버전 또는 빌드 번호를 올립니다.
3. releases 폴더에 새 버전·빌드의 변경 이력 MD를 작성합니다.
4. 새 버전으로 바꾸기 전의 검증된 복제본을 archives 폴더에 ZIP으로 보관합니다.
5. scripts/verify-release.mjs를 실행해 버전·릴리스 이력·아카이브·보안 금지 항목을 확인합니다.
6. 화면 파일, VERSION.md, 릴리스 이력 MD, 아카이브 ZIP을 함께 GitHub main에 Push합니다.

## 복원 방법

필요한 archives ZIP을 내려받아 압축을 풀고 index.html을 브라우저에서 엽니다. 이 복제본은 독립형 SAMPLE/MOCKUP이므로 원본 Sites·Supabase·인증 설정에는 영향을 주지 않습니다.
