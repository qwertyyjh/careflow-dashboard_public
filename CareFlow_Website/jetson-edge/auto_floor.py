"""Local ADE20K floor segmentation. Never infer floor as the complement of a bed.

Only confident floor/rug pixels are accepted. Retain previously observed floor
under people, but never invent hidden floor. Masks stay in RAM and are rebuilt
on startup. Camera movement invalidates both support and overlay until reset.
"""
import time


def merge_floor(labels, confidence, previous, beds, person_boxes=()):
    import cv2
    import numpy as np
    height, width = labels.shape
    mask = np.isin(labels, [3, 28]) & (confidence >= .65)
    mask = cv2.erode(mask.astype('uint8'), np.ones((3,3),np.uint8)).astype(bool)
    occluded = labels == 12
    for box in person_boxes:
        x1, y1, x2, y2 = box
        occluded[max(0,int(y1*height)):min(height,int(y2*height)+1),
                 max(0,int(x1*width)):min(width,int(x2*width)+1)] = True
    if previous is not None and previous.shape == mask.shape:
        # A recognized wall/furniture takes priority even inside a loose box.
        blocked = np.isin(labels, [0, 5, 7, 8, 10, 14, 15, 19, 23, 25, 33, 75]) & (confidence >= .65)
        keep = occluded & ~blocked
        mask[keep] = previous[keep]
    mask = mask.astype('uint8')
    # Erode boundaries, preserve holes (chair legs etc.), do not use convex hulls.
    for bed in beds:
        pts = np.array([[round(p['x']*(width-1)),round(p['y']*(height-1))] for p in bed['points']], np.int32)
        cv2.fillPoly(mask, [pts], 0)
    n, components, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    for i in range(1,n):
        if stats[i,cv2.CC_STAT_AREA] < 20: mask[components==i] = 0
    return mask


def mask_support(mask, points):
    if mask is None: return False
    h,w = mask.shape
    return all(0<=p['x']<=1 and 0<=p['y']<=1 and bool(mask[min(h-1,int(p['y']*h)),min(w-1,int(p['x']*w))]) for p in points)


def draw_floor(frame, mask):
    import cv2
    import numpy as np
    if mask is None: return frame
    binary=cv2.resize(mask,(frame.shape[1],frame.shape[0]),interpolation=cv2.INTER_NEAREST)
    selected=binary>0
    frame[selected]=(frame[selected]*.82+np.array([0,205,255])*.18).astype('uint8')
    contours,_=cv2.findContours(binary,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(frame,contours,-1,(0,205,255),1)
    return frame


class SceneGuard:
    def __init__(self):
        import cv2
        self.orb=cv2.ORB_create(nfeatures=600)
        self.reference=None
        self.bad=0

    def check(self, frame):
        import cv2
        import numpy as np
        gray=cv2.cvtColor(cv2.resize(frame,(320,180)),cv2.COLOR_BGR2GRAY)
        kp,des=self.orb.detectAndCompute(gray,None)
        if self.reference is None:
            if des is not None and len(kp)>=15: self.reference=(kp,des)
            return 'stable' if self.reference else 'uncertain'
        if des is None or len(kp)<10: return 'uncertain'
        old,old_des=self.reference
        pairs=cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(old_des,des,k=2)
        good=[a for pair in pairs if len(pair)==2 for a,b in [pair] if a.distance<.7*b.distance]
        if len(good)<10: return 'uncertain'
        a=np.float32([old[m.queryIdx].pt for m in good]);b=np.float32([kp[m.trainIdx].pt for m in good])
        transform,inliers=cv2.estimateAffinePartial2D(a,b,method=cv2.RANSAC,ransacReprojThreshold=2)
        if transform is None or int(inliers.sum())<10: return 'uncertain'
        corners=np.float32([[0,0],[319,0],[319,179],[0,179]]).reshape(1,-1,2)
        shift=np.linalg.norm(cv2.transform(corners,transform)-corners,axis=2).max()
        return 'moved' if shift>4 else 'stable'


def floor_loop(state, model_path, stop):
    import os
    os.environ['HF_HUB_OFFLINE']='1'
    import cv2
    import torch
    from transformers import SegformerImageProcessor, SegformerForSemanticSegmentation
    processor=SegformerImageProcessor.from_pretrained(model_path,local_files_only=True)
    model=SegformerForSemanticSegmentation.from_pretrained(model_path,local_files_only=True,use_safetensors=True).eval().cuda()
    if model.config.id2label.get(3)!='floor' or model.config.id2label.get(0)!='wall':
        raise ValueError('Expected ADE20K floor/wall labels')
    states = state if isinstance(state, list) else [state]
    contexts = {s.camera_id: dict(guard=SceneGuard(), identity=None, last=0, previous=None, uncertain=0, moved=False) for s in states}
    index = 0
    while not stop.wait(.5 / len(states)):
        state = states[index]
        index = (index + 1) % len(states)
        context = contexts[state.camera_id]
        guard, identity, last, previous, uncertain, moved = (context[k] for k in ('guard','identity','last','previous','uncertain','moved'))
        with state.lock:
            frame,at,config=state.frame,state.frame_at,state.config
            key=(state.capture_id,state.version)
            boxes=[d['box'] for d in state.detections] if time.monotonic()-state.detections_at<.75 else []
        if not config or config.get('floorMode')!='auto' or frame is None or time.monotonic()-at>2: continue
        if key!=identity:
            guard=SceneGuard();previous=None;last=0;uncertain=0;moved=False;identity=key
            context.update(guard=guard, previous=None, last=0, uncertain=0, moved=False, identity=key)
        check=guard.check(frame)
        moved=moved or check=='moved'
        uncertain=uncertain+1 if check=='uncertain' else 0
        context.update(uncertain=uncertain, moved=moved)
        if moved or uncertain>=3:
            with state.lock:
                if key==(state.capture_id,state.version):
                    state.floor_mask=None;state.floor_status='camera-moved' if moved else 'uncertain'
            previous=None
            context["previous"] = None
            continue
        if check!='stable': continue
        if time.monotonic()-last<5: continue
        inputs=processor(images=cv2.cvtColor(frame,cv2.COLOR_BGR2RGB),return_tensors='pt').to('cuda')
        with state.gpu_lock,torch.inference_mode():
            logits=model(**inputs).logits
            probs=torch.nn.functional.interpolate(logits,size=(90,160),mode='bilinear',align_corners=False).softmax(1)
            conf,labels=probs.max(1)
            labels=labels[0].cpu().numpy();conf=conf[0].cpu().numpy()
        mask=merge_floor(labels,conf,previous,config['beds'],boxes)
        last=time.monotonic()
        context["last"] = last
        # Never publish a result for a replaced camera/configuration or stale frame.
        with state.lock:
            if key!=(state.capture_id,state.version) or last-at>2: continue
            state.floor_mask=mask;state.floor_at=last
            state.floor_status='ready' if mask.any() else 'uncertain'
            previous=mask
            context["previous"] = mask
