"""Authenticated WebRTC signalling; media binds only to the configured Tailscale IP.

aiortc/aioice are deliberately pinned: aioice's address-selection hook is private.
No STUN/TURN servers, camera reopen, image queues, or database are used.
"""
import asyncio
import concurrent.futures
import fractions
import ipaddress
import logging
import re
import secrets
import threading
import time

MAX_STREAM_WIDTH = 1280
logger = logging.getLogger('careflow.rtc')


def tailnet_ip(value):
    try:
        ip = ipaddress.ip_address(value)
        return ip in ipaddress.ip_network('100.64.0.0/10') or ip in ipaddress.ip_network('fd7a:115c:a1e0::/48')
    except ValueError:
        return False


def private_offer(body):
    if body.get('type') != 'offer' or not isinstance(body.get('sdp'), str) or len(body['sdp']) > 15000:
        raise ValueError('Invalid offer')
    lines = body['sdp'].splitlines()
    if sum(line.startswith('m=video ') for line in lines) != 1 or any(line.startswith(('m=audio ', 'm=application ')) for line in lines):
        raise ValueError('One video receiver only')
    # Keep only browser candidates that can be reached inside the private
    # Tailscale network. Dropping every candidate makes non-trickle ICE
    # impossible; accepting arbitrary candidates would let signalling probe
    # LAN/public addresses and weaken the private-video boundary.
    candidates=[]
    for line in lines:
        if not line.startswith('a=candidate:'): continue
        match=re.search(r'\s(\d{1,3}(?:\.\d{1,3}){3})\s',line)
        if not match: continue
        try: address=ipaddress.ip_address(match.group(1))
        except ValueError: continue
        if address in ipaddress.ip_network('100.64.0.0/10'):
            candidates.append(line)
    if not candidates: raise ValueError('No private Tailscale ICE candidate')
    result=[]
    for line in lines:
        if line.startswith(('a=candidate:','a=end-of-candidates','a=remote-candidates:')): continue
        result.append(line)
    insert=next((i for i,line in enumerate(result) if line.startswith('a=mid:')),len(result))
    result[insert:insert]=candidates+['a=end-of-candidates']
    return '\r\n'.join(result)+'\r\n'


class VideoRTC:
    def __init__(self, state, host):
        if not tailnet_ip(host):
            raise ValueError('WebRTC requires a Tailscale IP')
        import aioice
        import aioice.ice
        import aiortc
        from aiortc.codecs import h264
        if aiortc.__version__ != '1.14.0':
            raise RuntimeError('Use the tested aiortc==1.14.0 low-delay encoder')
        # This dedicated process uses only H264 video. Bound bandwidth per
        # viewer so extra screens do not grow the shared uplink queue.
        h264.MIN_BITRATE, h264.DEFAULT_BITRATE, h264.MAX_BITRATE = 200000, 600000, 1000000
        if aioice.__version__ != '0.10.1':
            raise RuntimeError('Use the tested aioice==0.10.1 address binding')
        # This process is dedicated to CareFlow; restrict all ICE socket binding.
        aioice.ice.get_host_addresses = lambda use_ipv4, use_ipv6: [host] if (':' in host and use_ipv6 or ':' not in host and use_ipv4) else []
        self.state, self.host, self.peers = state, host, {}
        self.loop = asyncio.new_event_loop()
        self.thread = threading.Thread(target=self.loop.run_forever, daemon=True)
        self.thread.start()

    def call(self, path, body):
        future = asyncio.run_coroutine_threadsafe(self.handle(path, body), self.loop)
        try:
            return future.result(timeout=10)
        except concurrent.futures.TimeoutError:
            future.cancel()
            logger.warning('offer_timeout path=%s', path)
            return 504, {'error': '실시간 영상 연결 시간이 초과됐습니다.'}
        except (ValueError, KeyError, TypeError) as exc:
            logger.warning('offer_invalid path=%s reason=%s', path, type(exc).__name__)
            return 400, {'error': '실시간 영상 요청을 확인하세요.'}
        except Exception as exc:
            logger.exception('offer_error path=%s reason=%s', path, type(exc).__name__)
            return 503, {'error': '젯슨 영상 전송 준비를 확인하세요.'}

    async def handle(self, path, body):
        if path == '/rtc/close':
            await self.close_peer(body.get('id'))
            return 200, {'ok': True}
        if path != '/rtc/offer':
            return 404, {'error': '경로 없음'}
        sdp = private_offer(body)
        overlay_enabled = body.get('poseOverlay') == 'frame-aligned-v1'
        for identity, (pc, _) in list(self.peers.items()):
            if pc.connectionState in ('closed', 'failed'):
                await self.close_peer(identity)
        if len(self.peers) >= 4:
            logger.warning('offer_rejected reason=viewer_limit peers=%d', len(self.peers))
            return 429, {'error': '실시간 영상은 최대 4개 화면에서 볼 수 있습니다.'}
        from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription, VideoStreamTrack, RTCRtpSender
        from aiortc.mediastreams import MediaStreamError
        from av import VideoFrame
        from detection_overlay import synchronized_preview
        state = self.state
        with state.lock:
            capture = state.capture_id
            if state.frame is None or time.monotonic()-state.frame_at > 2:
                logger.warning('offer_rejected reason=stale_camera_frame age_ms=%s', round((time.monotonic()-state.frame_at)*1000) if state.frame_at else -1)
                return 503, {'error': '웹캠의 새 영상이 없습니다.'}

        class CameraTrack(VideoStreamTrack):
            def __init__(self):
                super().__init__()
                self.last, self.started, self.sent = 0, time.monotonic(), 0

            async def recv(self):
                while self.readyState == 'live':
                    await asyncio.sleep(max(.002, self.sent + 1/max(1, min(30, state.video_fps)) - time.monotonic()))
                    with state.lock:
                        if state.capture_id != capture or time.monotonic()-state.frame_at > 2:
                            logger.warning('track_stopped reason=stale_camera_frame age_ms=%s', round((time.monotonic()-state.frame_at)*1000))
                            raise MediaStreamError
                        at = state.frame_at
                        frame = state.frame if at != self.last and state.frame is not None else None
                    if frame is None:
                        continue
                    self.last, self.sent = at, time.monotonic()
                    if overlay_enabled:
                        frame = await asyncio.to_thread(synchronized_preview, state, frame, at)
                    # Keep capture and inference at camera resolution on Jetson,
                    # but bound the encoded stream so large USB-camera frames do
                    # not build latency in H.264 encode/network/browser decode.
                    if frame.shape[1] > MAX_STREAM_WIDTH:
                        import cv2
                        height = max(1, round(frame.shape[0] * MAX_STREAM_WIDTH / frame.shape[1]))
                        frame = cv2.resize(frame, (MAX_STREAM_WIDTH, height), interpolation=cv2.INTER_AREA)
                    video = VideoFrame.from_ndarray(frame, format='bgr24')
                    video.pts = max(0, round((at-self.started)*90000))
                    video.time_base = fractions.Fraction(1, 90000)
                    return video
                raise MediaStreamError

        pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
        track = CameraTrack()
        identity = secrets.token_urlsafe(24)
        self.peers[identity] = (pc, track)

        @pc.on('connectionstatechange')
        async def changed():
            logger.warning('peer_state state=%s peers=%d', pc.connectionState, len(self.peers))
            if pc.connectionState in ('failed', 'closed'):
                await self.close_peer(identity)

        async def expire():
            await asyncio.sleep(20)
            if pc.connectionState != 'connected':
                logger.warning('peer_expired reason=no_connection state=%s', pc.connectionState)
                await self.close_peer(identity)
                return
            await asyncio.sleep(580)  # Reauthenticate at least every ten minutes.
            logger.warning('peer_expired reason=session_lifetime')
            await self.close_peer(identity)

        try:
            await pc.setRemoteDescription(RTCSessionDescription(sdp=sdp, type='offer'))
            pc.addTrack(track)
            for tr in pc.getTransceivers():
                if tr.kind == 'video':
                    tr.setCodecPreferences([c for c in RTCRtpSender.getCapabilities('video').codecs if c.mimeType.lower() == 'video/h264'])
            await pc.setLocalDescription(await pc.createAnswer())
            asyncio.create_task(expire())
            return 200, {'id': identity, 'type': 'answer', 'sdp': pc.localDescription.sdp, 'captureId': capture}
        except BaseException:
            await self.close_peer(identity)
            raise

    async def close_peer(self, identity):
        item = self.peers.pop(identity, None)
        if item:
            pc, track = item
            track.stop()
            await pc.close()

    def close(self):
        async def all_peers():
            for identity in list(self.peers):
                await self.close_peer(identity)
        asyncio.run_coroutine_threadsafe(all_peers(), self.loop).result(timeout=5)
        self.loop.call_soon_threadsafe(self.loop.stop)
        self.thread.join(timeout=5)
