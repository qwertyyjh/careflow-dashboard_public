"""Bounded, silent 10s-before/10s-after evidence, independent of browser viewing."""
from collections import deque
from datetime import datetime
from io import BytesIO
from pathlib import Path
from zoneinfo import ZoneInfo
import shutil
import subprocess
import tempfile
import threading
import time

PRE_SECONDS = POST_SECONDS = 10
FPS = 5
LIMITS = {'gif': 3 * 1024 * 1024, 'mp4': 5 * 1024 * 1024}
ZONE = ZoneInfo('Asia/Seoul')
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
WEEKDAYS = ('월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일')


def fall_warning_glow(size):
    """A soft red light in the four corners, leaving the subject visible."""
    from PIL import Image
    width, height = size
    radius_x, radius_y = max(1, round(width * .17)), max(1, round(height * .22))
    alpha = Image.new('L', size)
    for y in range(radius_y):
        for x in range(radius_x):
            distance = ((x / radius_x) ** 2 + (y / radius_y) ** 2) ** .5
            opacity = round(180 * max(0, 1 - distance) ** 1.5)
            for px, py in ((x, y), (width - 1 - x, y), (x, height - 1 - y),
                           (width - 1 - x, height - 1 - y)):
                alpha.putpixel((px, py), opacity)
    glow = Image.new('RGBA', size, (255, 24, 24, 0))
    glow.putalpha(alpha)
    return glow


def sample_window(frames, at):
    """Reject gaps rather than making an incomplete clip look continuous."""
    start, end = at - PRE_SECONDS, at + POST_SECONDS
    frames = [(stamp, data) for stamp, data in frames if start - .4 <= stamp <= end + .4]
    if not frames or frames[0][0] > start + .4 or frames[-1][0] < end - .4:
        raise ValueError('낙상 전 10초·후 10초 영상이 부족합니다.')
    if any(b[0] - a[0] > .75 for a, b in zip(frames, frames[1:])):
        raise ValueError('카메라 영상이 끊겨 완전한 20초 영상을 만들 수 없습니다.')
    result, index = [], 0
    for tick in range((PRE_SECONDS + POST_SECONDS) * FPS):
        target = start + tick / FPS
        while index + 1 < len(frames) and abs(frames[index + 1][0] - target) <= abs(frames[index][0] - target):
            index += 1
        result.append((target, frames[index][1]))
    return result


def encode_media(frames, wall_offset):
    from PIL import Image, ImageDraw, ImageFont
    executable = shutil.which('ffmpeg')
    if not executable:
        raise RuntimeError('Jetson에 ffmpeg가 없어 GIF·MP4를 생성할 수 없습니다.')
    font = ImageFont.truetype(FONT, 16)
    stamped = []
    glow = None
    for index, (at, jpeg) in enumerate(frames):
        image = Image.open(BytesIO(jpeg)).convert('RGB')
        moment = datetime.fromtimestamp(wall_offset + at, ZONE)
        label = moment.strftime('%Y/%m/%d/') + WEEKDAYS[moment.weekday()] + moment.strftime('/%H:%M:%S')
        if index >= PRE_SECONDS * FPS:
            if glow is None or glow.size != image.size:
                glow = fall_warning_glow(image.size)
            image = Image.alpha_composite(image.convert('RGBA'), glow).convert('RGB')
        draw = ImageDraw.Draw(image)
        box = draw.textbbox((0, 0), label, font=font)
        x, y = max(5, image.width - (box[2] - box[0]) - 8), image.height - (box[3] - box[1]) - 10
        draw.rectangle((x - 5, y - 5, image.width - 2, image.height - 2), fill='black')
        draw.text((x, y), label, font=font, fill='white')
        output = BytesIO()
        image.save(output, format='JPEG', quality=70)
        stamped.append(output.getvalue())
    with tempfile.TemporaryDirectory(prefix='careflow-evidence-') as directory:
        source, result = b''.join(stamped), {}
        for kind in ('mp4', 'gif'):
            output = Path(directory) / ('event.' + kind)
            options = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'] if kind == 'mp4' else ['-loop', '0']
            subprocess.run([executable, '-hide_banner', '-loglevel', 'error', '-threads', '1',
                            '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', str(FPS), '-i', 'pipe:0',
                            '-an', '-vf', 'scale=320:-2', '-t', str(PRE_SECONDS + POST_SECONDS), *options, str(output)],
                           input=source, capture_output=True, check=True, timeout=45)
            if output.stat().st_size > LIMITS[kind]:
                raise RuntimeError('사건 영상이 저장 한도(GIF 3MB, MP4 5MB)를 초과했습니다.')
            result[kind] = output.read_bytes()
        return result


class EventMedia:
    def __init__(self):
        self.lock = threading.Lock()
        self.frames = deque(maxlen=180)
        self.events = {}
        self.encoding = 0
        self.last_at = 0

    def push(self, at, jpeg):
        with self.lock:
            if at - self.last_at < .15:
                return
            self.last_at = at
            self.frames.append((at, jpeg))
            while self.frames and self.frames[0][0] < at - 32:
                self.frames.popleft()

    def capture(self, event_id, at):
        with self.lock:
            if event_id in self.events:
                return
            # ponytail: bounded RAM evidence (20 events/100 MiB); persistent edge storage if retention is needed.
            while len(self.events) >= 20 or sum(len(blob) for e in self.events.values() for blob in e.get('files', {}).values()) > 92 * 1024 * 1024:
                finished = next((key for key, event in self.events.items() if event['state'] != 'pending'), None)
                if finished is None:
                    return
                del self.events[finished]
            if self.encoding >= 2:
                self.events[event_id] = {'state': 'failed', 'error': '다른 사건 영상 처리 중으로 녹화 한도를 초과했습니다.'}
                return
            self.events[event_id] = {'state': 'pending'}
            self.encoding += 1
        offset = time.time() - time.monotonic()
        threading.Thread(target=self._finish, args=(event_id, at, offset), daemon=True).start()

    def _finish(self, event_id, at, offset):
        try:
            time.sleep(max(0, at + POST_SECONDS + .4 - time.monotonic()))
            with self.lock:
                frames = list(self.frames)
            files = encode_media(sample_window(frames, at), offset)
            result = {'state': 'ready', 'files': files}
        except (ValueError, RuntimeError) as error:
            result = {'state': 'failed', 'error': str(error)}
        except Exception:
            result = {'state': 'failed', 'error': '사건 영상 인코딩에 실패했습니다.'}
        with self.lock:
            self.events[event_id] = result
            self.encoding -= 1

    def status(self, event_id):
        with self.lock:
            event = self.events.get(event_id)
            return {key: value for key, value in event.items() if key != 'files'} if event else None

    def media(self, event_id, kind):
        with self.lock:
            return self.events.get(event_id, {}).get('files', {}).get(kind)
