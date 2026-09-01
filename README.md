# CareFlow Dashboard 2 — GitHub 협업용 독립 목업

이 저장소는 [CareFlow Dashboard 2 원본 Sites](https://careflow-dashboard2.abraham0925.chatgpt.site)의 화면과 상호작용을 팀 협업용으로 복제한 **SAMPLE/MOCKUP 개발본**입니다. 현재 복제본에는 최신 사이드바·환자 카드 개선을 반영했습니다. 현재 정확한 기준은 [v110.2 · Build 002](VERSION.md)이며, 변경 이력은 [CareFlow_Dashboard2_버전별_수정_개선_이력.md](CareFlow_Dashboard2_버전별_수정_개선_이력.md)와 [릴리스 이력](releases/)에서 확인할 수 있습니다.

## DB·인증 분리 원칙

- Supabase, DB, Realtime, 인증 서비스에 연결하지 않습니다.
- 실제 환자정보와 운영 데이터는 포함하지 않습니다.
- 샘플 데이터와 브라우저 `localStorage`만 사용합니다.
- 이 저장소의 변경은 원본 Sites에 자동 반영되지 않습니다.
- 원본 Sites와 기존 Supabase 연결은 별도 프로젝트에서 보존합니다.

## 실행

`index.html`을 브라우저에서 직접 열거나 정적 웹 서버로 제공합니다.

```bash
python3 -m http.server 8000
```

그 후 `http://127.0.0.1:8000`을 엽니다.

## 협업 규칙

1. 작업 전에 최신 `main`을 Pull합니다.
2. 각자 작업 브랜치를 만듭니다.
3. Push 전 최신 `main`을 다시 반영합니다.
4. 충돌·비밀키·개인정보가 있으면 Push하지 않습니다.
5. 테스트와 화면 확인 후 Pull Request를 만듭니다.
6. `main` 직접 Push와 force push는 금지합니다.

이 프로젝트는 원본 운영 데이터가 없는 개발용 복제본이므로, 새로운 기능은 먼저 이 저장소에서 검토하고 이후 원본 반영 여부를 별도로 결정합니다.
