"""Draw confirmed people and project fresh joints between inference frames."""
import copy
import math

def current_detections(detections, detected_at, frame_at, maximum_age=.75):
    return detections if 0 <= frame_at-detected_at <= maximum_age else []


def _bounded_velocity(current, previous, seconds, maximum=1.5):
    if seconds <= 0:
        return 0.0
    value = (current-previous)/seconds
    return max(-maximum, min(maximum, value)) if math.isfinite(value) else 0.0


class PoseMotionProjector:
    """Short-horizon linear motion for a smooth 15/30fps display overlay.

    Fall decisions continue to use raw inference.  This state is display-only,
    expires quickly, and never invents a new track.
    """
    def __init__(self, maximum_age=.75, prediction_horizon=.2):
        self.maximum_age = maximum_age
        self.prediction_horizon = prediction_horizon
        self.detected_at = None
        self.tracks = {}

    def project(self, detections, detected_at, frame_at):
        if not current_detections(detections, detected_at, frame_at, self.maximum_age):
            return []
        if detected_at != self.detected_at:
            updated = {}
            for index, detection in enumerate(detections):
                key = detection.get('track')
                if key is None:
                    key = 'untracked-%s' % index
                current = copy.deepcopy(detection)
                previous = self.tracks.get(key)
                box_velocity = [0.0]*4
                point_velocity = [[0.0, 0.0] for _ in current.get('points', [])]
                if previous and detected_at > previous['at']:
                    seconds = detected_at-previous['at']
                    box_velocity = [_bounded_velocity(a, b, seconds)
                                    for a, b in zip(current['box'], previous['detection']['box'])]
                    old_points = previous['detection'].get('points', [])
                    for point_index, point in enumerate(current.get('points', [])):
                        if (point_index < len(old_points) and len(point) >= 3 and len(old_points[point_index]) >= 3 and
                                point[2] >= .35 and old_points[point_index][2] >= .35):
                            point_velocity[point_index] = [
                                _bounded_velocity(point[0], old_points[point_index][0], seconds),
                                _bounded_velocity(point[1], old_points[point_index][1], seconds),
                            ]
                updated[key] = {'at': detected_at, 'detection': current,
                                'boxVelocity': box_velocity, 'pointVelocity': point_velocity}
            self.tracks = updated
            self.detected_at = detected_at
        seconds = min(self.prediction_horizon, max(0.0, frame_at-detected_at))
        projected = []
        for item in self.tracks.values():
            detection = copy.deepcopy(item['detection'])
            detection['box'] = [max(0.0, min(1.0, value+velocity*seconds))
                                for value, velocity in zip(detection['box'], item['boxVelocity'])]
            for index, point in enumerate(detection.get('points', [])):
                if index >= len(item['pointVelocity']) or len(point) < 2:
                    continue
                point[0] = max(0.0, min(1.0, point[0]+item['pointVelocity'][index][0]*seconds))
                point[1] = max(0.0, min(1.0, point[1]+item['pointVelocity'][index][1]*seconds))
            projected.append(detection)
        return projected


def draw_people(frame, detections, detected_at, frame_at, projector=None):
    import cv2
    height, width = frame.shape[:2]
    edges = ((0,1),(0,2),(1,3),(2,4),(0,5),(0,6),(5,7),(7,9),(6,8),(8,10),(5,6),(5,11),(6,12),(11,12),(11,13),(13,15),(12,14),(14,16))
    visible = projector.project(detections, detected_at, frame_at) if projector else current_detections(detections, detected_at, frame_at)
    for i, detection in enumerate(visible):
        x1, y1, x2, y2 = detection['box']
        x1, x2 = [min(width-1, max(0, round(x*width))) for x in (x1, x2)]
        y1, y2 = [min(height-1, max(0, round(y*height))) for y in (y1, y2)]
        if x2 <= x1 or y2 <= y1: continue
        color = (40, 220, 255)
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        points = detection.get('points') or []
        joints = []
        for point in points[:17]:
            # Never clamp malformed model output to an image corner: doing so
            # creates misleading diagonal skeletons to (0, 0).
            try:
                x, y, confidence = float(point[0]), float(point[1]), float(point[2])
            except (TypeError, ValueError, IndexError):
                joints.append(None); continue
            if not all(map(lambda value: value == value and abs(value) != float('inf'), (x, y, confidence))) or not (0 <= x <= 1 and 0 <= y <= 1) or confidence < .35:
                joints.append(None); continue
            px, py = int(x*width), int(y*height)
            joints.append((px, py)); cv2.circle(frame, (px, py), 4, (0, 255, 80), -1)
        for a, b in edges:
            if a < len(joints) and b < len(joints) and joints[a] and joints[b]:
                cv2.line(frame, joints[a], joints[b], (255, 170, 0), 2, cv2.LINE_AA)
        posture = detection.get('teamLabel') or detection.get('poseLabel') or 'unknown'
        label = 'PERSON {} {}% · {}'.format(detection['track'] if detection['track'] is not None else i+1, round(100*detection['confidence']), posture)
        cv2.putText(frame, label, (x1, max(15, y1-6)), cv2.FONT_HERSHEY_SIMPLEX, .45, (0,0,0), 3, cv2.LINE_AA)
        cv2.putText(frame, label, (x1, max(15, y1-6)), cv2.FONT_HERSHEY_SIMPLEX, .45, color, 1, cv2.LINE_AA)
    return frame
