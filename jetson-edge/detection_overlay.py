"""Jetson draws fresh object detections before encoding; never reuse stale boxes."""

def current_detections(detections, detected_at, frame_at):
    return detections if 0 <= frame_at-detected_at <= .5 else []

COCO_SKELETON = ((5, 7), (7, 9), (6, 8), (8, 10), (5, 6), (5, 11),
                 (6, 12), (11, 12), (11, 13), (13, 15), (12, 14),
                 (14, 16), (0, 1), (0, 2), (1, 3), (2, 4), (0, 5), (0, 6))

def draw_people(frame, detections, detected_at, frame_at):
    import cv2
    height, width = frame.shape[:2]
    for i, detection in enumerate(current_detections(detections, detected_at, frame_at)):
        x1, y1, x2, y2 = detection['box']
        x1, x2 = [min(width-1, max(0, round(x*width))) for x in (x1, x2)]
        y1, y2 = [min(height-1, max(0, round(y*height))) for y in (y1, y2)]
        if x2 <= x1 or y2 <= y1: continue
        color = (40, 220, 255)
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        label = 'PERSON {} {}%'.format(detection['track'] if detection['track'] is not None else i+1, round(100*detection['confidence']))
        cv2.putText(frame, label, (x1, max(15, y1-6)), cv2.FONT_HERSHEY_SIMPLEX, .45, (0,0,0), 3, cv2.LINE_AA)
        cv2.putText(frame, label, (x1, max(15, y1-6)), cv2.FONT_HERSHEY_SIMPLEX, .45, color, 1, cv2.LINE_AA)
        keypoints = detection.get('keypoints') or []
        if len(keypoints) == 17:
            visible = {}
            for index, point in enumerate(keypoints):
                if len(point) != 3 or point[2] < .35: continue
                px, py = round(point[0] * width), round(point[1] * height)
                if 0 <= px < width and 0 <= py < height:
                    visible[index] = (px, py)
                    cv2.circle(frame, (px, py), 3, (255, 255, 255), -1, cv2.LINE_AA)
                    cv2.circle(frame, (px, py), 2, (40, 220, 255), -1, cv2.LINE_AA)
            for start, end in COCO_SKELETON:
                if start in visible and end in visible:
                    cv2.line(frame, visible[start], visible[end], (40, 220, 255), 2, cv2.LINE_AA)
    return frame
