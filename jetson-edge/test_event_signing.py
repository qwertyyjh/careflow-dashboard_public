import hashlib
import hmac
import json
import tempfile
import unittest
from pathlib import Path
from event_signing import make_signer

class EventSigningTests(unittest.TestCase):
    def test_signature_contract_and_no_secret_in_event(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'key';p.write_text('a'*43);p.chmod(0o600)
            event=dict(cameraId='camera-1',id='66ca5408-2001-4902-963e-35d30346f079',roomId='101',regionId='1',at=1789440000000,configVersion=2)
            result=make_signer('careflow-yahboom',p)(event)
            canonical=json.dumps([1,'careflow-yahboom','camera-1',event['id'],'101','1',event['at'],2],separators=(',',':'))
            self.assertEqual(result['signature'],hmac.new(('a'*43).encode(),canonical.encode(),hashlib.sha256).hexdigest())
            self.assertNotIn('a'*43,json.dumps(result))
            event['cameraId']='camera-2'
            self.assertNotEqual(result['signature'],make_signer('careflow-yahboom',p)(event)['signature'])
            p.chmod(0o644)
            with self.assertRaises(ValueError):make_signer('careflow-yahboom',p)
