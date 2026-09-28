"""YOLO11s pose-only observations retain the three-second alert gate."""
import unittest

from rules import Temporal, observe
from model_fusion import plausible_person_pose
from service import State


class YOLO11sOnlyTests(unittest.TestCase):
    def test_camera_facing_full_skeleton_overrides_false_upright_and_rearms(self):
        bed = [{'x': .1, 'y': .2}, {'x': .65, 'y': .2},
               {'x': .65, 'y': .7}, {'x': .1, 'y': .7}]
        config = {'roomId': '1', 'floorMode': 'outside_beds', 'floor': [],
                  'floorRegions': [], 'beds': [{'id': '1', 'points': bed}],
                  'safeZones': [], 'width': 640, 'height': 360}
        points = [[0, 0, 0] for _ in range(17)]
        for ids, x in (((5, 11, 13, 15), .72), ((6, 12, 14, 16), .78)):
            for index, y in zip(ids, (.55, .72, .84, .96)):
                points[index] = [x, y, .9]
        person = {'track': 1, 'points': points, 'poseLabel': 'supine_in_bed',
                  'poseConfidence': .7}
        self.assertEqual(observe([person], config)['1'], ('lying', 1))
        state = State(require_model_fusion=False)
        state.config, state.version = config, 1
        state.rules = {'1': Temporal(max_gap=1.5)}
        for step in range(7):
            state.analyze([person], config, step * .5, now=step * .5)
        self.assertEqual(len(state.events), 1)
        for step in range(7, 14):
            state.analyze([], config, step * .5, now=step * .5, scene_empty=True)
        self.assertTrue(state.rules['1'].latched is False)
        for step in range(14, 21):
            state.analyze([person], config, step * .5, now=step * .5)
        self.assertEqual(len(state.events), 2)
        self.assertEqual(observe([dict(person, poseLabel='standing_out_of_bed')], config)['1'][0], 'normal')

    def test_camera_facing_partial_body_without_face_alerts_outside_bed(self):
        bed = [{'x': .1, 'y': .25}, {'x': .65, 'y': .25},
               {'x': .65, 'y': .75}, {'x': .1, 'y': .75}]
        config = {'roomId': '1', 'floorMode': 'outside_beds', 'floor': [],
                  'floorRegions': [], 'beds': [{'id': '1', 'points': bed}],
                  'safeZones': [], 'width': 640, 'height': 480}
        points = [[0, 0, 0] for _ in range(17)]
        for index, xy in {5: (.64, .62), 6: (.73, .62),
                          11: (.70, .78), 12: (.75, .78)}.items():
            points[index] = [*xy, .8]
        box = [.62, .58, .80, .98]
        self.assertTrue(plausible_person_pose(points, box, confidence_threshold=.25, allow_partial=True))
        person = {'track': 1, 'points': points, 'box': box,
                  'poseLabel': 'supine_in_bed', 'poseConfidence': .7}
        state = State(require_model_fusion=False)
        state.config, state.version = config, 1
        state.rules = {'1': Temporal(max_gap=1.5)}
        for step in range(7):
            state.analyze([person], config, step * .5, now=step * .5)
        self.assertEqual(state.results, {'1': 'lying'})
        self.assertEqual(len(state.events), 1)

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
