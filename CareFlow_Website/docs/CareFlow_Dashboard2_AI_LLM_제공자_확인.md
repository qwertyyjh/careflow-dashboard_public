# CareFlow Dashboard2 AI·LLM 제공자 확인

## 결론

이 사이트의 AI 기능은 특정 회사의 단일 AI 모델만 사용하는 구조가 아닙니다. 사용자가 AI 제공자와 모델을 선택할 수 있으며, 현재 화면의 기본 선택값은 다음과 같습니다.

> **기본 선택: Groq를 통해 호출하는 `Llama 3.1 8B`**

여기서 구분할 점은 다음과 같습니다.

- **Groq**: 모델을 실행·호출하는 클라우드 추론 제공자입니다.
- **Llama 3.1 8B**: Meta가 공개한 모델 계열입니다.
- 따라서 화면의 기본값을 회사 기준으로 말하면 **Groq의 API 경로를 사용하고, 모델 자체는 Meta의 Llama 3.1 8B**입니다.

## 사이트에서 선택 가능한 제공자와 모델

| 화면에 표시된 제공자 | 선택 가능한 모델 | 의미 |
|---|---|---|
| Groq | Llama 3.1 8B, GPT-OSS 20B, GPT-OSS 120B, Qwen 3.6 27B | Groq API 경로로 호출 |
| Gemini | Gemini 2.5 Flash, Gemini 2.5 Flash-Lite, Gemini 2.0 Flash | Google Gemini API 경로로 호출 |
| OpenRouter | 무료 모델 자동 선택, Llama 3.2 3B, DeepSeek R1 0528, Nemotron 3.5 Lightning, LFM 2.5 2.6B, Dots3 Note | OpenRouter API를 통해 선택 모델 호출 |

사이트의 AI 패널에는 “원하는 제공자·모델을 선택”할 수 있다고 표시되어 있으며, 위 세 가지 제공자 그룹이 실제 선택 목록으로 노출됩니다.

## 실제 요청 흐름

사이트 프론트엔드는 사용자가 선택한 `provider`, `model`, `question`을 사이트의 `/api/ai` 경로로 보냅니다. 서버 라우트는 선택값에 따라 다음 외부 API 중 하나를 호출하도록 작성되어 있습니다.

| 선택값 | 외부 호출 주소 | 서버 키 이름 |
|---|---|---|
| `groq` | `https://api.groq.com/openai/v1/chat/completions` | `GROQ_API_KEY` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` | `GEMINI_API_KEY` |
| `openrouter` | `https://openrouter.ai/api/v1/chat/completions` | `OPENROUTER_API_KEY` |

즉, 사용자가 선택한 모델에 따라 실제 LLM 제공 경로가 달라집니다.

## 별도 AI 로그인·개인 API 키 없이 무료로 사용할 수 있는 모델

먼저 “사용자가 별도 AI 계정을 만들지 않아도 되는 것”과 “사이트 운영자도 API 연결이 전혀 필요 없는 것”은 다릅니다.

### 현재 사이트의 클라우드 모델

현재 Dashboard2의 AI 패널은 사용자에게 별도 Groq·Google·OpenRouter 로그인을 요구하지 않고, 사이트 운영자가 등록한 서버 키를 사용하도록 작성되어 있습니다. 그러나 서버 라우트에는 다음 키 검사가 들어 있습니다.

- Groq 선택: `GROQ_API_KEY` 필요
- Gemini 선택: `GEMINI_API_KEY` 필요
- OpenRouter 선택: `OPENROUTER_API_KEY` 필요

따라서 현재 사이트에서 다음 모델을 **사용자가 자기 키를 입력하지 않고** 이용하는 것은 가능하도록 설계되어 있지만, 운영자가 서버 키를 등록하지 않은 상태에서는 무료 모델이라도 호출되지 않습니다. 실제 공개 화면에서도 제공자 상태가 “서버 키 등록 필요”로 표시됩니다.

| 선택지 | 무료 사용의 의미 | 별도 API 키 없이 사이트에서 바로 사용 가능한가 |
|---|---|---|
| Groq 모델 | 계정·모델별 무료 플랜 한도 안에서 사용 가능 | 사용자 키는 불필요하지만 사이트 서버의 `GROQ_API_KEY`는 필요 |
| Gemini 모델 | 일부 모델에 무료 API 사용량이 제공됨 | 사용자 키는 불필요하지만 사이트 서버의 `GEMINI_API_KEY`는 필요 |
| OpenRouter `:free` 모델 / `openrouter/free` | 무료 모델 또는 무료 라우터 사용. 모델별 한도·가용성 변동 | 사용자 키는 불필요하지만 사이트 서버의 `OPENROUTER_API_KEY`는 필요 |

공식 문서도 같은 경계를 보여줍니다. Groq API 시작 절차는 API 키 생성을 요구하고, Gemini API는 요청 인증을 위해 API 키가 필요합니다. OpenRouter의 `:free` 모델은 무료일 수 있지만 무료 변형은 유료 모델과 다른 제한·가용성을 가질 수 있으며, API로 호출할 때는 사이트 서버의 API 키가 필요합니다. 무료는 “무제한·무인증”을 의미하지 않습니다.

### 완전한 무키·무로그인 방식의 후보: 브라우저 내 WebLLM

사용자와 사이트 운영자 모두 별도 AI 로그인이나 외부 LLM API 키를 사용하지 않으려면, 모델을 사용자의 브라우저에서 직접 실행하는 방식이 필요합니다. 현재 가장 현실적인 후보는 **WebLLM + WebGPU**입니다.

- WebLLM은 서버 지원 없이 브라우저 안에서 모델을 실행하고 WebGPU로 가속할 수 있습니다.
- WebLLM의 공식 사전 구성 목록에는 저사양 후보인 `Llama-3.2-1B-Instruct-q4f16_1-MLC` 및 `q4f32` 계열이 포함되어 있습니다.
- 첫 실행 때 모델 파일과 실행 라이브러리를 내려받아야 하므로 “첫 실행부터 완전 오프라인”은 아닙니다. 이후 브라우저 캐시·Service Worker를 사용해 재다운로드를 줄이는 방식으로 구성할 수 있습니다.
- 브라우저의 WebGPU 지원 여부, 메모리, 모델 용량에 따라 속도와 사용 가능 여부가 달라집니다.
- WebLLM은 현재 Dashboard2에 설치되어 있지 않습니다. 따라서 아래 모델은 **현재 사이트에서 이미 사용 가능한 모델이 아니라, 무키 방식으로 추가 개발할 때의 추천 후보**입니다.

| 추천 후보 | 실행 방식 | 장점 | 제한 |
|---|---|---|---|
| `Llama-3.2-1B-Instruct-q4f16_1-MLC` | WebLLM·브라우저 WebGPU | 별도 AI 로그인·API 키 없이 실행 가능, 비교적 작은 모델 | 긴 환자 요약·복잡한 표 설계에는 품질 한계, 첫 모델 다운로드 필요 |
| `Llama-3.2-1B-Instruct-q4f32_1-MLC` | WebLLM·브라우저 WebGPU | q4f16보다 정밀도를 우선하는 선택 | 메모리·다운로드 부담 증가 |

Hugging Face Transformers.js도 ONNX 모델을 브라우저에서 실행하고 `device: "webgpu"`를 선택할 수 있는 대안입니다. 다만 이것은 AI 제공자가 아니라 브라우저 실행 도구이므로, 실제 모델 파일의 지원 여부와 라이선스를 모델별로 확인해야 합니다. Ollama·LM Studio 같은 방식은 로컬 실행이 가능하지만 프로그램 설치와 로컬 API 또는 서버 연결이 필요하므로, 여기서 말하는 “별도 API 연결 없음”의 정확한 후보에서는 제외합니다.

### 무료·무키 사용에 대한 최종 판단

1. **현재 사이트에서 즉시 확인된 무키 모델: 없음** — 현재 구현은 세 클라우드 제공자 모두 서버 키를 요구합니다.
2. **사용자가 별도 AI 로그인 없이 이용할 수 있는 구현 후보: Groq·Gemini·OpenRouter** — 운영자가 서버 키를 등록하고 무료 한도 안에서 운영하는 경우입니다.
3. **운영자 서버 키까지 없애는 구현 후보: WebLLM의 Llama 3.2 1B 계열** — 브라우저 내 실행으로 추가 개발해야 하며, 현재 사이트에 연결되어 있지는 않습니다.

## AI LLM을 이용한 Excel 생산성 기능 설계

### 현재 구현 상태

현재 Dashboard2에는 AI 답변 기능과 별도로 SAMPLE XLSX 생성 기능이 있습니다. `app/sample-xlsx.ts`는 다음 파일을 결정적인 코드로 생성합니다.

- 환자 상태·활력징후
- 복약·수액 시간표
- 교대 인수인계장
- 물리치료 시간표
- 환자별 수납 현황

현재 AI 패널은 질문을 `/api/ai`에 보내 텍스트 답변을 받는 기능이고, AI가 Excel 파일을 직접 생성하거나 Excel 작업공간과 연결되어 있지는 않습니다. 따라서 아래 기능은 **추가 개발 설계안**입니다.

### 권장 처리 구조

AI에게 XLSX 바이너리를 직접 만들게 하지 않고, AI는 “정리 방법과 설명이 포함된 구조화된 보고서 계획”만 만들게 한 뒤, 실제 행·수치·파일 생성은 애플리케이션 코드가 담당하는 방식이 안전합니다.

```text
사용자 요청
  ↓
보고서 종류·병동·병실·기간·표시 범위 선택
  ↓
Supabase에서 권한에 맞는 데이터 조회
  ↓
환자명·연락처 등 직접 식별자 제거 또는 권한별 마스킹
  ↓
LLM이 JSON 형식의 보고서 계획·요약·주의사항 생성
  ↓
JSON Schema + 업무 규칙 + 원본 데이터 대조
  ↓
검증된 행을 결정적 XLSX 생성기에 전달
  ↓
미리보기 → 담당자 확인 → 다운로드·비공개 보관
```

Groq와 OpenRouter는 JSON Schema 기반 Structured Outputs를 지원하는 모델을 제공하고, Gemini도 JSON Schema 일부를 이용한 구조화 출력을 지원합니다. 다만 구조가 맞는 JSON이라고 해서 내용이 사실이라는 뜻은 아니므로, 애플리케이션에서 원본 데이터와 수치·상태를 반드시 다시 대조해야 합니다.

### 추가할 AI 생산성 메뉴

AI 패널 또는 엑셀 작업공간에 다음 선택지를 추가하는 방식이 적절합니다.

| 기능 | 사용자 입력 | 생성할 시트 예시 |
|---|---|---|
| 환자 정보 정리 Excel | 대상 기간, 병동, 환자 범위, 표시 항목 | `생성정보`, `환자 요약`, `활력징후`, `복약·수액`, `인수인계·알림` |
| 병실별 환자 현황 Excel | 병동, 병실 범위, 기준 시각 | `병동 요약`, `병실별 점유`, `병실별 환자`, `미조치 알림` |
| 병동별 운영 현황 Excel | 병동, 날짜, 집계 기준 | `병동 KPI`, `병동별 병실 현황`, `환자 상태 집계`, `인수인계 진행률` |
| 인수인계 초안 Excel | 근무조, 날짜, 우선순위 기준 | `교대 요약`, `우선 확인`, `환자별 인계`, `미입력 항목` |

### 환자 정보 정리 Excel의 안전한 필드 예시

AI가 원본 환자 정보를 임의로 재구성하지 않도록, 행 데이터는 Supabase 조회 결과에서 결정적으로 만들고 AI는 요약 문구·정렬·주의사항만 보조하게 합니다.

| 열 | 생성 방법 | 권장 보호 수준 |
|---|---|---|
| 환자 코드 | DB의 내부 표시용 코드 | 이름 대신 사용 |
| 병동·병실·침상 | DB 원본 값 | 접근 권한에 따라 표시 |
| 입원 상태 | 허용된 상태값 매핑 | 자유 문장 생성 금지 |
| 최근 활력징후 | 가장 최근 측정 행을 코드로 선택 | 측정 시각 함께 기록 |
| 복약·수액 상태 | DB 상태값 집계 | 진단·처방 해석 금지 |
| 미조치 알림 수 | 서버 또는 코드에서 COUNT | LLM 계산값 사용 금지 |
| 인수인계 완료 여부 | 교대 상태 테이블과 대조 | 승인 시각·담당자 기록 |
| AI 요약·주의사항 | 구조화 출력 후 담당자 검토 | 의료 판단 문구 금지 |

### 병실·병동별 현황 Excel의 계산 규칙

점유율, 빈 침상 수, 미조치 알림 수, 인수인계 완료율과 같은 숫자는 LLM에게 계산시키지 않고 코드 또는 SQL로 계산해야 합니다.

- 점유율 = 입원 상태 환자 수 ÷ 병상 수 × 100
- 빈 침상 수 = 병상 수 − 입원 상태 환자 수
- 미조치 알림 수 = `acknowledged_at IS NULL`인 알림 수
- 최신 활력징후 = 환자별 `measured_at` 최대 행
- 인수인계 완료율 = 완료된 대상 수 ÷ 전체 대상 수 × 100

LLM은 “1병동에서 우선 검토할 항목은 무엇인지”와 같은 설명을 만들 수 있지만, 위 숫자를 원본 DB와 대조하지 않은 상태로 Excel에 기록해서는 안 됩니다.

### 구현 순서

1. **보고서 요청 스키마 추가**: `report_type`, `ward`, `rooms`, `date_from`, `date_to`, `columns`, `anonymization_level`을 정의합니다.
2. **전용 서버 경로 추가**: 기존 `/api/ai`의 단순 답변 분기와 분리해 `/api/ai/report-plan` 또는 `/api/reports/preview`를 추가합니다.
3. **구조화 출력 적용**: 선택 모델이 지원하면 `response_format: json_schema` 또는 Gemini의 JSON MIME·스키마를 사용합니다. 지원하지 않는 모델은 JSON을 받은 뒤 서버에서 다시 검증하고 실패하면 재시도합니다.
4. **권한 있는 데이터 조회**: 브라우저에서 받은 환자 목록을 그대로 신뢰하지 말고 서버에서 로그인 사용자·역할·병동 권한을 확인한 뒤 조회합니다.
5. **결정적 XLSX 생성**: 검증된 행을 `createSampleWorkbook`의 확장 버전에 전달하고, `patient_summary`, `room_status`, `ward_status` 같은 새 `exportType`을 추가합니다.
6. **미리보기와 확인**: 표의 행 수, 병동·병실 범위, 누락값, 마지막 갱신 시각을 화면에 표시하고 담당자가 확인한 뒤 다운로드를 허용합니다.
7. **비공개 보관**: 현재 SAMPLE 구조의 `sample-exports`와 `sample_export_files` 패턴을 참고하되, 실제 데이터에는 Auth·역할별 RLS·만료형 서명 URL·감사 로그를 적용합니다.

### AI에 전달하지 않아야 하는 내용

- 주민등록번호, 전화번호, 상세 주소
- 실명 전체와 병력·진료기록을 결합한 원문
- 진단·처방·투약 결정을 요구하는 문장
- QR 원문 토큰, 비밀번호, API 키, 세션 정보
- 권한 확인 없이 병동 전체 환자 데이터를 묶은 원본 덤프

현재 `app/api/ai/route.ts`도 개인정보·실제 환자·진단·처방 관련 질문을 차단하는 SAMPLE 전용 제한을 두고 있습니다. 실제 환자용 생산성 기능으로 전환할 때는 이 제한을 제거하는 것이 아니라, 권한 확인과 데이터 최소화 정책을 별도로 설계해야 합니다.

### 구현 여부 요약

| 항목 | 현재 상태 |
|---|---|
| 사용자가 제공자·모델 선택 | 구현됨 |
| 사용자 개인 AI 로그인·키 입력 없이 클라우드 AI 사용 | 화면상 설계됨. 단, 운영자 서버 키 필요 |
| 서버 키 없이 브라우저에서 LLM 실행 | 미구현. WebLLM 추가 개발 필요 |
| SAMPLE XLSX 생성 | 구현됨 |
| AI가 환자·병실·병동 보고서 계획을 생성 | 미구현 |
| AI 결과를 검증해 환자·병실·병동 XLSX로 변환 | 미구현. 결정적 XLSX 생성기 확장 필요 |
| 실제 환자정보용 권한·감사·보안 | 현재 SAMPLE 전용. 운영 전 별도 구현 필요 |

## 이번 확인에서 검증된 사실과 미검증 사항

### 확인된 사실

1. 2026-08-25에 공개 사이트의 AI 패널을 열어 기본 선택값이 `Groq · Llama 3.1 8B`임을 확인했습니다.
2. 공개 사이트 화면에서 Groq, Gemini, OpenRouter 모델 목록을 확인했습니다.
3. 로컬 Dashboard2 소스의 모델 목록과 서버 라우트가 사이트 화면과 일치하는지 대조했습니다.
4. AI 기능은 실제 환자정보가 아닌 SAMPLE/MOCKUP 질문을 처리하도록 제한하는 코드가 있습니다.

### 아직 확인할 수 없는 사항

- 이번 점검에서는 질문을 실제로 제출하지 않았습니다. 따라서 현재 배포 환경에 `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` 중 어떤 키가 등록되어 있는지와 실제 호출 성공 여부는 확인하지 않았습니다.
- 사이트 화면에는 각 제공자 사용량 상태가 “서버 키 등록 필요”로 표시됩니다. 따라서 **구현된 선택지**와 **현재 실제로 활성화된 제공자**를 동일하다고 단정할 수 없습니다.
- OpenRouter의 “무료 모델 자동 선택”은 고정된 하나의 회사 모델을 뜻하지 않고, OpenRouter가 당시 이용 가능한 무료 모델을 선택하는 방식입니다.

## 근거 파일

- 화면의 제공자·모델 목록 및 기본값: [`app/SampleAiPanel.tsx`](../app/SampleAiPanel.tsx) 9–33행
- 프론트엔드의 `/api/ai` 요청: [`app/SampleAiPanel.tsx`](../app/SampleAiPanel.tsx) 47–62행
- 서버의 허용 모델·외부 API 주소·환경변수 분기: [`app/api/ai/route.ts`](../app/api/ai/route.ts) 5–64행
- 현재 XLSX 생성기와 파일명: [`app/sample-xlsx.ts`](../app/sample-xlsx.ts) 1–56행
- Excel 작업공간의 생성·Storage 업로드·파일 목록 저장: [`app/page.tsx`](../app/page.tsx) 392–414행
- SAMPLE Excel Storage·메타데이터 스키마: [`db/sample-excel-workspace.sql`](../db/sample-excel-workspace.sql)
- 확인 대상 사이트: [CareFlow Dashboard2](https://careflow-dashboard2.abraham0925.chatgpt.site/?v=15)

## 공식 참고자료

- [WebLLM 공식 저장소](https://github.com/mlc-ai/web-llm) — 브라우저 내 WebGPU 실행, 서버 지원 없는 구조
- [WebLLM 공식 모델 설정](https://github.com/mlc-ai/web-llm/blob/main/src/config.ts) — Llama 3.2 1B 계열 모델 기록
- [Hugging Face Transformers.js WebGPU 가이드](https://huggingface.co/docs/transformers.js/en/guides/webgpu) — 브라우저 내 ONNX·WebGPU 실행 방식
- [Groq API Quickstart](https://console.groq.com/docs/quickstart) — API 키 생성·환경변수 사용
- [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs) — JSON Schema 기반 구조화 출력
- [Gemini API 키 안내](https://ai.google.dev/gemini-api/docs/api-key) — Gemini API 요청 인증
- [Gemini API 가격·무료 등급](https://ai.google.dev/gemini-api/docs/pricing) — 무료 등급·사용량 제한
- [Gemini Structured Output](https://ai.google.dev/gemini-api/docs/structured-output) — JSON Schema 기반 구조화 출력
- [OpenRouter 무료 모델 변형](https://openrouter.ai/docs/guides/routing/model-variants/free) — `:free` 모델의 비용·제한
- [OpenRouter Structured Outputs](https://openrouter.ai/docs/guides/features/structured-outputs) — JSON Schema 기반 구조화 출력

## 한 줄 요약

현재 기본값은 **Groq 경로의 Meta Llama 3.1 8B**이고, 사이트 구조상 **Google Gemini 또는 OpenRouter의 여러 모델로도 바꿔 사용할 수 있습니다.** 다만 실제 운영 환경에서 어느 키가 등록되어 호출되는지는 별도 실행 테스트 없이는 확정할 수 없습니다.
