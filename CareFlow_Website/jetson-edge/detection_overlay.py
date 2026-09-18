"""Jetson draws fresh object detections before encoding; never reuse stale boxes."""

def current_detections(detections, detected_at, frame_at):
    return detections if 0 <= frame_at-detected_at <= .5 else []


def draw_people(frame, detections, detected_at, frame_at):
    import cv2
    height, width = frame.shape[:2]
    edges = ((0,1),(0,2),(1,3),(2,4),(0,5),(0,6),(5,7),(7,9),(6,8),(8,10),(5,6),(5,11),(6,12),(11,12),(11,13),(13,15),(12,14),(14,16))
    for i, detection in enumerate(current_detections(detections, detected_at, frame_at)):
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
