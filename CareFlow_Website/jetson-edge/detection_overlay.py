"""Frame-aligned display only. Tracked pixels never enter fall decisions."""
import copy
import math
import time

MAX_OVERLAY_AGE = .6
POSE_EDGES = ((5,6),(5,7),(7,9),(6,8),(8,10),(5,11),(6,12),(11,12),
              (11,13),(13,15),(12,14),(14,16))


def current_detections(detections, detected_at, frame_at, maximum_age=MAX_OVERLAY_AGE):
    return detections if 0 <= frame_at-detected_at <= maximum_age else []


def visible_point(point, box):
    if not isinstance(point, (list, tuple)) or len(point) < 3:
        return False
    if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in point[:3]):
        return False
    x,y,score = point[:3]
    margin = max(box[2]-box[0], box[3]-box[1])*.08
    return (score >= .45 and 0 < x < 1 and 0 < y < 1 and
            box[0]-margin <= x <= box[2]+margin and box[1]-margin <= y <= box[3]+margin)


def align_people(reference, frame, detections, detected_at, frame_at):
    """Track visible joints to this exact video frame with forward/backward LK.

    No velocity extrapolation or synthetic missing joints. Failed/occluded
    points disappear; a fresh YOLO result supplies the next reference.
    """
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
    origins,slots = [],[]
    for di,detection in enumerate(output):
        points = detection.get('keypoints', detection.get('points', []))
        detection['points'] = points
        for pi,point in enumerate(points[:17]):
            if visible_point(point, detection['box']):
                origins.append([point[0]*size[0],point[1]*size[1]])
                slots.append((di,pi))
            elif len(point) >= 3:
                point[2] = 0.
    if not origins:
        return []
    source = np.array(origins,dtype=np.float32).reshape(-1,1,2)
    options = dict(winSize=(21,21),maxLevel=2,
                   criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,20,.01))
    try:
        target,forward,error = cv2.calcOpticalFlowPyrLK(previous,current,source,None,**options)
        if target is None or forward is None or error is None:
            return []
        back,backward,_ = cv2.calcOpticalFlowPyrLK(current,previous,target,source.copy(),flags=cv2.OPTFLOW_USE_INITIAL_FLOW,**options)
        if back is None or backward is None:
            return []
    except cv2.error:
        return []
    deltas = {}
    for i,(di,pi) in enumerate(slots):
        point = output[di]['points'][pi]
        xy = target[i,0]
        reliable = (forward[i,0] and backward[i,0] and np.isfinite(xy).all() and
                    np.linalg.norm(back[i,0]-source[i,0]) <= 1.5 and error[i,0] <= 25 and
                    np.linalg.norm(xy-source[i,0]) <= size[0]*.2 and
                    0 < xy[0] < size[0] and 0 < xy[1] < size[1])
        if not reliable:
            point[2] = 0.
            continue
        x,y = float(xy[0]/size[0]),float(xy[1]/size[1])
        deltas.setdefault(di,[]).append((x-point[0],y-point[1]))
        point[0],point[1] = x,y
    for di,detection in enumerate(output):
        if di in deltas:
            dx,dy = np.median(deltas[di],axis=0)
            detection['box'] = [float(max(0,min(1,v+(dx if i%2==0 else dy)))) for i,v in enumerate(detection['box'])]
    return output


def draw_people(frame, detections, detected_at, frame_at):
    import cv2
    height,width = frame.shape[:2]
    thickness = max(1, round(width/480))
    radius = max(2, round(width/320))
    for detection in current_detections(detections,detected_at,frame_at):
        box = detection['box']
        points = detection.get('points',detection.get('keypoints',[]))
        joints = [((round(p[0]*width),round(p[1]*height)) if visible_point(p,box) else None) for p in points[:17]]
        diagonal = math.hypot((box[2]-box[0])*width,(box[3]-box[1])*height)
        for a,b in POSE_EDGES:
            if max(a,b) < len(joints) and joints[a] and joints[b] and math.dist(joints[a],joints[b]) <= diagonal*.7:
                cv2.line(frame,joints[a],joints[b],(186,226,70),thickness,cv2.LINE_AA)
        for joint in joints[5:]:
            if joint:
                cv2.circle(frame,joint,radius,(186,226,70),-1,cv2.LINE_AA)
                cv2.circle(frame,joint,radius,(245,245,245),1,cv2.LINE_AA)
    return frame


def synchronized_preview(state, frame, frame_at):
    """Cache one immutable composed frame for all viewers and JPEG fallback."""
    with state.preview_lock:
        started = time.monotonic()
        with state.lock:
            identity = (state.capture_id,state.version,frame_at,state.detections_at)
            if state.preview_identity == identity:
                return state.preview_frame
            reference,detected_at = state.pose_frame,state.detections_at
            detections = state.detections if state.pose_identity == identity[:2] else []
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
        return preview
