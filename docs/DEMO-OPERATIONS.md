# CareFlow 카메라·낙상 시연 운영

## 처리 위치

- Mac/Windows PC 브라우저: 영상 표시, 침대 네 점 설정, MoveNet 자세 분석, 사건 전후 영상 보관.
- iPhone/iPad/Android: 같은 CareFlow 계정으로 로그인해 전면·후면 카메라를 PC에 전송. 촬영 화면 유지, 잠금 금지.
- Aqara G100: Aqara 앱에서 RTSP Preview 활성화 → 같은 네트워크의 PC 로컬 중계 → 그 PC의 웹사이트.
- Google Cloud: 인증된 작은 알림과 스마트폰 연결 협상 정보만 처리. 영상·RTSP 비밀번호는 전송하지 않는다.
- PostgreSQL `careflow`: `browser_fall_alerts`, `camera_pair_sessions`. 기존 테이블은 보존한다.
- 브라우저 내부 영상 저장소는 사용자의 PC 로컬 보관함이다. 서버 DB와 다르며 다른 PC로 자동 동기화하지 않는다.

## 브라우저 연결

1. PC와 스마트폰에서 같은 계정으로 로그인한다.
2. 스마트폰의 ‘내 스마트폰 연결’에서 전면/후면을 선택하고 ‘영상 보내기’를 누른다. 권한 요청을 허용한다.
3. PC의 같은 섹션에 연결 번호를 붙여 넣고 ‘영상 받기’를 누른다.
4. PC 영상에서 침대 네 모서리를 둘레 순서대로 지정·저장한다.
5. 규칙 확인을 선택하고 ‘분석 시작 · 알림 저장’을 누른다.
6. 알림이 발생하면 입력 영상을 최소 5초 더 유지한다. 파일 만드는 중 안내가 사라질 때까지 창을 유지한다.
7. PC 보관함에서 재생하거나 파일로 저장한다. 다른 PC에서는 작은 알림만 조회할 수 있다.

스마트폰 연결은 직접 WebRTC 연결이며 유료 TURN 중계를 사용하지 않는다. 서로 다른 통신망이나 기관 Wi-Fi에서 차단될 수 있다. 같은 Wi-Fi를 우선 사용한다. 전면/후면 변경 후에는 연결 번호를 새로 받아 재연결한다. 모든 운영체제의 모든 브라우저 지원을 보장하지 않는다. 발표 분석 PC는 최신 Chrome/Edge를 우선 검증한다.

## G100 로컬 중계 준비

PC에 Node.js 22 이상, FFmpeg, localhost용 신뢰 인증서가 필요하다. 인증서 신뢰 등록은 운영체제 보안 설정을 바꾸므로 사용자가 내용을 확인하고 수행한다. 사설 인증서 경고를 무시해 접속하지 않는다.

저장소 루트에서 백엔드 의존성을 설치한다.

```sh
npm ci --prefix careflow-backend
```

[mkcert 공식 설치 안내](https://github.com/FiloSottile/mkcert)에 따라 설치한 뒤 다음 명령으로 이 PC의 인증서를 준비할 수 있다. `mkcert -install`은 로컬 인증 기관을 신뢰 목록에 등록한다. 인증 기관의 개인키를 다른 사람에게 전달하지 않는다.

```sh
mkdir -p camera-relay/.local-config
mkcert -install
mkcert -cert-file camera-relay/.local-config/localhost.pem -key-file camera-relay/.local-config/localhost-key.pem localhost 127.0.0.1 ::1
```

Mac 터미널 예시(UID와 카메라 IP를 실제 값으로 교체):

```sh
RELAY_OWNER_UID='내 CareFlow UID' \
RELAY_ALLOWED_HOSTS='192.168.0.100' \
RELAY_TLS_CERT='camera-relay/.local-config/localhost.pem' \
RELAY_TLS_KEY='camera-relay/.local-config/localhost-key.pem' \
node camera-relay/local-secure.mjs
```

Windows PowerShell 예시(저장소 루트에서 실행):

```powershell
$env:RELAY_OWNER_UID='내 CareFlow UID'
$env:RELAY_ALLOWED_HOSTS='192.168.0.100'
$env:RELAY_TLS_CERT='camera-relay/.local-config/localhost.pem'
$env:RELAY_TLS_KEY='camera-relay/.local-config/localhost-key.pem'
node camera-relay/local-secure.mjs
```

PC의 CareFlow ‘Aqara 카메라’에서 RTSP URL·Username·Password를 입력한다. 입력은 `https://localhost:8443`으로만 전송된다. 카메라 주소는 로컬 중계의 허용 IP와 일치해야 한다. 중계는 PC 내부 접속만 받으며 다른 계정 토큰은 거부한다. 30분 후 연결이 만료되면 다시 연결한다.

**확인 범위:** 위 절차를 문서로 준비한 것과 실제 인증서 설치·G100 재생 성공은 다르다. 실제 시험 기록을 아래 표에 남긴다.

## 저장과 판단의 한계

- 정상 침대 자세에서는 사건 알림·영구 영상 저장이 없어야 한다. 앞 구간 준비용 프레임만 RAM에 순환 보관한다.
- 침대 밖 수평 자세를 연속 3초 관측하면 ‘낙상 의심’이다. 임상적 낙상 확정이나 실제 낙상 원인 추정이 아니다.
- 판정 시각을 중심으로 전 5초·후 5초를 선택한다. 프레임 부족·입력 중단은 부족 상태로 표시한다.
- 보관 한도는 이 브라우저 전체 20개 또는 100MB다. 한도에 도달하면 기존 파일을 덮어쓰지 않고 실패를 표시한다.
- 브라우저 데이터 삭제·시크릿 창 종료·저장 공간 회수로 파일이 사라질 수 있다. 발표용 파일은 별도로 다운로드한다.
- 알림을 전송한 뒤에는 상황을 확인하고 분석을 다시 시작한다. 창을 닫거나 다른 탭으로 이동하면 분석이 중지된다.
- 알림 저장 실패 시 같은 사건 번호로 재시도한다. 페이지를 닫으면 메모리의 미전송 사건 목록은 사라질 수 있다.

## 서버 무료 사용 운영

Google Cloud 무료 체험 계정은 유료 전환하지 않는다. 무료 체험 잔액·만료일과 서비스별 무료 한도를 확인한다. 잔액이 소진되면 유료 전환 대신 서버 사용을 중지하고 로컬 시연으로 전환한다. 구독이 없다는 사실만으로 무료 체험 상태가 확인되는 것은 아니다.

권장 배포 설정: 최소 인스턴스 0, 최대 1, 요청 때만 CPU 사용, 메모리 512MiB, 요청 시간 제한 15초, 동시 요청 8. 이는 사용량 절감 설정이며 금액의 강제 상한이 아니다. 예산 알림 역시 자동 과금 차단 장치가 아니다.

알림 새로고침은 수동이며 지속적인 서버 연결을 하지 않는다. 스마트폰 연결 대기는 최대 60초, 새 사건 저장은 서버 전체 하루 200건으로 제한한다. Cloud Run 외에도 빌드·이미지 보관·로그·인증 사용량을 함께 확인한다. Google AI Studio의 영상 생성 비용은 별도 계정·별도 조건이다.

공식 안내: https://cloud.google.com/free/docs/free-cloud-features

## 실제 기기 검증 기록

| 시험 | 결과 | 실행 날짜·기기 |
|---|---|---|
| 본인 아이폰 후면 → PC | 미검증 | |
| 본인 아이폰 전면 → PC | 미검증 | |
| 팀장 계정 → 팀장 PC | 미검증 | |
| 다른 계정 카메라 접근 차단 | HTTP 모의 시험 통과, 실기기 미검증 | |
| G100 → PC 브라우저 | 미검증 | |
| 정상 침대 자세 무알림 | 규칙 시험 통과, 실영상 미검증 | |
| 침대 밖 자세 → 서버 사건 저장 | 실영상 미검증 | |
| 사건 영상 새로고침 후 재생 | 합성 영상 브라우저 시험 통과 | 2026-09-07 |

미검증을 완료로 바꾸려면 해당 기기로 실제 동작을 확인해야 한다.
