"""Local camera definitions and fair latest-frame scheduling. No credentials in status."""
import json
import re
from pathlib import Path

CAMERA_ID = re.compile(r'[a-zA-Z0-9_-]{1,16}')


def camera_definitions(path=None, device='/dev/video0', zones=None):
    if path is None:
        return [dict(id='camera-1', label='카메라 1', device=device, zones=zones)]
    source = Path(path)
    if source.stat().st_size > 16384:
        raise ValueError('카메라 설정 파일이 너무 큽니다')
    entries = json.loads(source.read_text())
    if not isinstance(entries, list) or not 1 <= len(entries) <= 3:
        raise ValueError('카메라는 1~3대까지 등록하세요')
    ids, devices, files = set(), set(), set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {'id', 'label', 'device', 'zones'}:
            raise ValueError('카메라 id, label, device, zones를 확인하세요')
        if not isinstance(entry['id'], str) or not CAMERA_ID.fullmatch(entry['id']) or entry['id'] in ids:
            raise ValueError('카메라 ID는 중복 없는 영문·숫자·밑줄·하이픈 1~16자입니다')
        if not isinstance(entry['label'], str) or not 1 <= len(entry['label'].strip()) <= 60:
            raise ValueError('카메라 이름을 확인하세요')
        device = entry['device']
        if not isinstance(device, str) or not re.fullmatch(r'/dev/(?:video[0-9]+|v4l/by-id/[A-Za-z0-9_.:-]+)', device):
            raise ValueError('USB/V4L2 카메라 장치 경로를 확인하세요')
        actual = str(Path(device).resolve())
        if actual in devices:
            raise ValueError('같은 카메라 장치를 중복 등록할 수 없습니다')
        if not isinstance(entry['zones'], str) or not Path(entry['zones']).is_absolute():
            raise ValueError('카메라별 구역 파일의 절대 경로가 필요합니다')
        zone = str(Path(entry['zones']).resolve())
        if zone in files or zone == str(source.resolve()):
            raise ValueError('카메라별 구역 파일은 서로 달라야 합니다')
        ids.add(entry['id']); devices.add(actual); files.add(zone)
    return entries


class LatestFrames:
    """One turn per camera; stale frames are skipped, never queued."""
    def __init__(self, states):
        self.states = list(states)
        self.index = 0
        self.last = {}

    def next(self, now):
        for _ in self.states:
            state = self.states[self.index]
            self.index = (self.index + 1) % len(self.states)
            with state.lock:
                key = (state.capture_id, state.frame_at)
                if state.frame is None or self.last.get(state.camera_id) == key or now-state.frame_at > 1.5:
                    continue
                self.last[state.camera_id] = key
                return state
        return None
