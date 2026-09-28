"""YOLO11s pose-only observations retain the three-second alert gate."""
import unittest

from rules import Temporal
from service import State


class YOLO11sOnlyTests(unittest.TestCase):
    def test_pose_keypoints_trigger_one_outside_bed_alert(self):
        bed = [{'x': .65, 'y': .25}, {'x': .95, 'y': .25},
               {'x': .95, 'y': .75}, {'x': .65, 'y': .75}]
        config = {'roomId': '1', 'floorMode': 'outside_beds', 'floor': [],
                  'floorRegions': [], 'beds': [{'id': '1', 'points': bed}],
                  'safeZones': [], 'width': 640, 'height': 480}
        points = [[.40, .72, .9] for _ in range(17)]
        points[5], points[6] = [.25, .70, .9], [.30, .70, .9]
        points[11], points[12] = [.50, .72, .9], [.55, .72, .9]
        person = {'track': 1, 'points': points, 'poseLabel': 'supine_in_bed',
                  'poseConfidence': .96}
        state = State(require_model_fusion=False)
        state.config = config
        state.version = 1
        state.rules = {'1': Temporal(max_gap=1.5)}
        for step in range(7):
            at = step * .5
            state.analyze([person], config, at, now=at)
        self.assertEqual(len(state.events), 1)
        self.assertEqual(state.events[0]['kind'], 'fall_suspected')
        self.assertEqual(state.events[0]['detectionPolicy'], 'floor-posture-held')


if __name__ == '__main__':
    unittest.main()
