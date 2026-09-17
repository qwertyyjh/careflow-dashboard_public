# CareFlow Dashboard 2 롤백 안내

이 문서는 현재 개편 버전 26을 개편 직전 버전 20으로 되돌릴 때 사용하는 절차입니다.

## 기준 버전

### 현재 개편 버전

- Sites 버전: `26`
- Git 커밋: `918744ec8b45c4ebcb0fe0c2e3bcbf30155b0acc`
- 공개 URL: https://careflow-dashboard2.abraham0925.chatgpt.site

### 직전 배포 버전(필요 시 복귀)

- Sites 버전: `25`
- Sites 저장 버전 ID:
  `appgprj_6a8be49ae3448191ba304761d21e496e~appgver_75c62559939881919732f99ad3cb56d7`
- Sites 배포 ID:
  `appgdep_6a8d11fe5c508191a9d9a4237172e6e3`
- Git 커밋: `b3b3f2f479e97e13f87923cfc8cbf2eefd3cfcbf`

### 그 이전 배포 버전

- Sites 버전: `24`
- Git 커밋: `fd646031aa66ec3f1ac5089e7d31ab6590c2e4c7`
- Sites 저장 버전 ID:
  `appgprj_6a8be49ae3448191ba304761d21e496e~appgver_879ae35018dc8191b0e41c3ae79e4e0e`

### 개편 직전 버전

- Sites 버전: `20`
- Sites 저장 버전 ID:
  `appgprj_6a8be49ae3448191ba304761d21e496e~appgver_8d3d87e0aa3c81918e38c89cc707b375`
- Git 커밋: `5275a35d24b9efbb5b1e2657e32240144b10b780`
- Git 짧은 커밋: `5275a35`

## 권장 롤백 순서

### 1. 현재 작업 상태 확인

프로젝트 폴더에서 먼저 실행합니다.

```bash
cd "/Users/jeehooyang/Documents/ChatGPT/실전 프로젝트/careflow-dashboard2"
git status --short
```

`design-qa.md`처럼 아직 커밋하지 않은 사용자 작업이 있으면 먼저 별도로 보관합니다. 해당 파일을 무시한 채 `reset`, `checkout`, `restore`를 실행하면 작업 내용이 사라질 수 있습니다.

### 2. 로컬 코드를 직전 커밋으로 확인

```bash
git show --stat --oneline 5275a35
git switch --detach 5275a35
```

이 단계는 로컬 작업 트리만 이전 커밋으로 이동합니다. 공개 사이트는 아직 변경되지 않습니다.

### 3. 직전 버전의 로컬 검증

```bash
npm install
npm run lint
npm test
npm run build
```

검증이 실패하면 배포하지 말고 현재 버전으로 돌아와 원인을 확인합니다.

### 4. Sites에서 버전 20으로 배포

가장 안전한 방법은 이미 저장되어 있는 Sites 버전 20을 다시 배포하는 것입니다.

1. Sites 프로젝트 `appgprj_6a8be49ae3448191ba304761d21e496e`에서 저장 버전 목록을 엽니다.
2. `version_number: 20`이며 커밋이 `5275a35d24b9efbb5b1e2657e32240144b10b780`인 버전을 선택합니다.
3. 공개 사이트이므로 Sites의 `deploy_site_version`으로 해당 저장 버전을 배포합니다.
4. 배포 상태가 `succeeded`인지 확인합니다.
5. 배포 URL에서 브라우저 캐시를 무시한 새로고침 후 주요 메뉴를 확인합니다.

버전 20의 저장 ID는 위 기준 버전에 기록해 두었습니다. Sites가 새 저장 ID를 반환하는 경우에는 항상 Sites가 반환한 정확한 불투명 ID를 사용하고, 임의로 ID를 조합하지 않습니다.

### 5. 로컬 브랜치 복귀

롤백 배포가 확인된 뒤 개발을 계속하려면 다음처럼 브랜치로 돌아옵니다.

```bash
git switch codex/careflow-dashboard2
```

이때 현재 버전 26 커밋은 Git 기록에 남아 있으므로, 필요하면 다시 `918744e` 또는 버전 25·24 저장본을 기준으로 새 버전을 저장·배포할 수 있습니다.

## 긴급 롤백 시 주의사항

- `git reset --hard`는 사용자 작업을 삭제할 수 있으므로 사용하지 않습니다.
- Supabase 데이터베이스를 삭제하거나 마이그레이션을 되돌리지 않습니다. 이번 롤백은 사이트 소스와 배포 버전만 대상으로 합니다.
- 원본 CareFlow 사이트와 원본 Supabase 프로젝트에는 롤백 작업을 적용하지 않습니다.
- 공개 배포는 실제 사용자에게 즉시 영향을 주므로, 배포 전 버전 번호와 커밋 해시를 반드시 대조합니다.
- 배포 후에도 문제가 있으면 현재 배포 버전, 브라우저·기기, 재현 경로를 기록하고 버전 25·24 또는 버전 20으로 복귀할지 별도 판단합니다.

## 롤백 완료 체크리스트

- [ ] 사용자 미커밋 파일을 별도 보관했는가
- [ ] 대상이 Sites 버전 20인지 확인했는가
- [ ] 커밋 해시가 `5275a35d24b9efbb5b1e2657e32240144b10b780`과 일치하는가
- [ ] 배포 상태가 `succeeded`인가
- [ ] 로그인 화면과 대시보드가 열리는가
- [ ] 병동현황판·알람센터·환자카드·QR 화면이 각각 하나씩 표시되는가
- [ ] 원본 사이트와 원본 DB가 변하지 않았는가
