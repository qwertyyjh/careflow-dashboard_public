# CareFlow camera relay

The same relay runs on the temporary Mac provider, the future Jetson provider,
or a Google Compute Engine VM. It accepts one authenticated Aqara RTSP session
and exposes a short HLS playlist. The browser never receives the RTSP password.

## Provider switch

Set `RELAY_PROVIDER=mac` on the Mac relay and `RELAY_PROVIDER=jetson` on the
Jetson relay. Point the CareFlow backend's `CAMERA_RELAY_BASE_URL` at whichever
relay is active. Switching providers is a deployment/configuration change, not
a browser change.

Set `RELAY_ALLOWED_HOSTS` to the exact Aqara IP address or addresses. The relay
rejects every other RTSP host to prevent an authenticated user from turning the
relay into an internal-network scanner.

## Run on Mac

Install dependencies once, copy `.env.example` to `.env`, set a random token and
an HTTPS playback base URL, then run `npm start`. The Mac must be on the same
LAN as the Aqara camera, or have an approved Tailscale subnet route.

## Run on Jetson or Google Cloud

Use the Dockerfile. The Jetson must be on the camera LAN and advertise that LAN
route to Tailscale. A Google Cloud VM can run the same image and reach the
camera through the Tailscale route. Do not expose RTSP port 8554 publicly.

HLS is intentionally used as the first proof path because it is simpler to
verify across browsers; it adds latency. WebRTC can be added later without
changing the CareFlow authentication contract.

## Playback access

`RELAY_API_TOKEN` must be a random value of at least 32 characters. The template
placeholder is rejected. Only the backend uses this permanent token.
An authenticated `/v1/sessions` request includes the signed-in user's `subject`.
Its response contains an unguessable playback URL, valid for five minutes.
Both the playlist and its relative segments require that session capability.
The old public `/hls/aqara.m3u8` URL is disabled, including files left by old runs.

Treat playback URLs as temporary passwords: do not log or share them. Configure
the HTTPS proxy to redact `/hls/*` access paths. A copied URL can be used until
expiry; this is a bearer link, not a second Firebase login check. Reconnect for a
fresh URL after expiry. Stop, replacement or FFmpeg termination revokes the old
session immediately and removes its unique temporary folder. No camera relay
has been deployed or tested with real equipment as part of this source change.
