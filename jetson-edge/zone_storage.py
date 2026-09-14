"""Owner-only zone configuration; images, keys and events are never stored here."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path


def camera_signature(device):
    try:
        raw = subprocess.check_output(['udevadm', 'info', '--query=property', '--name='+device], timeout=3).decode()
        props = dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)
        if not props.get('ID_PATH') or not props.get('ID_SERIAL'):
            return None
        return hashlib.sha256((props['ID_PATH']+'|'+props['ID_SERIAL']).encode()).hexdigest()
    except (OSError, subprocess.SubprocessError):
        return None


def save_zones(path, signature, config):
    path = Path(path)
    # Atomic replacement preserves the previous valid configuration on failure.
    fd, temp = tempfile.mkstemp(prefix='.zones-', dir=str(path.parent))
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(dict(schema=1, cameraSignature=signature, config=config), f, allow_nan=False)
            f.flush(); os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        if os.path.exists(temp): os.unlink(temp)


def load_zones(path, signature, size):
    path = Path(path)
    if not signature or not path.exists(): return None
    if path.is_symlink() or path.stat().st_mode & 0o077 or path.stat().st_size > 16384:
        raise ValueError('unsafe zone file')
    body = json.loads(path.read_text())
    if not isinstance(body, dict) or not isinstance(body.get('config'), dict):
        raise ValueError('invalid zone file')
    config = body['config']
    if body.get('schema') != 1 or body.get('cameraSignature') != signature or (config.get('width'), config.get('height')) != size:
        return None
    return config
