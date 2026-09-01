# CareFlow Dashboard 2 독립형 복제본 버전

| 항목 | 값 |
| --- | --- |
| 릴리스 버전 | v110.2 |
| 빌드 번호 | 002 |
| 기준 원본 화면 | Dashboard 2 Sites 버전 110 |
| 릴리스 일자 | 2026-09-01 |
| 범위 | DB 미연결 SAMPLE/MOCKUP 정적 복제본 |
| 직전 복제본 아카이브 | archives/careflow-dashboard2-v110.1-build-001.zip |

## 다음 Push 규칙

1. 사용자에게 보이는 변경이 있으면 릴리스 버전 또는 빌드 번호를 증가시킵니다.
2. releases 폴더에 같은 버전·빌드 이름의 변경 이력 MD를 추가합니다.
3. 새 버전을 Push하기 전, 현재 빌드의 독립형 복제본 ZIP을 archives 폴더에 보관합니다.
4. 버전 파일, 릴리스 이력, ZIP 아카이브, 변경된 화면 파일을 같은 GitHub Push에 포함합니다.
5. scripts/verify-release.mjs 검증이 통과한 경우에만 Push합니다.

릴리스 버전은 기능·화면 변경 단위이고, 빌드 번호는 GitHub에 보관되는 정확한 복제본 단위입니다.
