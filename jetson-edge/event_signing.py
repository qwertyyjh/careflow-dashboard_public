"""Sign device events; never expose the signing secret in status responses."""
import hashlib
import hmac
import json
import re


def make_signer(device_id, path):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', device_id):
        raise ValueError('Invalid event device ID')
    if path.stat().st_mode & 0o077:
        raise ValueError('Event signing key permissions must be 600')
    secret = path.read_text().strip()
    if not re.fullmatch(r'[A-Za-z0-9_-]{43,128}', secret):
        raise ValueError('Invalid event signing key')
    def sign(event):
        values = [1, device_id, event['cameraId'], event['id'], event['roomId'],
                  event['regionId'], event['at'], event['configVersion']]
        payload = json.dumps(values, separators=(',', ':'), ensure_ascii=False).encode()
        signature = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
        return dict(deviceId=device_id, cameraId=event['cameraId'], roomId=event['roomId'],
                    regionId=event['regionId'], at=event['at'],
                    configVersion=event['configVersion'], signature=signature)
    return sign
