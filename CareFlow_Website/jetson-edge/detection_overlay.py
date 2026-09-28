"""Frame-aligned display only. Tracked pixels never enter fall decisions."""
import copy
import math
import time

MAX_OVERLAY_AGE = 1.25
DISPLAY_CONFIDENCE = .25
TRACK_MAX_GAP = .45
TRACK_MAX_ERROR = 35



def current_detections(detections, detected_at, frame_at, maximum_age=MAX_OVERLAY_AGE):
    return detections if 0 <= frame_at-detected_at <= maximum_age else []


def visible_point(point, box):
    if not isinstance(point, (list, tuple)) or len(point) < 3:
        return False
    if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in point[:3]):
        return False
    x,y,score = point[:3]
    margin = max(box[2]-box[0], box[3]-box[1])*.08
    return (score >= DISPLAY_CONFIDENCE and 0 < x < 1 and 0 < y < 1 and
            box[0]-margin <= x <= box[2]+margin and box[1]-margin <= y <= box[3]+margin)


def align_people(reference, frame, detections, detected_at, frame_at):
    """Track visible joints to this exact frame; brief LK dropouts are held in display only."""
    import cv2
    import numpy as np
    if not detections or reference is None or reference.shape != frame.shape or not current_detections(detections, detected_at, frame_at):
        return []
    output = copy.deepcopy(detections)
    if frame_at == detected_at:
        return output
    height,width = frame.shape[:2]
    scale = min(1., 480./width)
    size = (max(1, round(width*scale)), max(1, round(height*scale)))
    def gray(image):
        return cv2.cvtColor(cv2.resize(image, size), cv2.COLOR_BGR2GRAY)
    previous,current = gray(reference),gray(frame)
    origins,slots,held = [],[],[]
    for di,detection in enumerate(output):
        points = detection.get('keypoints', detection.get('points', []))
        detection['points'] = points
        for pi,point in enumerate(points[:17]):
            if visible_point(point, detection['box']):
                origins.append([point[0]*size[0],point[1]*size[1]])
                slots.append((di,pi))
            elif (frame_at-detected_at <= TRACK_MAX_GAP and len(point) >= 3 and
                  all(isinstance(v,(int,float)) and math.isfinite(v) for v in point[:3]) and
                  point[2] >= DISPLAY_CONFIDENCE and 0 < point[0] < 1 and 0 < point[1] < 1):
                # A brief display-only grace period avoids a one-frame blink.
                # These original model coordinates are never used by fall rules.
                point[2] = max(float(point[2]),DISPLAY_CONFIDENCE)
                held.append((di,pi))
            elif len(point) >= 3:
                point[2] = 0.
    if not origins:
        return output if held else []
    source = np.array(origins,dtype=np.float32).reshape(-1,1,2)
    options = dict(winSize=(21,21),maxLevel=2,
                   criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,20,.01))
    try:
        target,forward,error = cv2.calcOpticalFlowPyrLK(previous,current,source,None,**options)
        if target is None or forward is None or error is None:
            return output if frame_at-detected_at <= TRACK_MAX_GAP else []
        back,backward,_ = cv2.calcOpticalFlowPyrLK(current,previous,target,source.copy(),flags=cv2.OPTFLOW_USE_INITIAL_FLOW,**options)
        if back is None or backward is None:
            return output if frame_at-detected_at <= TRACK_MAX_GAP else []
    except cv2.error:
        return output if frame_at-detected_at <= TRACK_MAX_GAP else []
    deltas = {}
    for i,(di,pi) in enumerate(slots):
        point = output[di]['points'][pi]
        xy = target[i,0]
        reliable = (forward[i,0] and backward[i,0] and np.isfinite(xy).all() and
                    np.linalg.norm(back[i,0]-source[i,0]) <= 2.5 and error[i,0] <= TRACK_MAX_ERROR and
                    np.linalg.norm(xy-source[i,0]) <= size[0]*.2 and
                    0 < xy[0] < size[0] and 0 < xy[1] < size[1])
        if not reliable:
            if frame_at-detected_at > TRACK_MAX_GAP:
                point[2] = 0.
            continue
        x,y = float(xy[0]/size[0]),float(xy[1]/size[1])
        deltas.setdefault(di,[]).append((x-point[0],y-point[1]))
        point[0],point[1] = x,y
        point[2] = max(float(point[2]), DISPLAY_CONFIDENCE)
    for di,detection in enumerate(output):
        if di in deltas:
            dx,dy = np.median(deltas[di],axis=0)
            detection['box'] = [float(max(0,min(1,v+(dx if i%2==0 else dy)))) for i,v in enumerate(detection['box'])]
    return output


def draw_people(frame, detections, detected_at, frame_at):
    people = current_detections(detections, detected_at, frame_at)
    if not people:
        return frame
    import numpy as np
    from ultralytics.utils.plotting import Annotator
    height,width = frame.shape[:2]
    annotator = Annotator(frame, pil=False)
    for detection in people:
        points = detection.get('points', detection.get('keypoints', []))
        # Use YOLO's native COCO-17 palette and 19 limbs. Missing or unreliable
        # joints stay absent; this display array never changes model output.
        keypoints = np.zeros((17, 3), dtype=np.float32)
        for index,point in enumerate(points[:17]):
            if visible_point(point, detection['box']):
                keypoints[index] = (point[0]*width, point[1]*height, max(point[2], DISPLAY_CONFIDENCE))
        annotator.kpts(keypoints, shape=(height,width), radius=max(5, round(width/640*5)), conf_thres=DISPLAY_CONFIDENCE)
    return annotator.result()


def synchronized_preview(state, frame, frame_at):
    """Cache one immutable composed frame for all viewers and JPEG fallback."""
    with state.preview_lock:
        started = time.monotonic()
        with state.lock:
            identity = (state.capture_id,state.version,frame_at,state.detections_at)
            if state.preview_identity == identity:
                return state.preview_frame
            reference,detected_at = state.pose_frame,state.detections_at
            model_at = detected_at
            detections = state.detections if state.pose_identity == identity[:2] else []
            track_identity = (state.capture_id,state.version)
            if (state.preview_track_identity == track_identity and
                    state.preview_track_at >= state.detections_at and
                    0 <= frame_at-state.preview_track_model_at <= MAX_OVERLAY_AGE and
                    0 < frame_at-state.preview_track_at <= .25 and
                    state.preview_track_detections):
                # Track incrementally at camera cadence rather than repeatedly
                # jumping from the slower inference frame to the newest frame.
                reference = state.preview_track_frame
                detections = copy.deepcopy(state.preview_track_detections)
                detected_at = state.preview_track_at
                model_at = state.preview_track_model_at
        people = []
        try:
            people = align_people(reference,frame,detections,detected_at,frame_at)
            preview = draw_people(frame.copy(),people,frame_at,frame_at)
            failed = False
        except Exception:
            # Display failures keep raw video available, without a stale pose.
            # Raw model points and fall decisions are never modified here.
            preview,failed = frame.copy(),True
        with state.lock:
            if (state.capture_id,state.version) != identity[:2]:
                return frame.copy()
            state.overlay_render_ms = round((time.monotonic()-started)*1000,1)
            state.overlay_error = failed
            state.preview_identity,state.preview_frame = identity,preview
            state.preview_track_identity = identity[:2] if people and not failed else None
            state.preview_track_frame = frame.copy() if people and not failed else None
            state.preview_track_at = frame_at if people and not failed else 0
            state.preview_track_model_at = model_at if people and not failed else 0
            state.preview_track_detections = copy.deepcopy(people) if people and not failed else []
        return preview
