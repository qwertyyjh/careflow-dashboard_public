import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
import shutil
import subprocess

import event_media
from event_media import sample_window


class EventMediaTest(unittest.TestCase):
    def test_complete_window_and_gap_rejection(self):
        frames = [(i / 5, bytes([i % 256])) for i in range(101)]
        sampled = sample_window(frames, 10)
        self.assertEqual(len(sampled), 100)
        self.assertEqual(sampled[0][0], 0)
        self.assertEqual(sampled[-1][0], 19.8)
        with self.assertRaises(ValueError):
            sample_window(frames[5:], 10)
        with self.assertRaises(ValueError):
            sample_window([frame for frame in frames if not 8 <= frame[0] <= 9], 10)

    def test_warning_starts_at_fall_in_both_files(self):
        if not shutil.which('ffmpeg'):
            self.skipTest('ffmpeg unavailable')
        try:
            from PIL import Image
        except ImportError:
            self.skipTest('Pillow unavailable')
        font = next((str(path) for path in (Path(event_media.FONT), Path('/System/Library/Fonts/Supplemental/AppleGothic.ttf')) if path.exists()), None)
        if not font:
            self.skipTest('Korean font unavailable')
        frame = BytesIO()
        Image.new('RGB', (320, 180), '#336699').save(frame, 'JPEG')
        glow = Image.alpha_composite(Image.new('RGBA', (320, 180), '#336699'),
                                     event_media.fall_warning_glow((320, 180))).convert('RGB')
        for point in ((160, 1), (160, 178), (1, 90), (318, 90)):
            self.assertGreater(glow.getpixel(point)[0], 140)
        self.assertEqual(glow.getpixel((160, 90)), (51, 102, 153))
        frames = [(i / 5, frame.getvalue()) for i in range(101)]
        with patch.object(event_media, 'FONT', font):
            files = event_media.encode_media(sample_window(frames, 10), 1_700_000_000)
        self.assertTrue(files['mp4'])
        gif = Image.open(BytesIO(files['gif']))
        gif.seek(49)
        self.assertLess(gif.convert('RGB').getpixel((1, 90))[0], 140)
        gif.seek(50)
        red, green, blue = gif.convert('RGB').getpixel((1, 90))
        self.assertGreater(red, 140)
        self.assertLess(max(green, blue), 100)
        for second, expected in (('9.8', False), ('10.2', True)):
            output = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ss', second,
                                     '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'],
                                    input=files['mp4'], capture_output=True, check=True).stdout
            red, green, blue = Image.open(BytesIO(output)).convert('RGB').getpixel((1, 90))
            self.assertEqual(red > 140 and green < 100 and blue < 100, expected)


if __name__ == '__main__':
    unittest.main()
