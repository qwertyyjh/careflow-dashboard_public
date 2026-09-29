"""Private Tailscale Serve backend. Python 3.8+; never bind to a LAN/public address."""
import argparse
import base64
import copy
import hmac
import hashlib
import json
import os
# Dependencies must be installed deliberately; never auto-install at runtime.
os.environ['YOLO_AUTOINSTALL'] = 'false'
import re
import secrets
import threading
import time
import traceback
import uuid
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from rules import FALL_HOLD_SECONDS, Temporal, observe, valid_polygon, overlap
from zone_storage import camera_signature, save_zones, load_zones

MAX_ANALYSIS_AGE = 1.5
DETECTION_STALE_AGE = 1.5


class State:
    def __init__(self, zones_path=None, auto_floor=False, require_model_fusion=False, camera_id="camera-1", camera_label="카메라 1"):
        self.camera_id, self.camera_label = camera_id, camera_label
        self.event_signer = None
        from event_media import EventMedia
        self.event_media = EventMedia()
        self.zones_path = zones_path
        self.auto_floor = auto_floor
        self.video_fps = 30
        self.capture_fps = None
        self.gpu_lock = threading.Lock()
        self.floor_mask, self.floor_at, self.floor_status = None, 0, 'loading'
        self.camera_signature = None
        self.lock = threading.RLock()
        self.boot = str(uuid.uuid4())
        self.config = None
        self.version = 0
        self.capture_id = str(uuid.uuid4())
        self.frame = None
        self.frame_at = 0
        self.size = (0, 0)
        self.jpeg = None
        self.jpeg_at = 0
        self.analysis_at = 0
        self.applied = 0
        self.results = {}
        self.detections, self.detections_at = [], 0
        self.pose_frame, self.pose_identity = None, None
        self.preview_lock = threading.Lock()
        self.preview_identity, self.preview_frame = None, None
        self.preview_track_identity, self.preview_track_frame = None, None
        self.preview_track_at, self.preview_track_model_at, self.preview_track_detections = 0, 0, []
        self.overlay_render_ms, self.overlay_error = None, False
        self.inference_ms = None
        self.pose_pipeline_ms = None
        self.pose_predict_ms = None
        self.detect_predict_ms = None
        self.fallback_predict_ms = None
        self.classifier_ms = None
        self.analysis_frame_age_ms = None
        self.detection_reason = '모델 분석 대기'
        self.model_name = ''
        self.models = {}
        self.require_model_fusion = require_model_fusion
        self.events = deque(maxlen=200)
        self.seq = 0
        self.error = '카메라·모델 준비 중'
        self.rules = {}

    def active_floor(self):
        # Caller holds the state lock; published masks are immutable.
        if not self.config or self.config.get('floorMode') != 'auto': return None
        return self.floor_mask if self.floor_status == 'ready' and time.monotonic()-self.floor_at < 12 else None

    def snapshot(self):
        with self.lock:
            now = time.monotonic()
            fresh = now-self.frame_at < 2 and now-self.analysis_at < 2
            return dict(cameraId=self.camera_id, cameraLabel=self.camera_label, bootId=self.boot, config=copy.deepcopy(self.config), configVersion=self.version,
                        appliedVersion=self.applied, captureId=self.capture_id, width=self.size[0], height=self.size[1],
                        state='active' if fresh and self.config and self.applied == self.version else 'unknown',
                        detail=self.error, frameAgeMs=round((now-self.jpeg_at)*1000) if self.jpeg_at else None,
                        modelFile=self.model_name, fallHoldSeconds=FALL_HOLD_SECONDS,
                        models=copy.deepcopy(self.models),
                        autoFloor=dict(available=self.auto_floor, state=self.floor_status if self.active_floor() is not None or self.floor_status != 'ready' else 'uncertain', coverage=round(float(self.active_floor().mean()),4) if self.active_floor() is not None else 0),
                        detections=copy.deepcopy(self.detections) if now-self.detections_at < DETECTION_STALE_AGE else [],
                        poseOverlayMode='frame-aligned-v1',
                        poseOverlayStatus='unavailable' if self.overlay_error else 'ready',
                        poseAgeMs=round(min(600000, max(0, now-self.detections_at)*1000)) if self.detections_at else None,
                        overlayRenderMs=self.overlay_render_ms,
                        captureFps=self.capture_fps,
                        inferenceMs=self.inference_ms,
                        posePipelineMs=self.pose_pipeline_ms,
                        posePredictMs=self.pose_predict_ms,
                        detectPredictMs=self.detect_predict_ms,
                        fallbackPredictMs=self.fallback_predict_ms,
                        classifierMs=self.classifier_ms,
                        analysisFrameAgeMs=self.analysis_frame_age_ms,
                        detectionReason=self.detection_reason,
                        holdSeconds={key: round(min(FALL_HOLD_SECONDS, max(0, rule.last-rule.since)), 1)
                                     for key, rule in self.rules.items()
                                     if fresh and rule.since is not None and rule.last is not None},
                        rearm={key: dict(ready=not rule.latched, recoverySeconds=round(min(3, max(0, rule.last-rule.recovery)), 1) if rule.last is not None and rule.recovery is not None else 0) for key, rule in self.rules.items()} if fresh else {},
                        results=copy.deepcopy(self.results) if fresh else {}, events=list(self.events), sequence=self.seq,
                        storage='memory-only', configStorage='jetson-file' if self.zones_path else 'memory-only',
                        model=('YOLO11s-Pose' if self.models.get('modelSet') == 's' else
                               'YOLOv8-Pose + YOLOv8-Detect + TensorRT posture classifier' if self.require_model_fusion else 'YOLOv8-Pose'))

    def configure(self, body, persist=True):
        with self.lock:
            if type(body.get('configVersion')) is not int or body['configVersion'] != self.version:
                return 409, {'error': '다른 화면에서 설정이 바뀌었습니다. 다시 연결하세요.'}
            if body.get('bootId') != self.boot or body.get('captureId') != self.capture_id or time.monotonic()-self.frame_at > 2:
                return 409, {'error': '현재 영상에서 구역을 다시 지정하세요.'}
            mode = body.get('floorMode', (self.config or {}).get('floorMode', 'auto' if self.auto_floor else 'manual'))
            disabled = mode in ('disabled', 'outside_beds')
            beds = body.get('beds')
            if (not re.fullmatch(r'[0-9]{1,4}', str(body.get('roomId', ''))) or
                (body.get('width'), body.get('height')) != self.size or
                not isinstance(beds, list) or len(beds) not in (1, 2, 4, 6) or
                any(not isinstance(b, dict) or not re.fullmatch('[1-6]', str(b.get('id', ''))) or not valid_polygon(b.get('points')) for b in beds) or
                len({b['id'] for b in beds}) != len(beds) or
                (body.get('floor') != [] if disabled else not valid_polygon(body.get('floor')))):
                return 400, {'error': '침대·바닥 네 모서리와 영상 크기를 확인하세요.'}
            safe_zones = body.get('safeZones', [])
            if (not isinstance(safe_zones, list) or len(safe_zones) > 12 or
                any(not isinstance(z, dict) or not isinstance(z.get('id'), str) or
                    not re.fullmatch(r'[A-Za-z0-9_-]{1,32}', z['id']) or
                    z.get('kind') not in ('chair', 'caregiver_bed') or
                    not valid_polygon(z.get('points')) for z in safe_zones) or
                len({z['id'] for z in safe_zones}) != len(safe_zones)):
                return 400, {'error': '의자·보호자 침대 구역은 최대 12개이며 올바른 네 모서리가 필요합니다.'}
            # Duplicate/overlapping beds make attribution ambiguous: reject them.
            floors = body.get('floorRegions', [] if disabled else None)
            if floors is None:
                # Older clients can edit the first floor without erasing the
                # additional floor regions created by a newer client.
                floors = [body['floor']] + (self.config or {}).get('floorRegions', [])[1:]
            if (floors != [] if disabled else (not isinstance(floors, list) or not 1 <= len(floors) <= 4 or any(not valid_polygon(p) for p in floors) or floors[0] != body['floor'])):
                return 400, {'error': '바닥 구역은 1~4개이며 각각 네 모서리가 필요합니다.'}
            for i, a in enumerate(beds):
                for b in beds[i+1:]:
                    if overlap(a['points'], b['points']):
                        return 400, {'error': '침대 구역은 서로 겹치지 않게 지정하세요.'}
            mode = body.get('floorMode', (self.config or {}).get('floorMode', 'auto' if self.auto_floor else 'manual'))
            if mode not in ('auto','manual','disabled','outside_beds') or mode == 'auto' and not self.auto_floor:
                return 400, {'error':'바닥 자동 인식 모델의 설치 상태를 확인하세요.'}
            next_config = dict(roomId=str(body['roomId']), beds=copy.deepcopy(beds), floor=copy.deepcopy(body['floor']),
                               floorRegions=copy.deepcopy(floors), floorMode=mode, safeZones=copy.deepcopy(safe_zones),
                               width=self.size[0], height=self.size[1], configVersion=self.version+1, captureId=self.capture_id)
            if persist and self.zones_path:
                try: save_zones(self.zones_path, self.camera_signature, next_config)
                except (OSError, ValueError): return 503, {'error': '젯슨 구역 파일 저장 실패 · 이전 설정을 유지합니다.'}
            self.version += 1
            self.config = next_config
            self.floor_mask, self.floor_at, self.floor_status = None, 0, 'loading'
            self.rules = {b['id']: Temporal(max_gap=MAX_ANALYSIS_AGE) for b in beds}
            self.applied, self.analysis_at, self.results = 0, 0, {}
            self.error = '젯슨의 새 구역 적용 대기'
            return 200, self.snapshot()

    def restore_saved(self):
        if not self.zones_path: return
        with self.lock:
            try:
                config = load_zones(self.zones_path, self.camera_signature, self.size)
                if config is None:
                    self.error = '침대·바닥 구역 설정 필요 · 카메라/영상 크기를 확인하세요'
                    return
                body = dict(config, bootId=self.boot, captureId=self.capture_id, configVersion=self.version)
                code, _ = self.configure(body, persist=False)
                if code != 200: self.error = '저장된 구역을 확인할 수 없습니다. 젯슨에서 다시 지정하세요.'
            except (OSError, ValueError, TypeError, KeyError):
                self.error = '저장된 구역 파일 확인 실패 · 젯슨에서 다시 지정하세요'

    def analyze(self, people, config, captured_at, now=None, scene_empty=False):
        now = time.monotonic() if now is None else now
        with self.lock:
            if not self.config or self.config != config:
                return
            from auto_floor import mask_support
            support = (lambda points: mask_support(self.active_floor(), points)) if config.get('floorMode') == 'auto' else None
            frame_age = max(0, now-captured_at)
            result = observe(people, config, support, self.require_model_fusion) if frame_age <= MAX_ANALYSIS_AGE else {b['id']: ('unknown', None) for b in config['beds']}
            self.applied = self.version
            self.analysis_at = now
            self.analysis_frame_age_ms = round(frame_age*1000)
            self.error = '바닥 구역 없음 · 낙상 판정 중지' if config.get('floorMode') == 'disabled' else '측면 영상 분석 중 · 판단 불가는 정상 판정이 아닙니다'
            self.results = {key: value[0] for key, value in result.items()}
            if frame_age > MAX_ANALYSIS_AGE:
                self.detection_reason = '분석 프레임 지연 · 최신 프레임 재시도 중'
            elif not people:
                self.detection_reason = '사람 관절·자세 결과 없음 · 카메라 각도 또는 포즈 모델 확인 필요'
            elif any(value[0] == 'lying' for value in result.values()):
                self.detection_reason = '침대 밖 눕기 후보 · 3초 연속 확인 중'
            elif all(value[0] == 'normal' for value in result.values()):
                self.detection_reason = '사람 자세 판단 가능'
            else:
                self.detection_reason = '사람은 검출됨 · 자세·구역·모델 결합 조건 보류'
            for region, (observation, track) in result.items():
                # Clear requires a fresh successful inference with both detectors empty.
                # Unknown posture, stale frames and hidden joints cannot re-arm a fall.
                temporal_observation = 'clear' if scene_empty and not people and frame_age <= MAX_ANALYSIS_AGE and config.get('floorMode') != 'disabled' else observation
                if self.rules[region].update(temporal_observation, track, captured_at):
                    self.seq += 1
                    source = next((p for p in people if p.get('track') == track), {})
                    evidence = ({'poseClass': source['poseLabel'], 'detectClass': source['detectLabel'],
                                 'teamClass': source['teamLabel'], 'teamConfidence': source['teamConfidence'],
                                 'inSafeZone': source['inSafeZone'], 'decision': 'person-pose-classifier-zone-duration' if source.get('personFallback') else 'three-model-zone-duration'}
                                if self.require_model_fusion and source.get('teamLabel') and config.get('floorMode') != 'outside_beds' else None)
                    self.events.append(dict(cameraId=self.camera_id, cameraLabel=self.camera_label, id=str(uuid.uuid4()), sequence=self.seq, roomId=config['roomId'], regionId=region,
                                            configVersion=self.version, at=int(time.time()*1000), acknowledged=False,
                                            kind='fall_suspected', **({'evidence': evidence} if evidence else {})))
                    if config.get('floorMode') == 'outside_beds':
                        self.events[-1]['detectionPolicy'] = 'floor-posture-held'
                    elif not evidence and source.get('personFallback'):
                        self.events[-1]['upperBodyEvidence'] = {'method': 'face-shoulders-elbows-manual-floor-duration', 'partialView': True}
                    if self.event_signer:
                        self.events[-1]['jetson'] = self.event_signer(self.events[-1])
                    self.event_media.capture(self.events[-1]['id'], time.monotonic())


def make_server(state, token, origins, port=8765, rtc=None, allowed_users=(), cameras=None, rtcs=None):
    cameras = cameras or {state.camera_id: state}
    rtcs = rtcs or {state.camera_id: rtc}
    stream_slots = threading.BoundedSemaphore(6)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args): pass  # Never log tokens, query strings, or image data.

        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def handle(self):
            # Bound total connection lifetime, including slow header/body trickles.
            def expire():
                try: self.connection.shutdown(2)
                except OSError: pass
            self.deadline = threading.Timer(5, expire)
            self.deadline.daemon = True
            self.deadline.start()
            try: super().handle()
            except (BrokenPipeError, ConnectionResetError): pass
            finally: self.deadline.cancel()

        def reply(self, status, body, mime='application/json'):
            data = json.dumps(body, ensure_ascii=False, allow_nan=False).encode() if mime == 'application/json' else body
            self.send_response(status)
            origin = self.headers.get('Origin')
            if origin in origins:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Vary', 'Origin')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def allowed(self):
            if self.headers.get('Origin') not in origins:
                self.reply(403, {'error': '허용된 웹사이트에서 연결하세요.'}); return False
            supplied = self.headers.get('Authorization', '')
            identities = self.headers.get_all('Tailscale-User-Login', [])
            identity_ok = len(identities) == 1 and identities[0].strip().lower() in allowed_users
            if not identity_ok and not hmac.compare_digest(supplied.encode(), ('Bearer '+token).encode()):
                self.reply(401, {'error': '등록된 Tailscale 계정으로 연결하거나 장치 연결 키를 입력하세요.'}); return False
            if '?' in self.path or '#' in self.path:
                self.reply(400, {'error': '허용되지 않은 주소'}); return False
            return True

        def do_OPTIONS(self):
            if self.headers.get('Origin') not in origins:
                return self.reply(403, {'error': '허용되지 않은 웹사이트'})
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Max-Age', '300')
            self.end_headers()

        def select_camera(self):
            path = self.path
            if path.startswith('/cameras/'):
                parts = path.split('/', 3)
                selected = cameras.get(parts[2])
                if selected is None or len(parts) != 4:
                    self.reply(404, {'error': '카메라를 찾지 못했습니다'}); return None
                self.path = '/' + parts[3]
                return selected
            if len(cameras) > 1:
                self.reply(409, {'error': '카메라를 먼저 선택하세요'}); return None
            return next(iter(cameras.values()))

        def do_GET(self):
            if not self.allowed(): return
            if self.path == '/cameras':
                return self.reply(200, {'cameras': [item.snapshot() for item in cameras.values()]})
            state = self.select_camera()
            if state is None: return
            if self.path == '/status': return self.reply(200, state.snapshot())
            if self.path.startswith('/events/'):
                parts = self.path.split('/')
                if len(parts) != 5 or parts[3] != 'media' or parts[4] not in ('status', 'gif', 'mp4'):
                    return self.reply(404, {'error': '사건 영상 경로 없음'})
                event_id, kind = parts[2], parts[4]
                status = state.event_media.status(event_id)
                if status is None:
                    return self.reply(404, {'error': '보관된 사건 영상이 없습니다.'})
                if kind == 'status':
                    return self.reply(200, status)
                data = state.event_media.media(event_id, kind)
                if data is None:
                    return self.reply(409, {'error': status.get('error', '사건 영상 생성 중')})
                return self.reply(200, data, 'image/gif' if kind == 'gif' else 'video/mp4')
            if self.path == '/stream':
                if not stream_slots.acquire(blocking=False):
                    return self.reply(429, {'error': '동시 영상 연결은 최대 6개입니다.'})
                try:
                    # Only authenticated requests get the longer stream deadline.
                    self.deadline.cancel()
                    def expire_stream():
                        try: self.connection.shutdown(2)
                        except OSError: pass
                    self.deadline = threading.Timer(45, expire_stream)
                    self.deadline.daemon = True
                    self.deadline.start()
                    self.send_response(200)
                    self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
                    self.send_header('Vary', 'Origin')
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('X-Content-Type-Options', 'nosniff')
                    self.send_header('Content-Type', 'application/x-ndjson')
                    self.send_header('X-Accel-Buffering', 'no')
                    self.end_headers()
                    until, last = time.monotonic()+40, None
                    while time.monotonic() < until:
                        with state.lock: jpeg, at, capture = state.jpeg, state.jpeg_at, state.capture_id
                        if jpeg and time.monotonic()-at < 2 and at != last:
                            packet = dict(jpeg=base64.b64encode(jpeg).decode('ascii'), captureId=capture)
                            last = at
                        else: packet = dict(waiting=True)
                        self.wfile.write(json.dumps(packet).encode()+b'\n')
                        self.wfile.flush()
                        time.sleep(.3)
                except (OSError, TimeoutError): pass
                finally: stream_slots.release()
                return
            if self.path == '/frame-overlay':
                with state.lock:
                    frame, at = state.frame, state.frame_at
                if frame is None or time.monotonic()-at > 2:
                    return self.reply(503, {'error': '새 영상이 없습니다'})
                import cv2
                from detection_overlay import synchronized_preview
                preview = synchronized_preview(state, frame, at)
                ok, jpg = cv2.imencode('.jpg', preview, [cv2.IMWRITE_JPEG_QUALITY, 80])
                if not ok:
                    return self.reply(503, {'error': '영상 처리 대기'})
                return self.reply(200, jpg.tobytes(), 'image/jpeg')
            if self.path == '/frame':
                with state.lock:
                    jpeg, at = state.jpeg, state.jpeg_at
                if not jpeg or time.monotonic()-at > 2:
                    return self.reply(503, {'error': '새 영상이 없습니다'})
                return self.reply(200, jpeg, 'image/jpeg')
            self.reply(404, {'error': '경로 없음'})

        def body(self):
            if self.headers.get('Content-Type') != 'application/json' or self.headers.get('Transfer-Encoding'):
                raise ValueError()
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 16384: raise ValueError()
            data = json.loads(self.rfile.read(size), parse_constant=lambda _x: None)
            if not isinstance(data, dict): raise ValueError()
            return data

        def do_PUT(self):
            if not self.allowed(): return
            state = self.select_camera()
            if state is None: return
            try:
                body = self.body()
                if self.path != '/config': return self.reply(404, {'error': '경로 없음'})
                code, response = state.configure(body)
                self.reply(code, response)
            except (ValueError, TypeError, KeyError): self.reply(400, {'error': '설정 형식 오류'})

        def do_POST(self):
            if not self.allowed(): return
            state = self.select_camera()
            if state is None: return
            rtc = rtcs.get(state.camera_id)
            try:
                body = self.body()
                if self.path in ('/rtc/offer', '/rtc/close'):
                    if rtc is None: return self.reply(503, {'error': '젯슨 실시간 영상 프로그램 업데이트가 필요합니다.'})
                    self.deadline.cancel()
                    self.deadline = threading.Timer(15, lambda: self.connection.close())
                    self.deadline.daemon = True
                    self.deadline.start()
                    code, result = rtc.call(self.path, body)
                    return self.reply(code, result)
                if self.path != '/ack': return self.reply(404, {'error': '경로 없음'})
                with state.lock:
                    if body.get('bootId') != state.boot: return self.reply(409, {'error': '장치가 재시작되었습니다'})
                    for event in state.events:
                        if event['id'] == body.get('id'):
                            event['acknowledged'] = True
                            return self.reply(200, {'ok': True})
                self.reply(404, {'error': '사건을 찾지 못했습니다'})
            except (ValueError, TypeError): self.reply(400, {'error': '요청 형식 오류'})

    class BoundedServer(ThreadingHTTPServer):
        slots = threading.BoundedSemaphore(16)

        def process_request(self, request, address):
            if not self.slots.acquire(blocking=False):
                self.shutdown_request(request)
                return
            try: super().process_request(request, address)
            except Exception:
                self.slots.release()
                raise

        def process_request_thread(self, request, address):
            try: super().process_request_thread(request, address)
            finally: self.slots.release()

    server = BoundedServer(('127.0.0.1', port), Handler)
    server.daemon_threads = True
    return server


def capture_loop(state, device, stop):
    import cv2
    while not stop.is_set():
        signature = camera_signature(device)
        first_frame = True
        cap = cv2.VideoCapture(device, cv2.CAP_V4L2)
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 360)
        cap.set(cv2.CAP_PROP_FPS, state.video_fps)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        jpeg_at = 0
        fps_window_at, fps_frames = time.monotonic(), 0
        with state.lock:
            state.capture_id = str(uuid.uuid4())
            state.camera_signature = signature
            state.config, state.rules, state.jpeg, state.frame = None, {}, None, None
            state.analysis_at, state.frame_at = 0, 0
            state.detections, state.detections_at = [], 0
            state.floor_mask, state.floor_at, state.floor_status = None, 0, 'loading'
        try:
            while not stop.is_set():
                ok, frame = cap.read()
                if not ok: break
                at = time.monotonic()
                fps_frames += 1
                if at-fps_window_at >= 1:
                    with state.lock: state.capture_fps = round(fps_frames/(at-fps_window_at), 1)
                    fps_window_at, fps_frames = at, 0
                with state.lock:
                    size = (frame.shape[1], frame.shape[0])
                    if size != state.size:
                        state.config, state.rules = None, {}
                        state.capture_id = str(uuid.uuid4())
                    state.frame, state.frame_at, state.size = frame, at, size
                if first_frame:
                    state.restore_saved()
                    first_frame = False
                # Legacy snapshots need only 5fps. Keep capture / pose / WebRTC
                # on the latest frame instead of encoding unused JPEGs at 30fps.
                if at-jpeg_at >= .2:
                    preview = frame
                    ok, jpg = cv2.imencode('.jpg', preview, [cv2.IMWRITE_JPEG_QUALITY, 65])
                    if ok:
                        jpeg_at = at
                        jpeg = jpg.tobytes()
                        with state.lock: state.jpeg, state.jpeg_at = jpeg, at
                        state.event_media.push(at, jpeg)
        finally:
            cap.release()
            with state.lock: state.error = '웹캠 연결 끊김'
        stop.wait(2)


def _labels(model):
    names = model.names
    return tuple(str(names[index]) for index in sorted(names)) if isinstance(names, dict) else tuple(str(name) for name in names)


def _needs_person_fallback(output):
    """Use the generic COCO pose model when custom pose evidence is unusable."""
    if output.boxes is None or len(output.boxes) == 0 or output.keypoints is None:
        return True
    confidence = getattr(output.keypoints, 'conf', None)
    if confidence is None:
        return True
    rows = confidence.cpu().tolist()
    # A box without enough usable joints cannot reach the team classifier or
    # the floor posture rule and must not be reported as "no person".
    return not any(sum(float(score) >= .35 for score in row) >= 6 for row in rows)


def inference_loop(state, pose_weights, detect_weights, classifier_dir, stop, fallback_weights=None, model_set='legacy'):
    from cameras import LatestFrames
    states = state if isinstance(state, list) else [state]
    scheduler = LatestFrames(states)
    classifier = None
    try:
        from ultralytics import YOLO
        from model_fusion import BoxTracker, TeamPoseClassifier, match_detection, reviewed_label_map, confirmed_person_detection, plausible_person_pose
        pose_model = YOLO(pose_weights, task='pose')
        pose_head = getattr(getattr(pose_model, 'model', None), 'model', None)
        if (pose_model.task != 'pose' or
                (pose_head is not None and list(getattr(pose_head[-1], 'kpt_shape', ())) != [17, 3])):
            raise ValueError('CareFlow requires a COCO-17 pose model')
        pose_label_map = reviewed_label_map(_labels(pose_model))
        pose_only = model_set == 's'
        detect_model = fallback_model = None
        detect_label_map = None
        alert_error = None
        if not pose_only:
            try:
                detect_model = YOLO(detect_weights, task='detect')
                detect_label_map = reviewed_label_map(_labels(detect_model))
                fallback_model = YOLO(fallback_weights, task='pose') if fallback_weights else None
                if fallback_model and (list(getattr(fallback_model.model.model[-1], 'kpt_shape', ())) != [17, 3] or _labels(fallback_model) != ('person',)):
                    raise ValueError('Fallback must be a COCO person pose model')
                classifier = TeamPoseClassifier(classifier_dir)
            except Exception as exc:
                alert_error = '%s: %s' % (type(exc).__name__, str(exc)[:300])
                print('CareFlow alert model error: %s' % alert_error, flush=True)
        trackers, identities = {}, {}
        perf_values, perf_logged_at = [], time.monotonic()
        for state in states:
            with state.lock:
                state.model_name = Path(pose_weights).name
                state.models = ({'pose': Path(pose_weights).name, 'modelSet': 's'} if pose_only else
                                {'pose': Path(pose_weights).name, 'detect': Path(detect_weights).name,
                                 'classifier': classifier.engine_name if classifier else None,
                                 'fusion': 'required' if classifier else 'unavailable',
                                 'personFallback': Path(fallback_weights).name if fallback_weights else None,
                                 'modelSet': model_set})
        while not stop.wait(.02):
            state = scheduler.next(time.monotonic())
            if state is None: continue
            inference_started = time.monotonic()
            try:
                with state.lock:
                    frame, at, config = state.frame, state.frame_at, copy.deepcopy(state.config)
                    identity = (state.capture_id, state.version)
                    scheduler.last[state.camera_id] = (state.capture_id, at)
                if identities.get(state.camera_id) != identity:
                    trackers[state.camera_id] = BoxTracker()
                    identities[state.camera_id] = identity
                tracker = trackers[state.camera_id]
                pose_started = time.monotonic()
                with state.gpu_lock:
                    # A larger pose input keeps wrists/ankles resolvable when a
                    # person occupies a small part of a wide room camera frame.
                    output = pose_model.predict(frame, imgsz=416, conf=.25, max_det=30, agnostic_nms=True, verbose=False, device=0)[0]
                pose_predict_ms = round((time.monotonic()-pose_started)*1000, 1)
                pose_boxes = output.boxes.xyxyn.cpu().tolist() if output.boxes is not None else []
                pose_scores = output.boxes.conf.cpu().tolist() if output.boxes is not None else []
                pose_classes = output.boxes.cls.cpu().tolist() if output.boxes is not None else []
                pose_tracks = tracker.update(pose_boxes, at)
                pose_coords = output.keypoints.xyn.cpu().tolist() if output.keypoints is not None else []
                pose_conf = output.keypoints.conf if output.keypoints is not None else None
                pose_keypoint_scores = pose_conf.cpu().tolist() if pose_conf is not None else []
                visual_detections = []
                for index, (box, score, cls, track) in enumerate(zip(pose_boxes, pose_scores, pose_classes, pose_tracks)):
                    box = [max(0, min(1, float(v))) for v in box]
                    label = pose_label_map[str(output.names[int(cls)])]
                    if index >= len(pose_coords): continue
                    confidences = pose_keypoint_scores[index] if index < len(pose_keypoint_scores) else [0.0] * len(pose_coords[index])
                    points = [[float(p[0]), float(p[1]), float(c)] for p, c in zip(pose_coords[index], confidences)]
                    if score < .25 or not plausible_person_pose(points, box, confidence_threshold=.25, allow_partial=True): continue
                    visual_detections.append(dict(box=box, confidence=round(float(score), 4), label=label[:80],
                                                  poseLabel=label, poseConfidence=round(float(score), 4),
                                                  track=int(track) if track is not None else None, points=points))
                with state.lock:
                    if identity != (state.capture_id, state.version): continue
                    if visual_detections or at-state.detections_at > 1.25 or state.pose_identity != identity:
                        state.detections, state.detections_at = visual_detections, at
                        state.pose_frame, state.pose_identity = frame, identity
                    state.pose_pipeline_ms = round((time.monotonic()-inference_started)*1000, 1)
                    state.pose_predict_ms = pose_predict_ms
                    if not visual_detections:
                        state.detection_reason = ('잠시 포즈 누락 · 직전 관절을 영상에 맞춰 추적 중' if state.detections else
                                                  'YOLO11s 관절 17개를 가진 사람 없음 · 카메라 각도 또는 포즈 모델 확인 필요' if pose_only else
                                                  'YOLOv8 Pose 관절 17개를 가진 사람 없음 · 카메라 각도 또는 Pose 모델 확인 필요')
                if pose_only:
                    people = [dict(track=item['track'], points=item['points'], box=item['box'], poseLabel=item['poseLabel'],
                                   poseConfidence=item['poseConfidence']) for item in visual_detections if item['track'] is not None]
                    with state.lock:
                        if identity != (state.capture_id, state.version): continue
                        state.inference_ms = round((time.monotonic()-inference_started)*1000)
                        state.detect_predict_ms = state.fallback_predict_ms = state.classifier_ms = None
                    if config: state.analyze(people, config, at, scene_empty=(output.boxes is None or len(output.boxes) == 0))
                    continue
                if classifier is None or detect_model is None:
                    with state.lock:
                        state.error = '낙상 알림 모델 실행 실패 · 포즈 영상은 계속 표시합니다'
                        state.analysis_at = 0
                        state.results = {b['id']: 'unknown' for b in (state.config or {}).get('beds', [])}
                        state.inference_ms = state.pose_pipeline_ms
                    continue
                detect_started = time.monotonic()
                with state.gpu_lock:
                    detect_output = detect_model.predict(frame, imgsz=320, conf=.25, max_det=30, agnostic_nms=True, verbose=False, device=0)[0]
                detect_predict_ms = round((time.monotonic()-detect_started)*1000, 1)
                generic = False
                fallback_predict_ms = None
                if fallback_model and _needs_person_fallback(output):
                    fallback_started = time.monotonic()
                    with state.gpu_lock:
                        output = fallback_model.predict(frame, imgsz=512, conf=.25, max_det=30, agnostic_nms=True, verbose=False, device=0)[0]
                    fallback_predict_ms = round((time.monotonic()-fallback_started)*1000, 1)
                    generic = True
                detector_items = []
                if detect_output.boxes is not None:
                    for box, score, cls in zip(detect_output.boxes.xyxyn.cpu().tolist(), detect_output.boxes.conf.cpu().tolist(), detect_output.boxes.cls.cpu().tolist()):
                        detector_items.append({'box': [max(0, min(1, v)) for v in box],
                                               'detectConfidence': round(float(score), 4),
                                               'detectLabel': detect_label_map[str(detect_output.names[int(cls)])]})
                detections = []
                people = []
                classifier_ms = 0.0
                if output.boxes is not None:
                    boxes = output.boxes.xyxyn.cpu().tolist()
                    scores, classes = output.boxes.conf.cpu().tolist(), output.boxes.cls.cpu().tolist()
                    # Reuse the track IDs from the same Pose result. Updating
                    # the tracker twice for one frame can change identity.
                    tracks = tracker.update(boxes, at) if generic else pose_tracks
                    coords = output.keypoints.xyn.cpu().tolist() if output.keypoints is not None else []
                    keypoint_conf = output.keypoints.conf if output.keypoints is not None else None
                    keypoint_scores = keypoint_conf.cpu().tolist() if keypoint_conf is not None else []
                    beds = [item['points'] for item in config['beds']] if config else []
                    for index, (box, score, cls, track) in enumerate(zip(boxes, scores, classes, tracks)):
                        box = [max(0, min(1, v)) for v in box]
                        raw_pose_label = str(output.names[int(cls)])
                        pose_label = 'person' if generic else pose_label_map[raw_pose_label]
                        matched = match_detection(box, detector_items)
                        points = []
                        if index < len(coords):
                            confidences = keypoint_scores[index] if index < len(keypoint_scores) else [0.0] * len(coords[index])
                            points = [[p[0], p[1], c] for p, c in zip(coords[index], confidences)]
                        if not confirmed_person_detection(pose_label, float(score), points, box, matched, generic):
                            continue
                        detection = dict(box=box, confidence=round(float(score), 4), label=pose_label[:80],
                                         poseLabel=pose_label, poseConfidence=round(float(score), 4),
                                         detectLabel=matched['detectLabel'] if matched else None,
                                         detectConfidence=matched['detectConfidence'] if matched else None,
                                         track=int(track) if track is not None else None)
                        if points:
                            detection['points'] = points
                        if config and track is not None and index < len(coords):
                            classifier_started = time.monotonic()
                            with state.gpu_lock:
                                team = classifier.predict(points, beds)
                            classifier_ms += (time.monotonic()-classifier_started)*1000
                            if team:
                                detection.update(team)
                            # Geometry must still receive a tracked person when
                            # the optional posture classifier is inconclusive;
                            # otherwise an out-of-bed fall can never reach the
                            # temporal rule.
                            people.append(dict(track=int(track), points=points, box=box, poseLabel=pose_label,
                                               detectLabel=matched['detectLabel'] if matched else None, personFallback=generic, **(team or {})))
                        detections.append(detection)
                with state.lock:
                    if identity != (state.capture_id, state.version): continue
                    # Preserve the independently validated visual Pose stream.
                    # Alert model agreement adds metadata but never hides it.
                    alert_by_track = {item['track']: item for item in detections if item.get('track') is not None}
                    for item in state.detections:
                        match = alert_by_track.get(item.get('track'))
                        if match:
                            for key in ('detectLabel', 'detectConfidence', 'teamLabel', 'teamConfidence', 'inSafeZone'):
                                if key in match: item[key] = match[key]
                    state.inference_ms = round((time.monotonic()-inference_started)*1000)
                    state.detect_predict_ms = detect_predict_ms
                    state.fallback_predict_ms = fallback_predict_ms
                    state.classifier_ms = round(classifier_ms, 1)
                    if visual_detections and not people:
                        state.detection_reason = '사람 관절 인식됨 · 낙상 추가 모델 판정 확인 중'
                perf_values.append(state.inference_ms)
                if time.monotonic()-perf_logged_at >= 5 and perf_values:
                    from statistics import median
                    total_ms = median(perf_values)
                    print('CareFlow AI 처리속도 중앙값: %.1fms (%.1f 추론 FPS) · 포즈 %.1fms · 탐지 %.1fms' %
                          (total_ms, 1000/total_ms if total_ms else 0, pose_predict_ms, detect_predict_ms), flush=True)
                    perf_values.clear()
                    perf_logged_at = time.monotonic()
                if config: state.analyze(people, config, at, scene_empty=(output.boxes is None or len(output.boxes) == 0) and not detector_items)
            except Exception:
                # A bad camera/frame must not stop the other cameras.
                with state.lock:
                    state.error = '이 카메라 분석 실패 · 입력·모델 상태를 확인하세요'
                    state.analysis_at = 0
                    state.results = {b['id']: 'unknown' for b in (state.config or {}).get('beds', [])}
                    state.rules = {b['id']: Temporal(max_gap=MAX_ANALYSIS_AGE) for b in (state.config or {}).get('beds', [])}
                trackers.pop(state.camera_id, None)
                identities.pop(state.camera_id, None)
    except Exception as exc:
        print('CareFlow inference error: %s: %s' % (type(exc).__name__, str(exc)[:500]), flush=True)
        traceback.print_exc()
        for state in states:
            with state.lock:
                state.error = '포즈 모델 실행 실패 · 젯슨의 모델·TensorRT·추적기 설치를 확인하세요' if model_set == 's' else '3개 모델 결합 실행 실패 · 젯슨의 모델·TensorRT·추적기 설치를 확인하세요'
                state.analysis_at = 0
                state.models = {}
    finally:
        if classifier is not None:
            try: classifier.close()
            except Exception: pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--origin', action='append', required=True)
    parser.add_argument('--token-file', required=True)
    parser.add_argument('--weights', required=True)
    parser.add_argument('--detect-weights')
    parser.add_argument('--model-set', choices=('n', 'm', 's'))
    parser.add_argument('--model-manifest')
    parser.add_argument('--person-fallback-weights', help='Existing COCO person pose model for missed custom detections')
    parser.add_argument('--pose-classifier-dir')
    parser.add_argument('--device', default='/dev/video0')
    parser.add_argument('--video-fps', type=int, choices=(15, 30, 60), default=15,
                        help='Requested USB camera FPS; actual captureFps is measured separately')
    parser.add_argument('--event-device-id', default='careflow-yahboom')
    parser.add_argument('--event-signing-key-file', help='서버 등록용 별도 서명 키 파일')
    parser.add_argument('--cameras-file', help='1~3대 카메라의 ID·장치·구역 파일 JSON')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--allowed-users-file', help='Private JSON list of trusted Tailscale login names')
    parser.add_argument('--rtc-host', help='WebRTC UDP binds only to this Tailscale IP')
    parser.add_argument('--floor-weights', help='Local ADE20K SegFormer directory; no network at runtime')
    parser.add_argument('--zones-file', help='Private persistent bed/floor configuration file')
    args = parser.parse_args()
    for origin in args.origin:
        url = urlsplit(origin)
        if url.username or url.password or url.query or url.fragment or url.path or not url.hostname or not (url.scheme == 'https' or url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1')):
            parser.error('--origin must be an exact HTTPS origin, or localhost for testing')
    if not Path(args.weights).is_file(): parser.error('포즈 모델 파일이 필요합니다. 자동 다운로드하지 않습니다.')
    pose_only = args.model_set == 's'
    if pose_only:
        if args.detect_weights or args.person_fallback_weights or args.pose_classifier_dir or args.floor_weights:
            parser.error('YOLO11s 단일 모델 세트에는 다른 AI 모델을 지정할 수 없습니다.')
    else:
        if not args.detect_weights or not Path(args.detect_weights).is_file(): parser.error('Colab YOLOv8 객체 탐지 모델 파일이 필요합니다.')
        if not args.pose_classifier_dir or not Path(args.pose_classifier_dir).is_dir(): parser.error('팀장 TensorRT 자세 분류기 폴더가 필요합니다.')
    fallback_weights = args.person_fallback_weights if args.person_fallback_weights and Path(args.person_fallback_weights).is_file() else None
    if args.person_fallback_weights and fallback_weights is None:
        print('CareFlow Jetson: fallback Pose 모델 없음 · 사용자 Pose 모델만 사용합니다.', flush=True)
    from model_fusion import file_sha256
    try:
        if bool(args.model_manifest) != bool(args.model_set):
            raise ValueError('모델 세트와 매니페스트를 함께 지정하세요.')
        if args.model_manifest:
            manifest = json.loads(Path(args.model_manifest).read_text())
            expected = manifest.get('sets', {}).get(args.model_set)
        else:
            expected = {'pose': {'file': Path(args.weights).name, 'sha256': 'b96a150c96ca80e552f909209c4e05c07efdbb8ee7bf63f3338ac17ba12cc23e'}, 'detect': {'file': Path(args.detect_weights).name, 'sha256': '0c3f065d83f8c6045ac00d662d29d6040e4d20bd1f075232fc36d4ac38e48c01'}}
        if not isinstance(expected, dict):
            raise ValueError('선택한 모델 세트가 매니페스트에 없습니다.')
        model_paths = (('pose', args.weights),) if pose_only else (('pose', args.weights), ('detect', args.detect_weights))
        for role, path in model_paths:
            item = expected.get(role)
            if not isinstance(item, dict) or item.get('file') != Path(path).name or item.get('sha256') != file_sha256(path):
                raise ValueError('%s 모델 파일 또는 SHA-256이 매니페스트와 다릅니다.' % role)
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as exc:
        parser.error('검증된 모델 매니페스트가 필요합니다: %s' % exc)
    if not re.fullmatch(r'/dev/video[0-9]+', args.device): parser.error('웹캠 장치 경로를 확인하세요')
    keypath = Path(args.token_file)
    if not keypath.exists():
        with os.fdopen(os.open(str(keypath), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
            f.write(secrets.token_urlsafe(32))
    if keypath.stat().st_mode & 0o077: parser.error('연결 키 파일은 chmod 600 권한이 필요합니다')
    token = keypath.read_text().strip()
    if not re.fullmatch(r'[A-Za-z0-9_-]{43,128}', token): parser.error('유효한 장치 키가 필요합니다')
    from cameras import camera_definitions
    try: definitions = camera_definitions(args.cameras_file, args.device, args.zones_file)
    except (ValueError, OSError): parser.error('카메라 설정 파일의 ID·장치·구역 경로를 확인하세요')
    states = [State(item['zones'], bool(args.floor_weights), not pose_only, item['id'], item['label']) for item in definitions]
    if args.event_signing_key_file:
        from event_signing import make_signer
        signer = make_signer(args.event_device_id, Path(args.event_signing_key_file))
        for state in states: state.event_signer = signer
    gpu_lock = threading.Lock()
    for state in states:
        state.gpu_lock = gpu_lock
        state.video_fps = min(args.video_fps, 10) if len(states) > 1 else args.video_fps
    stop, rtcs = threading.Event(), {}
    if args.rtc_host:
        from rtc_video import VideoRTC
        rtcs = {state.camera_id: VideoRTC(state, args.rtc_host) for state in states}
    allowed_users = set()
    if args.allowed_users_file:
        userpath = Path(args.allowed_users_file)
        if userpath.stat().st_mode & 0o077: parser.error('계정 파일은 chmod 600 권한이 필요합니다')
        users = json.loads(userpath.read_text())
        if not isinstance(users, list) or not users or len(users)>20 or any(not isinstance(u,str) or not re.fullmatch(r'[A-Za-z0-9_.+@-]{3,254}',u) for u in users): parser.error('허용 계정 목록을 확인하세요')
        allowed_users = {u.lower() for u in users}
    server = make_server(states[0], token, set(args.origin), args.port, allowed_users=allowed_users,
                         cameras={state.camera_id: state for state in states}, rtcs=rtcs)
    def resilient_inference(state, pose_weights, detect_weights, classifier_dir, stop, fallback, model_set):
        while not stop.is_set():
            inference_loop(state, pose_weights, detect_weights, classifier_dir, stop, fallback, model_set)
            if stop.wait(5): break

    if args.floor_weights:
        def resilient_floor():
            from auto_floor import floor_loop
            while not stop.is_set():
                try: floor_loop(states, args.floor_weights, stop)
                except Exception:
                    for state in states:
                        with state.lock: state.floor_mask, state.floor_status = None, 'error'
                if stop.wait(5): break
        threading.Thread(target=resilient_floor, daemon=True).start()

    def resilient_capture(state, device, stop):
        while not stop.is_set():
            try: capture_loop(state, device, stop)
            except Exception:
                with state.lock:
                    state.error = '카메라 입력 오류 · 자동 재연결 대기'
                    state.frame, state.jpeg = None, None
                    state.frame_at, state.analysis_at = 0, 0
            if stop.wait(2): break

    for state, definition in zip(states, definitions):
        threading.Thread(target=resilient_capture, args=(state, definition["device"], stop), daemon=True).start()
    threading.Thread(target=resilient_inference,
                     args=(states, args.weights, args.detect_weights, args.pose_classifier_dir, stop, fallback_weights, args.model_set or 'legacy'), daemon=True).start()
    print('CareFlow Jetson: 127.0.0.1:%s · Tailscale Serve로 연결 · 새 구역 지정 필요' % args.port)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        stop.set()
        for rtc in rtcs.values(): rtc.close()
        server.server_close()


if __name__ == '__main__': main()
