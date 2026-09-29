import unittest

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


if __name__ == '__main__':
    unittest.main()
