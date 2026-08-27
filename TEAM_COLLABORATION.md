# CareFlow Dashboard 2 복제본 협업 안내

이 문서는 GitHub 저장소 `qwertyyjh/careflow-dashboard2`를 사용하는 방법을 설명합니다.

## 먼저 확인할 점

- 이 저장소는 원본 Sites의 **DB 미연결 SAMPLE/MOCKUP 복제본**입니다.
- Supabase, 인증, Realtime, 운영 DB와 연결하지 않습니다.
- 샘플 화면 상태는 브라우저 `localStorage`에만 저장됩니다.
- 이 저장소의 수정 내용은 원본 Sites에 자동 반영되지 않습니다.
- 실제 환자정보, 운영 비밀키, `.env` 파일을 올리지 않습니다.

## 접근 권한

저장소는 Private입니다. 현재 접근자는 다음 두 명으로 제한합니다.

| 역할 | GitHub 계정 | 권한 |
|---|---|---|
| 저장소 소유자 | `qwertyyjh` | 저장소·협업자 관리, 병합, 설정 변경 |
| 협업자(팀장) | `rla960417` | 코드 읽기, 브랜치 Push, Pull Request 작성 |

개인 계정 소유자 저장소에서는 소유자가 협업자를 초대·삭제하고 저장소 설정을 관리합니다. 따라서 새 멤버 추가는 `qwertyyjh` 계정만 수행합니다. 확인 위치는 GitHub 저장소의 `Settings → Access`입니다.

참고: [GitHub 저장소 권한](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository), [협업자 초대](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository)

## 팀장 작업 절차

### 1. 초대 수락 및 복제

GitHub 초대 메일 또는 알림에서 초대를 수락한 뒤, GitHub Desktop에서 `qwertyyjh/careflow-dashboard2`를 Clone합니다. 터미널을 사용한다면 다음처럼 실행합니다.

```bash
git clone https://github.com/qwertyyjh/careflow-dashboard2.git
cd careflow-dashboard2
```

### 2. 작업 전 최신 내용 받기

작업을 시작할 때마다 `main`을 먼저 최신화합니다.

```bash
git switch main
git pull --ff-only origin main
git switch -c lead/<작업-이름>
```

예: `lead/improve-dashboard-cards`

### 3. 수정 및 로컬 확인

주요 화면은 `index.html`에 있습니다. Claude를 사용해 수정할 때도 변경 범위를 먼저 확인하고, 샘플/목업 범위를 유지하도록 요청합니다.

```bash
python3 -m http.server 8000
```

브라우저에서 `http://127.0.0.1:8000`을 열어 데스크톱·모바일 화면과 버튼 동작을 확인합니다.

### 4. 안전하게 Push 및 Pull Request 작성

```bash
git status
git add index.html public/
git commit -m "feat: improve dashboard cards"
git fetch origin
git rebase origin/main
git push -u origin lead/<작업-이름>
```

그 다음 GitHub에서 `lead/<작업-이름> → main` Pull Request를 엽니다. 충돌이 발생하면 임의로 덮어쓰지 말고 작업을 멈춘 뒤 `qwertyyjh`와 내용을 확인합니다. `main` 직접 Push와 `git push --force`는 사용하지 않습니다.

## 사용자(소유자) 검토 절차

1. 팀장의 Pull Request에서 변경 파일과 설명을 검토합니다.
2. 로컬에서 PR 브랜치를 받아 화면을 다시 확인합니다.
3. 문제가 없을 때만 PR을 `main`에 Merge합니다.
4. Merge 후 본인도 최신 내용을 받습니다.

```bash
git switch main
git pull --ff-only origin main
```

원본 Sites에 반영할 때는 변경 내용을 별도로 검토해 원본 프로젝트에 수동으로 적용합니다. 복제본의 GitHub 변경이 원본 Sites 또는 DB를 직접 변경하지 않는다는 점을 항상 확인합니다.

## Claude에 요청할 때 사용할 예시

> 이 저장소는 DB 미연결 SAMPLE/MOCKUP입니다. 실제 환자정보·Supabase·인증·외부 API를 추가하지 말고, `index.html`의 화면과 localStorage 기반 샘플 동작만 개선해 주세요. 변경 전후 모바일과 데스크톱을 확인하고, 수정 파일과 테스트 방법을 요약해 주세요.

## Push 전 체크리스트

- [ ] `git switch main && git pull --ff-only origin main`을 먼저 실행했는가?
- [ ] 작업 브랜치에서만 수정했는가?
- [ ] `git fetch origin && git rebase origin/main`을 다시 실행했는가?
- [ ] `index.html`을 로컬 서버에서 확인했는가?
- [ ] `.env`, API 키, 인증 토큰, 실제 개인정보가 없는가?
- [ ] DB·Supabase·외부 네트워크 호출을 새로 추가하지 않았는가?
- [ ] 충돌을 강제로 덮어쓰지 않았는가?
- [ ] Pull Request 설명에 변경 내용과 확인 결과를 적었는가?

문제가 생기면 Push를 중단하고, 오류 메시지·현재 브랜치·`git status` 결과를 함께 공유합니다.
