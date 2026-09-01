# CareFlow Dashboard 2 GitHub 협업·공유 가이드

작성일: 2026-08-25  
대상 사이트: <https://careflow-dashboard2.abraham0925.chatgpt.site/?v=12>  
대상 로컬 프로젝트: `/Users/jeehooyang/Documents/ChatGPT/실전 프로젝트/careflow-dashboard2`

## 1. 조사 결과

### 현재 웹사이트

공개 URL의 페이지 제목은 `CareFlow Dashboard 2 | 요양병원 돌봄 대시보드`입니다. 화면에는 다음 상태가 확인되었습니다.

- `SAMPLE / MOCKUP 모드`
- Supabase 인증 상태와 연결 상태 표시
- 병동 현황판, 환자 작업공간, 관리 작업공간, QR 스캔·환자 요약 메뉴
- SAMPLE 환자·병실·알림·간호 스테이션 화면
- 화면에 계정 이메일이 표시되는 로그인 상태

따라서 이 URL은 완성된 개발 원본이라기보다, 현재 배포된 실행 화면입니다. URL만 GitHub에 올리는 것이 아니라, 수정 가능한 소스 프로젝트를 GitHub 저장소에 올려야 합니다.

### 현재 로컬 원본

작업공간에 `careflow-dashboard2` 프로젝트가 있으며, `app/`, `public/`, `db/`, `supabase/`, `package.json`, `package-lock.json` 등이 포함되어 있습니다. 현재 로컬 Git 저장소는 존재하지만 GitHub 원격 저장소는 연결되어 있지 않습니다.

확인된 운영 주의사항:

- `.gitignore`가 `.env*`, `node_modules`, `.next`, `.vinext`, `dist`, `.wrangler` 등을 제외합니다.
- 브라우저용 Supabase 연결 정보와 서버 전용 API 키는 취급이 다릅니다. `service_role`, 실제 API 키, 비밀번호는 GitHub에 올리면 안 됩니다.
- 공개 화면에는 이메일이 표시되므로, 팀 공유 전에 계정 정보가 노출되어도 되는지 확인하고 가능하면 테스트용 계정 또는 마스킹된 표시를 사용합니다.
- 현재 `design-qa.md`에는 첫 조사 시점의 기존 로컬 수정이 남아 있습니다. 첫 커밋 전에 이 파일의 변경 내용을 확인하고, 필요한 경우에만 커밋합니다.
- 이번 단계에서는 GitHub 저장소를 만들거나 파일을 업로드하지 않았고, Sites 배포도 실행하지 않았습니다.

## 2. 가장 적합한 방법

추천 구조는 다음과 같습니다.

```text
내 Mac의 careflow-dashboard2
        ↓ GitHub Desktop으로 Publish
비공개 GitHub 저장소: careflow-dashboard2
        ↓ Collaborator로 팀원 1명 초대
두 사람이 각자 브랜치에서 수정
        ↓ Pull Request로 검토
main 브랜치에 승인된 변경만 병합
```

GitHub는 소스코드를 함께 확인·수정·기록하는 장소로 사용하고, 현재 운영 중인 사이트 URL은 별도로 유지합니다. GitHub에 업로드한다고 해서 현재 Sites 사이트가 자동으로 변경되지는 않습니다. 나중에 배포 자동화를 연결할 때에는 별도의 검증과 배포 승인이 필요합니다.

## 3. 처음 한 번만 할 일: GitHub에 원본 올리기

초보자에게는 터미널보다 **GitHub Desktop**을 권장합니다.

### 3-1. GitHub 계정 준비

1. <https://github.com/>에서 본인 계정으로 로그인합니다.
2. 팀원 1명도 GitHub 계정을 준비합니다.
3. 저장소는 **Private**로 시작합니다. 공개 저장소로 바꾸면 소스코드와 문서가 누구에게나 보일 수 있습니다.

### 3-2. GitHub Desktop에 현재 프로젝트 추가

1. GitHub Desktop을 설치하고 본인 GitHub 계정으로 로그인합니다.
2. 메뉴에서 `File` → `Add Local Repository`를 선택합니다.
3. 다음 폴더를 선택합니다.

   `/Users/jeehooyang/Documents/ChatGPT/실전 프로젝트/careflow-dashboard2`

4. `Add Repository`를 누릅니다.
5. `Changes` 화면에서 올릴 파일 목록을 확인합니다.
6. `design-qa.md`가 변경 목록에 나타나면 내용을 먼저 확인합니다. 모르는 변경은 지우거나 되돌리지 말고, 사용자에게 확인합니다.
7. `.env`, 실제 비밀키, 비밀번호, 개인 정보가 들어간 파일이 없는지 확인합니다.
8. 저장소 이름은 예를 들어 `careflow-dashboard2`로 지정합니다.
9. `Publish repository`를 선택합니다.
10. **Keep this code private**를 켠 상태로 둡니다.
11. `Publish Repository`를 누릅니다.

GitHub Desktop 공식 절차도 기존 로컬 저장소를 추가한 뒤 `Publish repository`로 GitHub에 올리는 방식입니다. [GitHub Desktop으로 기존 프로젝트 추가하기](https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop)

### 3-3. GitHub에 올리지 말아야 할 것

다음은 커밋하거나 업로드하지 않습니다.

- `.env`, `.env.local` 등 실제 환경변수 파일
- `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` 등 서버 전용 키
- 비밀번호, 인증 토큰, OTP, 개인 계정 정보
- 실제 환자·직원·처방·투약 데이터
- 필요하지 않은 대형 ZIP, 빌드 결과물, 로그 파일

GitHub 공식 문서도 비밀번호와 API 키 같은 민감한 정보를 `git add`, `commit`, `push`하지 말라고 안내합니다. [GitHub에 파일 추가하기](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)

## 4. 팀원 1명 초대하기

저장소를 만든 뒤 본인이 저장소 소유자로서 다음 순서로 진행합니다.

1. GitHub 저장소 화면에서 `Settings`를 누릅니다.
2. 왼쪽 메뉴에서 `Collaborators`를 선택합니다.
3. `Add people`을 누릅니다.
4. 팀원의 GitHub 사용자 이름 또는 이메일을 입력합니다.
5. 팀원을 선택하고 초대합니다.
6. 팀원이 이메일이나 GitHub 알림에서 초대를 수락하도록 합니다.

개인 계정이 소유한 저장소에서는 Collaborator가 저장소를 읽고 변경사항을 push할 수 있습니다. GitHub Free에서는 개인 계정의 공개·비공개 저장소에 Collaborator를 추가할 수 있습니다. [개인 저장소 협업 권한](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository), [Collaborator 초대 방법](https://docs.github.com/en/enterprise-cloud@latest/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository)

## 5. 팀원이 처음 프로젝트를 받는 방법

팀원은 GitHub Desktop에서 다음 순서로 진행합니다.

1. `File` → `Clone Repository`를 누릅니다.
2. GitHub에서 방금 만든 `careflow-dashboard2` 저장소를 선택합니다.
3. 저장할 로컬 폴더를 선택합니다.
4. `Clone`을 누릅니다.
5. 복제된 폴더를 Cursor, VS Code 또는 다른 편집기에서 엽니다.

팀원이 저장소에서 직접 수정하지 않고 먼저 자기 컴퓨터로 복제하는 이유는, 각자 작업 내용을 안전하게 분리하고 변경 이력을 남기기 위해서입니다. [GitHub Desktop으로 저장소 복제하기](https://docs.github.com/en/desktop/adding-and-cloning-repositories/cloning-and-forking-repositories-from-github-desktop)

## 6. 실제 수정 작업 방법

두 사람이 `main` 브랜치에서 동시에 직접 수정하지 않는 것을 원칙으로 합니다.

### 수정하는 사람

1. GitHub Desktop에서 `Current branch` → `New branch`를 선택합니다.
2. 이름을 정합니다.

   - 기능 추가: `feature/기능이름`
   - 오류 수정: `fix/오류이름`
   - 화면 수정: `ui/화면이름`

3. 코드를 수정합니다.
4. GitHub Desktop의 `Changes`에서 변경 파일을 확인합니다.
5. 아래처럼 짧고 알아보기 쉬운 설명을 적고 `Commit to ...`을 누릅니다.

   `환자 작업공간 버튼 간격 수정`

6. `Push origin`을 눌러 자기 브랜치를 GitHub에 올립니다.
7. `Create Pull Request`를 눌러 수정 내용을 공유합니다.

### 검토하는 사람

1. Pull Request의 `Files changed`에서 실제 변경 줄을 확인합니다.
2. 무엇을 고쳤는지, 왜 고쳤는지, 테스트했는지 확인합니다.
3. 문제가 있으면 댓글로 수정 요청을 남깁니다.
4. 문제가 없으면 승인하고 `Merge pull request`를 누릅니다.

Pull Request는 `main`에 바로 반영하기 전에 변경사항을 비교하고 의견을 남기는 화면입니다. GitHub 공식 절차도 별도 브랜치에서 작업한 뒤 Pull Request를 만들고, 검토 후 병합하는 흐름을 안내합니다. [Pull Request 빠른 시작](https://docs.github.com/en/pull-requests/get-started/pull-request-quickstart)

### 다음 작업을 시작하는 사람

Pull Request가 병합된 뒤에는 반드시 최신 `main`을 받은 다음 새 브랜치를 만듭니다.

```text
Fetch origin
→ main으로 이동
→ Pull origin
→ 새 브랜치 생성
→ 수정
→ Commit
→ Push
→ Pull Request
```

## 7. 수정한 파일을 공유하는 방법

목적에 따라 아래 방법을 사용합니다.

| 목적 | 공유할 것 | 방법 |
|---|---|---|
| 어떤 코드가 바뀌었는지 보여주기 | Pull Request 링크 | Pull Request 주소를 팀원에게 전달 |
| 특정 파일의 현재 버전 보여주기 | 파일 링크 | GitHub에서 파일을 열고 주소를 복사 |
| 변경 전후를 비교하기 | `Files changed` 화면 | Pull Request의 변경 파일 화면 공유 |
| 수정 전 상태로 되돌릴지 논의하기 | Commit 링크 | 해당 Commit의 주소 공유 |
| 팀원이 직접 이어서 수정하기 | 브랜치 이름 | 팀원이 해당 브랜치를 Clone 또는 Checkout |
| 최종 승인 버전 전달하기 | `main` 브랜치 | 병합된 Pull Request와 `main` 주소 공유 |

파일 하나만 카카오톡이나 이메일로 따로 보내면 최신 버전인지 알기 어렵습니다. 가능하면 파일 첨부보다 Pull Request 링크를 공유합니다.

## 8. 현재 Sites 사이트와 GitHub의 관계

현재 프로젝트에는 `.openai/hosting.json`이 있고 Sites 프로젝트 식별자가 기록되어 있습니다. 따라서 현재 URL은 Sites 배포본으로 관리되고, GitHub 저장소는 소스 협업용으로 별도 운영하는 것이 안전합니다.

권장 순서는 다음과 같습니다.

1. GitHub에서 수정 내용을 브랜치와 Pull Request로 검토합니다.
2. `main`에 병합하기 전에 로컬에서 build/test를 확인합니다.
3. 병합된 버전을 Sites에 반영할 필요가 있을 때만 별도로 배포합니다.
4. 배포 후 실제 URL에서 화면과 로그인·SAMPLE 데이터 동작을 확인합니다.

이번 문서 작성 단계에서는 이 배포 절차를 실행하지 않습니다. GitHub Actions나 GitHub Pages를 바로 연결하지 않는 이유는, 현재 사이트가 Supabase 인증·데이터와 Sites 런타임을 사용하므로 정적 GitHub Pages에 동일하게 배포된다고 가정할 수 없기 때문입니다.

## 9. 처음 협업할 때 사용할 간단한 규칙

- `main`에는 확인이 끝난 코드만 병합합니다.
- 한 사람이 한 번에 하나의 기능 또는 화면만 수정합니다.
- Commit 메시지는 한 작업을 한 문장으로 씁니다.
- Pull Request 설명에 `변경 내용`, `확인 방법`, `남은 문제`를 적습니다.
- 실제 환자·직원 정보는 사용하지 않고 `SAMPLE / MOCKUP` 데이터를 유지합니다.
- `.env`와 비밀키는 GitHub에 올리지 않습니다.
- 운영 URL에서 바로 수정하지 말고, 먼저 브랜치에서 수정합니다.
- 병합·배포 전에는 다른 사람이 한 번 이상 확인합니다.

## 10. 다음 단계에서 필요한 결정

실제 업로드를 시작할 때는 아래 세 가지만 정하면 됩니다.

1. GitHub 저장소 이름: 예) `careflow-dashboard2`
2. 저장소 공개 범위: 권장 `Private`
3. 팀원의 GitHub 사용자 이름 또는 초대 이메일

이 세 가지가 정해진 뒤에도, 첫 업로드 직전에 변경 파일과 비밀정보를 다시 확인하고 나서 저장소 생성·업로드를 진행합니다.

## 참고한 공식 문서

- [GitHub Desktop으로 기존 프로젝트 추가 및 Publish](https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop)
- [개인 저장소의 Collaborator 권한](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository)
- [개인 저장소에 Collaborator 초대](https://docs.github.com/en/enterprise-cloud@latest/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository)
- [Pull Request 빠른 시작](https://docs.github.com/en/pull-requests/get-started/pull-request-quickstart)
- [GitHub에 파일 추가 및 민감정보 주의](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)
