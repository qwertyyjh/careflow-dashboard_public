# CareFlow Dashboard2 기술 스택

## 1. 전체 요약

CareFlow Dashboard2는 프론트엔드와 백엔드 모두 **TypeScript**를 중심으로 구성되어 있습니다.
데이터베이스는 **Supabase PostgreSQL**을 사용하며, 서버리스 배포 환경은 **Cloudflare Workers 계열 환경**입니다.

## 2. 프론트엔드

| 구분 | 사용 기술 |
|---|---|
| 주요 언어 | TypeScript |
| UI 문법 | JSX/TSX |
| UI 라이브러리 | React 19 |
| 스타일 | CSS, Tailwind CSS |
| 주요 파일 | `app/page.tsx`, `app/globals.css` |
| 데이터 통신 | Supabase JavaScript Client |

프론트엔드는 React 컴포넌트를 TypeScript와 TSX 문법으로 작성합니다. 화면 스타일은 일반 CSS를 중심으로 구성하고, Tailwind CSS도 함께 사용합니다.

## 3. 백엔드

| 구분 | 사용 기술 |
|---|---|
| 주요 언어 | TypeScript |
| API 라우트 | Vinext 서버 라우트 |
| AI API 처리 | `app/api/ai/route.ts` |
| 인증·데이터 요청 | Supabase Client API |
| 서버리스 함수 | Supabase Edge Function |
| 비밀번호 재설정 함수 | `supabase/functions/password-reset/index.ts` |

별도의 Java 또는 Python 서버는 사용하지 않습니다. 백엔드 API와 서버리스 함수도 TypeScript로 작성되어 실행됩니다.

## 4. 데이터베이스 및 백엔드 서비스

| 영역 | 사용 기술 |
|---|---|
| 데이터베이스 | Supabase PostgreSQL |
| 데이터 질의 | PostgreSQL/SQL 및 Supabase API |
| 사용자 인증 | Supabase Auth |
| 실시간 동기화 | Supabase Realtime |
| 파일 저장 | Supabase Storage |
| ORM/DB 도구 | Drizzle ORM, Drizzle Kit |

## 5. 빌드 및 배포

| 구분 | 사용 기술 |
|---|---|
| 애플리케이션 프레임워크 | Vinext |
| 프론트엔드 빌드 도구 | Vite |
| 배포 환경 | Cloudflare Workers 계열 환경 |
| 배포 보조 도구 | Wrangler |
| 패키지 관리 | npm |

## 6. 한눈에 보는 구조

```text
사용자 브라우저
    ↓
React + TypeScript + TSX + CSS
    ↓
Vinext 서버 라우트 / Supabase API
    ↓
Supabase Auth · PostgreSQL · Realtime · Storage
    ↓
Cloudflare Workers 계열 배포 환경
```

## 7. 핵심 결론

- 프론트엔드 언어: **TypeScript, TSX, CSS**
- 백엔드 언어: **TypeScript**
- 데이터베이스 언어: **PostgreSQL/SQL**
- 주요 UI 프레임워크: **React**
- 주요 백엔드 서비스: **Supabase**
- Java 및 Python 서버: **사용하지 않음**
