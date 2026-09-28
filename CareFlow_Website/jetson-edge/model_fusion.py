"""Join the two Colab YOLO models with the team TensorRT posture classifier."""
import importlib.util
import hashlib
import json
import math
from pathlib import Path

from rules import inside


TEAM_LABELS = (
    'lying_in_bed',
    'lying_left_in_bed',
    'lying_left_out_of_bed',
    'lying_out_of_bed',
    'lying_right_in_bed',
    'lying_right_out_of_bed',
    'sitting_in_bed',
    'standing_out_of_bed',
)
COLAB_LABELS = (
    'supine_in_bed',
    'sitting_in_bed',
    'right_side_in_bed',
    'left_side_in_bed',
    'standing_out_of_bed',
)
TRAINING_LABELS = (
    'lying_in_bed', 'lying_left_in_bed', 'lying_right_in_bed',
    'sitting_in_bed', 'standing_out_of_bed',
)
TRAINING_TO_COLAB = {
    'lying_in_bed': 'supine_in_bed',
    'lying_left_in_bed': 'left_side_in_bed',
    'lying_right_in_bed': 'right_side_in_bed',
    'sitting_in_bed': 'sitting_in_bed',
    'standing_out_of_bed': 'standing_out_of_bed',
}


def reviewed_label_map(labels):
    """Accept only the two reviewed label contracts, in their exact order."""
    labels = tuple(labels)
    if labels == COLAB_LABELS:
        return {label: label for label in labels}
    if labels == TRAINING_LABELS:
        return dict(TRAINING_TO_COLAB)
    raise ValueError('CareFlow requires the reviewed five-class label order')
HORIZONTAL_COLAB_LABELS = frozenset(('supine_in_bed', 'right_side_in_bed', 'left_side_in_bed'))
OUTSIDE_LYING_TEAM_LABELS = frozenset(('lying_out_of_bed', 'lying_left_out_of_bed', 'lying_right_out_of_bed'))
GENERIC_PERSON_LABELS = frozenset(('person', 'PERSON'))
REQUIRED_PACKAGE_FILES = (
    'pose_trt_infer.py',
    'pose_classifier_final2.engine',
    'pose_classifier_final2_labels.json',
    'pose_classifier_final2.onnx',
)
PACKAGE_SHA256 = {
    'pose_trt_infer.py': '7b89ad0776fbdbd3919a7da5a18c025d8cf3f4ea5453a2b4dad4e1fbc112b6c1',
    'pose_classifier_final2.engine': 'ecb42d09d66b2cf9490d9d4477b1682ec41b29b4dc6ab11d0156f28e77bfc3d3',
    'pose_classifier_final2_labels.json': '121baf2190fd77c3720081ff26d8c6c39a9a74de0e57fab2033c5f872640346d',
    'pose_classifier_final2.onnx': 'cf120b17599d1870d25b2b42cde795cd2ceba4a659458c4723d555e0a1ff8909',
}


def file_sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as source:
        for chunk in iter(lambda: source.read(1024*1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def _valid_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def build_feature_vector(points, beds, confidence_threshold=.35):
    """Return the team's exact 35 inputs or None when the hips are unusable.

    Low-confidence keypoints are represented as 0,0, matching the missing-joint
    convention in the source pose_data.csv. in_safe_zone is based on the visible
    hip center being inside a configured bed polygon.
    """
    if not isinstance(points, list) or len(points) != 17:
        return None
    clean = []
    reliable_hips = []
    for index, point in enumerate(points):
        if (not isinstance(point, (list, tuple)) or len(point) < 3 or
                not all(_valid_number(v) for v in point[:3])):
            return None
        x, y, confidence = (float(v) for v in point[:3])
        if confidence >= confidence_threshold and 0 <= x <= 1 and 0 <= y <= 1:
            clean.extend((x, y))
            if index in (11, 12):
                reliable_hips.append((x, y))
        else:
            clean.extend((0.0, 0.0))
    if not reliable_hips:
        return None
    center = {'x': sum(p[0] for p in reliable_hips)/len(reliable_hips),
              'y': sum(p[1] for p in reliable_hips)/len(reliable_hips)}
    safe = 1.0 if any(inside(center, bed) for bed in beds) else 0.0
    vector = [safe, *clean]
    return vector if len(vector) == 35 else None


def box_iou(a, b):
    if len(a) != 4 or len(b) != 4:
        return 0.0
    left, top = max(a[0], b[0]), max(a[1], b[1])
    right, bottom = min(a[2], b[2]), min(a[3], b[3])
    intersection = max(0.0, right-left)*max(0.0, bottom-top)
    area_a = max(0.0, a[2]-a[0])*max(0.0, a[3]-a[1])
    area_b = max(0.0, b[2]-b[0])*max(0.0, b[3]-b[1])
    union = area_a+area_b-intersection
    return intersection/union if union > 0 else 0.0


def match_detection(pose_box, detections, minimum_iou=.25):
    matches = [(box_iou(pose_box, item['box']), item) for item in detections]
    score, item = max(matches, default=(0.0, None), key=lambda value: value[0])
    return item if item is not None and score >= minimum_iou else None


def plausible_person_pose(points, box, confidence_threshold=.35, allow_partial=False):
    """Reject object-shaped pose hallucinations before they reach UI or rules.

    A valid CareFlow person needs a visible head, torso and limb, not merely a
    detector box with a few clustered pseudo-joints.  This is intentionally
    precision-first because an ignored uncertain candidate is safer than
    drawing a person skeleton on furniture or safety equipment.
    """
    if not isinstance(points, list) or len(points) != 17 or not isinstance(box, list) or len(box) != 4:
        return False
    usable = []
    for index, point in enumerate(points):
        if (not isinstance(point, (list, tuple)) or len(point) < 3 or
                not all(_valid_number(value) for value in point[:3])):
            continue
        x, y, confidence = (float(value) for value in point[:3])
        if confidence >= confidence_threshold and box[0] <= x <= box[2] and box[1] <= y <= box[3]:
            usable.append((index, x, y))
    indexes = {item[0] for item in usable}
    if allow_partial:
        # Partial framing/occlusion should keep visible joints available to the
        # overlay and geometry rules; posture classification still applies its
        # own stricter evidence requirements.
        core = indexes.intersection((5, 6, 11, 12))
        limb = indexes.intersection((7, 8, 9, 10, 13, 14, 15, 16))
        if len(usable) < 3 or len(core) < 2 or not (limb or len(core) >= 3):
            return False
        width, height = max(0.0, box[2]-box[0]), max(0.0, box[3]-box[1])
        if width <= 0 or height <= 0:
            return False
        xs, ys = [item[1] for item in usable], [item[2] for item in usable]
        return max(xs)-min(xs) >= width*.06 or max(ys)-min(ys) >= height*.06
    if (len(usable) < 6 or not indexes.intersection(range(0, 5)) or
            len(indexes.intersection((5, 6, 11, 12))) < 2 or
            not indexes.intersection((7, 8, 9, 10, 13, 14, 15, 16))):
        return False
    width, height = max(0.0, box[2]-box[0]), max(0.0, box[3]-box[1])
    if width <= 0 or height <= 0:
        return False
    xs, ys = [item[1] for item in usable], [item[2] for item in usable]
    return max(xs)-min(xs) >= width*.12 and max(ys)-min(ys) >= height*.25


def confirmed_person_detection(pose_label, pose_confidence, points, box, matched_detection, generic=False):
    """Require two-model agreement and human joint geometry for display/rules."""
    if matched_detection is None or matched_detection.get('detectLabel') not in COLAB_LABELS:
        return False
    if not _valid_number(matched_detection.get('detectConfidence')) or matched_detection['detectConfidence'] < .25:
        return False
    if not _valid_number(pose_confidence) or pose_confidence < (.55 if generic else .25):
        return False
    if generic:
        if pose_label not in GENERIC_PERSON_LABELS:
            return False
    elif pose_label not in COLAB_LABELS:
        return False
    return plausible_person_pose(points, box, confidence_threshold=.25, allow_partial=True)


class BoxTracker:
    """Small dependency-free tracker; uncertain matches get a new identity.

    Stable identities are required only to prove that the same person remained
    in the fall-suspicion state for three seconds. A conservative mismatch
    therefore resets the timer instead of risking an alert for another person.
    """
    def __init__(self, minimum_iou=.25, maximum_age=1.5, maximum_tracks=64):
        self.minimum_iou = minimum_iou
        self.maximum_age = maximum_age
        self.maximum_tracks = maximum_tracks
        self._next = 1
        self._tracks = {}

    def update(self, boxes, now):
        if not _valid_number(now):
            raise ValueError('tracker timestamp must be finite')
        self._tracks = {key: value for key, value in self._tracks.items()
                        if now-value[1] <= self.maximum_age}
        matches = []
        for index, box in enumerate(boxes):
            for track, (old_box, _seen) in self._tracks.items():
                score = box_iou(box, old_box)
                if score >= self.minimum_iou:
                    matches.append((score, index, track))
        assigned_boxes, assigned_tracks = set(), set()
        result = [None]*len(boxes)
        for _score, index, track in sorted(matches, reverse=True):
            if index in assigned_boxes or track in assigned_tracks:
                continue
            result[index] = track
            assigned_boxes.add(index)
            assigned_tracks.add(track)
        for index, track in enumerate(result):
            if track is None:
                track = self._next
                self._next += 1
                result[index] = track
        for track, box in zip(result, boxes):
            self._tracks[track] = (list(box), now)
        if len(self._tracks) > self.maximum_tracks:
            keep = sorted(self._tracks, key=lambda key: self._tracks[key][1], reverse=True)[:self.maximum_tracks]
            self._tracks = {key: self._tracks[key] for key in keep}
        return result


def fuse_observation(geometry, team_label, pose_label, detect_label):
    """Require all three models plus the geometric rule before raising evidence."""
    if team_label not in TEAM_LABELS or (pose_label not in COLAB_LABELS and pose_label not in GENERIC_PERSON_LABELS) or (detect_label not in COLAB_LABELS and detect_label not in GENERIC_PERSON_LABELS):
        return 'unknown'
    if geometry == 'lying':
        return ('lying' if team_label in OUTSIDE_LYING_TEAM_LABELS and
                pose_label in HORIZONTAL_COLAB_LABELS and
                detect_label in HORIZONTAL_COLAB_LABELS else 'unknown')
    if geometry == 'normal':
        return 'unknown' if team_label in OUTSIDE_LYING_TEAM_LABELS else 'normal'
    return 'unknown'


class TeamPoseClassifier:
    """Validate the local package before loading its TensorRT wrapper."""
    def __init__(self, package_dir):
        package = Path(package_dir).expanduser().resolve()
        missing = [name for name in REQUIRED_PACKAGE_FILES if not (package/name).is_file()]
        if missing:
            raise ValueError('team classifier files missing: '+', '.join(missing))
        changed = [name for name, expected in PACKAGE_SHA256.items()
                   if file_sha256(package/name) != expected]
        if changed:
            raise ValueError('team classifier checksum mismatch: '+', '.join(changed))
        labels = json.loads((package/'pose_classifier_final2_labels.json').read_text())
        if labels != list(TEAM_LABELS):
            raise ValueError('team classifier labels/order differ from the reviewed package')
        spec = importlib.util.spec_from_file_location('careflow_team_pose_trt', package/'pose_trt_infer.py')
        if spec is None or spec.loader is None:
            raise RuntimeError('team classifier wrapper could not be loaded')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self._classifier = module.PoseTRTClassifier(
            engine_path=str(package/'pose_classifier_final2.engine'),
            labels_path=str(package/'pose_classifier_final2_labels.json'),
            max_batch=1,
            n_features=35,
        )
        self.engine_name = 'pose_classifier_final2.engine'

    def predict(self, points, beds):
        vector = build_feature_vector(points, beds)
        if vector is None:
            return None
        label, probabilities = self._classifier.predict(vector)
        scores = probabilities.tolist() if hasattr(probabilities, 'tolist') else list(probabilities)
        if (label not in TEAM_LABELS or len(scores) != len(TEAM_LABELS) or
                any(not _valid_number(v) or not 0 <= float(v) <= 1 for v in scores) or
                abs(sum(float(v) for v in scores)-1) > .02 or
                TEAM_LABELS[max(range(len(scores)), key=lambda i: scores[i])] != label):
            raise RuntimeError('team classifier returned invalid probabilities')
        return {'teamLabel': label, 'teamConfidence': round(max(float(v) for v in scores), 4),
                'teamLyingConfidence': round(sum(float(v) for label, v in zip(TEAM_LABELS, scores) if label.startswith('lying_')), 4),
                'inSafeZone': bool(vector[0])}

    def close(self):
        self._classifier.close()
