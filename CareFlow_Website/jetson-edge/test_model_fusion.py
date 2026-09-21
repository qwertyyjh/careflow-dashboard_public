import unittest
from pathlib import Path

from model_fusion import (BoxTracker, TEAM_LABELS, box_iou, build_feature_vector,
                          confirmed_person_detection, file_sha256, fuse_observation,
                          match_detection, plausible_person_pose,
                          PACKAGE_SHA256)
from rules import Temporal
from service import State
from test_edge import person, rectangle


class ModelFusionTests(unittest.TestCase):
    def setUp(self):
        self.bed = rectangle(.05, .1, .55, .3)

    def test_exact_feature_order_and_safe_zone(self):
        points = person(shift=-.5)['points']
        vector = build_feature_vector(points, [self.bed])
        self.assertEqual(len(vector), 35)
        self.assertEqual(vector[0], 1.0)
        self.assertEqual(vector[1:11], [0.0]*10)
        self.assertEqual(vector[11:13], points[5][:2])
        self.assertEqual(vector[23:25], points[11][:2])
        points[0] = [.2, .3, .1]
        self.assertEqual(build_feature_vector(points, [self.bed])[1:3], [0.0, 0.0])

    def test_feature_rejects_bad_or_missing_hips(self):
        points = person()['points']
        points[11][2] = points[12][2] = 0
        self.assertIsNone(build_feature_vector(points, [self.bed]))
        points = person()['points'];points[0][0] = float('nan')
        self.assertIsNone(build_feature_vector(points, [self.bed]))

    def test_team_package_files_match_reviewed_checksums(self):
        package = Path(__file__).with_name('pose-classifier-team')
        if any(not (package/name).is_file() for name in PACKAGE_SHA256):
            self.skipTest('Jetson TensorRT binary package is intentionally not stored in Git')
        self.assertEqual({name: file_sha256(package/name) for name in PACKAGE_SHA256}, PACKAGE_SHA256)

    def test_all_models_and_geometry_are_required_for_lying(self):
        self.assertEqual(fuse_observation('lying', 'lying_out_of_bed', 'supine_in_bed', 'left_side_in_bed'), 'lying')
        for values in (
            ('normal', 'lying_out_of_bed', 'supine_in_bed', 'left_side_in_bed'),
            ('lying', 'standing_out_of_bed', 'supine_in_bed', 'left_side_in_bed'),
            ('lying', 'lying_out_of_bed', None, 'left_side_in_bed'),
            ('lying', 'lying_out_of_bed', 'supine_in_bed', 'standing_out_of_bed'),
        ):
            self.assertEqual(fuse_observation(*values), 'unknown')
        self.assertEqual(fuse_observation('normal', TEAM_LABELS[0], 'supine_in_bed', 'supine_in_bed'), 'normal')

    def test_detector_match_uses_iou(self):
        items = [{'box': [.6, .6, .9, .9], 'detectLabel': 'standing_out_of_bed'},
                 {'box': [.1, .1, .5, .8], 'detectLabel': 'supine_in_bed'}]
        self.assertAlmostEqual(box_iou([.1, .1, .5, .8], items[1]['box']), 1)
        self.assertIs(match_detection([.12, .1, .48, .8], items), items[1])
        self.assertIsNone(match_detection([0, 0, .05, .05], items))

    def test_only_two_model_human_geometry_reaches_display_and_rules(self):
        points = person()['points']
        points[0] = [.25, .2, .9]
        box = [.05, .1, .6, .9]
        matched = {'detectLabel': 'standing_out_of_bed', 'detectConfidence': .88}
        self.assertTrue(plausible_person_pose(points, box))
        self.assertTrue(confirmed_person_detection('standing_out_of_bed', .8, points, box, matched))
        self.assertFalse(confirmed_person_detection('person', .48, points, box, matched, generic=True))
        self.assertFalse(confirmed_person_detection('person', .8, points, box, None, generic=True))
        clustered = [[.2, .2, .9] for _ in range(17)]
        self.assertFalse(confirmed_person_detection('person', .9, clustered, box, matched, generic=True))

    def test_dependency_free_tracker_preserves_identity_and_expires(self):
        tracker = BoxTracker(minimum_iou=.25, maximum_age=1.5)
        first = tracker.update([[.1,.1,.4,.8],[.6,.1,.9,.8]], 1.0)
        self.assertEqual(first, [1, 2])
        reordered = tracker.update([[.61,.1,.91,.8],[.11,.1,.41,.8]], 1.5)
        self.assertEqual(reordered, [2, 1])
        self.assertEqual(tracker.update([[.11,.1,.41,.8]], 3.2), [3])

    def test_event_contains_three_model_evidence_after_duration(self):
        state = State(require_model_fusion=True)
        state.version = 1
        state.config = {'roomId': '101', 'beds': [{'id': '1', 'points': self.bed}],
                        'floor': rectangle(.01, .45, .98, .54), 'width': 640,
                        'height': 360, 'configVersion': 1, 'captureId': state.capture_id}
        state.rules = {'1': Temporal()}
        sample = person()
        sample.update(teamLabel='lying_out_of_bed', teamConfidence=.91, inSafeZone=False,
                      poseLabel='supine_in_bed', detectLabel='left_side_in_bed')
        for step in range(8):
            state.analyze([sample], state.config, step*.5, now=step*.5)
        self.assertEqual(len(state.events), 1)
        self.assertEqual(state.events[0]['evidence']['decision'], 'three-model-zone-duration')
        self.assertEqual(state.events[0]['evidence']['teamClass'], 'lying_out_of_bed')

        state = State(require_model_fusion=True)
        state.version = 1;state.config = {'roomId': '101', 'beds': [{'id': '1', 'points': self.bed}],
                                         'floor': rectangle(.01, .45, .98, .54), 'width': 640,
                                         'height': 360, 'configVersion': 1, 'captureId': state.capture_id}
        state.rules = {'1': Temporal()}
        sample['detectLabel'] = 'standing_out_of_bed'
        for step in range(20): state.analyze([sample], state.config, step*.5, now=step*.5)
        self.assertEqual(len(state.events), 0)


if __name__ == '__main__':
    unittest.main()
