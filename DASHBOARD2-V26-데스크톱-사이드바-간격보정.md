# CareFlow Dashboard 2 버전 26 데스크톱 사이드바 간격 보정

작성일: 2026-08-25  
대상 사이트: https://careflow-dashboard2.abraham0925.chatgpt.site  
Sites 저장 버전: `26`  
Git 커밋: `918744ec8b45c4ebcb0fe0c2e3bcbf30155b0acc`

## 반영 내용

버전 25의 데스크톱 사이드바 상단 배치에서 발생할 수 있는 세로 간격 벌어짐을 보정했습니다.

- 빠른 작업 버튼 그룹, `웹 대시보드·환경설정`, `병동현황판`을 위에서부터 연속 배치합니다.
- `웹 대시보드·환경설정`과 `병동현황판` 사이에는 5px 수준의 작은 간격만 둡니다.
- SAMPLE/MOCKUP 안내는 사이드바의 남은 공간을 사용해 하단에 고정합니다.
- 화면 높이가 짧거나 데이터 표가 짧아도 메뉴 사이에 큰 빈 공간이 생기지 않습니다.
- 모바일 사이드바와 햄버거 메뉴 동작은 변경하지 않습니다.

## 배포 확인

- Sites 버전 26 저장: 성공
- Sites 버전 26 공개 배포: 성공
- 공개 URL: https://careflow-dashboard2.abraham0925.chatgpt.site
- 배포 상태: `succeeded`

## 검증

- `npm run lint`: 통과
- `npm test`: 통과
- `npm run build`: 통과
- `git diff --check`: 통과
- 공개 URL HTTP 응답: 배포 도구에서 성공 확인

브라우저 자동화 세션은 연결되지 않아 Safari에서 직접 클릭한 시각 검증은 수행하지 못했습니다. 따라서 실제 화면에서 확인할 때는 데스크톱에서 캐시를 무시한 새로고침 후 사이드바 상단을 확인해야 합니다.

