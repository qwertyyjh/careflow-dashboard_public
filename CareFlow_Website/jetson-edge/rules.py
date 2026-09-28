"""Side-view demonstration rules. No clinical accuracy claim. No model dependency."""
import math

FALL_HOLD_SECONDS = 3.0
RECOVERY_HOLD_SECONDS = 3.0


def valid_polygon(poly):
    if not isinstance(poly, list) or len(poly) != 4:
        return False
    if any(not isinstance(p, dict) or any(type(p.get(k)) not in (int, float) or
           not math.isfinite(p[k]) or not 0 <= p[k] <= 1 for k in ('x', 'y')) for p in poly):
        return False
    cross = []
    area = 0
    for i, a in enumerate(poly):
        b, c = poly[(i + 1) % 4], poly[(i + 2) % 4]
        cross.append((b['x']-a['x'])*(c['y']-b['y'])-(b['y']-a['y'])*(c['x']-b['x']))
        area += a['x']*b['y']-b['x']*a['y']
    return abs(area)/2 >= .01 and (all(c > .0001 for c in cross) or all(c < -.0001 for c in cross))


def distance(p, poly):
    result = 2
    for i, a in enumerate(poly):
        b = poly[(i+1) % len(poly)]
        dx, dy = b['x']-a['x'], b['y']-a['y']
        t = max(0, min(1, ((p['x']-a['x'])*dx+(p['y']-a['y'])*dy)/(dx*dx+dy*dy)))
        result = min(result, math.hypot(p['x']-a['x']-t*dx, p['y']-a['y']-t*dy))
    return result


def inside(p, poly):
    if distance(p, poly) < 1e-8:
        return True
    yes = False
    for i, a in enumerate(poly):
        b = poly[(i+1) % len(poly)]
        if (a['y'] > p['y']) != (b['y'] > p['y']) and p['x'] < (b['x']-a['x'])*(p['y']-a['y'])/(b['y']-a['y'])+a['x']:
            yes = not yes
    return yes


def overlap(a, b):
    """Separating-axis test for validated convex polygons, including touching edges."""
    for poly in (a, b):
        for i, p in enumerate(poly):
            q = poly[(i+1) % len(poly)]
            nx, ny = -(q['y']-p['y']), q['x']-p['x']
            left = [v['x']*nx+v['y']*ny for v in a]
            right = [v['x']*nx+v['y']*ny for v in b]
            if max(left) < min(right) or max(right) < min(left): return False
    return True


def supported_by_regions(points, regions):
    """Accept a reclining body whose visible joints are mostly on the floor.

    A floor polygon is an image-space support cue, so a keypoint on its edge
    or hidden by the body must not erase otherwise consistent floor evidence.
    The torso center still has to be inside the saved floor region and at least
    three of the four side-view joints must be supported. This is only used
    after the horizontal/straight posture checks and never overrides bed
    overlap exclusions.
    """
    if not points or not regions:
        return False
    flags = [any(inside(point, region) for region in regions) for point in points]
    if all(flags):
        return True
    if len(points) != 4 or sum(flags) < 3:
        return False
    torso = dict(x=(points[0]['x'] + points[1]['x']) / 2,
                 y=(points[0]['y'] + points[1]['y']) / 2)
    return any(inside(torso, region) for region in regions)


def classify(points, beds, floor, width, height, extra_floors=(), floor_support=None):
    """COCO 17 normalized keypoints [x,y,confidence]; ambiguous/occluded => unknown."""
    if len(points) != 17:
        return 'unknown'
    results = []
    for ids in ((5, 11, 13, 15), (6, 12, 14, 16)):
        values = [points[i] for i in ids]
        if any(len(p) < 3 or not all(math.isfinite(float(v)) for v in p[:3]) or p[2] < .35 or not (0 <= p[0] <= 1 and 0 <= p[1] <= 1) for p in values):
            continue
        norm = [dict(x=p[0], y=p[1]) for p in values]
        s, h, k, a = [(p[0]*width, p[1]*height) for p in values]
        d = lambda p, q: math.hypot(p[0]-q[0], p[1]-q[1])
        if d(s, h) < height*.05 or d(h, a) < height*.08:
            results.append('unknown'); continue
        straight = d(h, a)/max(.0001, d(h, k)+d(k, a)) > .8
        upright = h[1] > s[1] and abs(s[1]-h[1]) > 1.5*abs(s[0]-h[0])
        if upright and a[1] > h[1] and abs(h[1]-a[1]) > 1.5*abs(h[0]-a[0]) and straight:
            results.append('normal'); continue
        if any(all(inside(p, bed) for p in norm) for bed in beds):
            results.append('normal'); continue
        # Never infer floor support when any visible body part overlaps a bed.
        if any(inside(p, bed) or distance(p, bed) < .025 for bed in beds for p in norm):
            results.append('unknown'); continue
        horizontal = abs(s[0]-h[0]) > 1.5*abs(s[1]-h[1]) and abs(h[0]-a[0]) > 1.5*abs(h[1]-a[1])
        supported = (floor_support(norm) if floor_support is not None else
                     supported_by_regions(norm, [floor, *extra_floors]))
        results.append('lying' if horizontal and straight and supported else 'unknown')
    return results[0] if results and all(r == results[0] for r in results) else 'unknown'


class Temporal:
    def __init__(self, max_gap=.75):
        self.last = self.since = self.recovery = self.track = None
        self.latched = False
        self.max_gap = max(.75, float(max_gap))

    def update(self, observation, track, now):
        if self.last is not None and (now <= self.last or now-self.last > self.max_gap) or track != self.track:
            self.since = self.recovery = None
        self.last, self.track = now, track
        if observation == 'unknown':
            self.since = self.recovery = None
        elif observation in ('normal', 'clear'):
            self.since = None
            if self.recovery is None: self.recovery = now
            if now-self.recovery >= RECOVERY_HOLD_SECONDS: self.latched = False
        elif observation == 'lying':
            self.recovery = None
            if not self.latched:
                if self.since is None: self.since = now
                if now-self.since >= FALL_HOLD_SECONDS:
                    self.latched = True
                    return True
        return False


def upper_body_floor(person, config):
    """Visible face, shoulders and elbows: a partial-view suspicion, not diagnosis.

    Never invent hidden hips or pass zeros into the trained full-body classifier.
    Two-dimensional zone membership is only an image-space support cue.
    """
    if config.get('floorMode') not in ('manual', 'outside_beds'): return 'unknown'
    pts = person.get('points', [])
    if len(pts) != 17: return 'unknown'
    # A clipped/occluded person may expose only one shoulder. If the independent
    # person box is wide, low in frame, and outside every protected polygon,
    # use that observable posture as a floor cue. The 3-second Temporal gate
    # still applies; no optical-flow/display-only points enter this rule.
    box = person.get('box')
    torso_points = [pts[i] for i in (5, 6, 11, 12)
                    if len(pts[i]) >= 3 and all(math.isfinite(v) for v in pts[i][:3])
                    and pts[i][2] >= .25 and 0 < pts[i][0] < 1 and 0 < pts[i][1] < 1]
    beds = [b['points'] for b in config['beds']] + [z['points'] for z in config.get('safeZones', [])]
    if (len(torso_points) >= 1 and isinstance(box, (list, tuple)) and len(box) == 4 and
            all(math.isfinite(v) for v in box) and
            box[2]-box[0] >= (box[3]-box[1])*1.2 and box[3] >= .6):
        center = dict(x=(box[0]+box[2])/2, y=(box[1]+box[3])/2)
        if not any(inside(center, zone) or distance(center, zone) < .025 for zone in beds):
            return 'lying'
    visible = [pts[i] for i in (0,5,6,7,8)]
    required = [visible[0], visible[1], visible[2]]
    elbows = [p for p in visible[3:] if len(p)>=3 and all(math.isfinite(v) for v in p[:3]) and p[2]>=.65 and 0<p[0]<1 and 0<p[1]<1]
    if (any(len(p)<3 or not all(math.isfinite(v) for v in p[:3]) or p[2]<.65 or not (0<p[0]<1 and 0<p[1]<1) for p in required)
            or not elbows): return 'unknown'
    visible = [*required, *elbows]
    floor = config.get('floorRegions') or ([config['floor']] if config.get('floorMode') == 'manual' else [])
    points = [dict(x=p[0],y=p[1]) for p in visible]
    torso = dict(x=(points[1]['x'] + points[2]['x']) / 2,
                 y=(points[1]['y'] + points[2]['y']) / 2)
    if config.get('floorMode') == 'manual':
        if sum(any(inside(p, f) for f in floor) for p in points) < 4: return 'unknown'
        if not any(inside(torso, f) for f in floor): return 'unknown'
    if any(inside(p,b) or distance(p,b)<.025 for p in points for b in beds): return 'unknown'
    head,left,right=required
    sx,sy=(left[0]+right[0])/2,(left[1]+right[1])/2
    dx,dy=abs(head[0]-sx)*config['width'],abs(head[1]-sy)*config['height']
    if dx <= 1.5*dy or math.hypot(dx,dy)<config['height']*.04: return 'unknown'
    # Elbows must extend away from the face along the reclined upper-body axis.
    elbow = elbows[0]
    ex,ey=elbow[0],elbow[1]
    dot=((sx-head[0])*config['width'])*((ex-sx)*config['width'])+((sy-head[1])*config['height'])*((ey-sy)*config['height'])
    return 'lying' if dot > 0 else 'unknown'


def floor_reclining(person, config, pose_only=False):
    """A trained lying posture plus visible reclined torso in manual floor zones.

    Bed membership is determined by saved geometry, not the classifier label's
    training-location suffix. Bent knees do not imply a seated torso.
    """
    lying_confidence = (person.get('poseConfidence', 0) if person.get('poseLabel') in
                        ('supine_in_bed', 'left_side_in_bed', 'right_side_in_bed') else 0) if pose_only else person.get('teamLyingConfidence', person.get('teamConfidence', 0))
    minimum_confidence = .6 if pose_only and config.get('floorMode') == 'outside_beds' else .8
    if config.get('floorMode') not in ('manual', 'outside_beds') or (not pose_only and not str(person.get('teamLabel', '')).startswith('lying_')) or lying_confidence < minimum_confidence:
        return 'unknown'
    pts = person['points']
    if len(pts) != 17: return 'unknown'
    torso = [pts[i] for i in (5, 6, 11, 12)]
    if any(len(p) < 3 or not all(math.isfinite(v) for v in p[:3]) or p[2] < .6 or not (0 < p[0] < 1 and 0 < p[1] < 1) for p in torso): return 'unknown'
    norm = [dict(x=p[0], y=p[1]) for p in torso]
    beds = [b['points'] for b in config['beds']] + [z['points'] for z in config.get('safeZones', [])]
    floors = config.get('floorRegions') or [config['floor']]
    if any(sum(inside(p,b) or distance(p,b)<.025 for p in norm) >= 2 for b in beds): return 'unknown'
    if config.get('floorMode') != 'outside_beds' and not supported_by_regions(norm, floors): return 'unknown'
    sx,sy=[sum(p[i] for p in torso[:2])/2 for i in (0,1)]
    hx,hy=[sum(p[i] for p in torso[2:])/2 for i in (0,1)]
    dx,dy=abs(sx-hx)*config['width'],abs(sy-hy)*config['height']
    # Camera-facing reclining projects vertically too. Require stronger trained
    # lying evidence when the side-view horizontal cue is absent.
    # A camera facing the feet projects a floor-lying torso vertically.
    # The trained lying class supplies posture evidence in this perspective.
    orientation_supported = dx > 1.2*dy or (pose_only and lying_confidence >= .6) or lying_confidence >= .95
    return 'lying' if orientation_supported and math.hypot(dx,dy) > config['height']*.07 else 'unknown'


def upright_recovery(person, config, pose_only=False):
    """Recovery evidence only: trained standing plus visible upright torso.

    Hidden knees/ankles must not permanently latch an already reported event.
    This does not classify a fall or treat an unknown/empty frame as normal.
    """
    if pose_only:
        standing = person.get('poseLabel') == 'standing_out_of_bed' and person.get('poseConfidence', 0) >= .8
    else:
        standing = person.get('teamLabel') == 'standing_out_of_bed' and person.get('teamConfidence', 0) >= .8
    if not standing:
        return False
    pts = person.get('points', [])
    if len(pts) != 17:
        return False
    torso = [pts[i] for i in (5, 6, 11, 12)]
    if any(len(q) < 3 or not all(math.isfinite(v) for v in q[:3]) or q[2] < .5 or not all(0 <= v <= 1 for v in q[:2]) for q in torso):
        return False
    sx, sy = [(torso[0][i]+torso[1][i])/2 for i in (0, 1)]
    hx, hy = [(torso[2][i]+torso[3][i])/2 for i in (0, 1)]
    dx, dy = abs(hx-sx)*config['width'], (hy-sy)*config['height']
    return dy > config['height']*.07 and dy > 1.5*dx


def observe(people, config, floor_support=None, require_model_fusion=False):
    if config.get('floorMode') == 'disabled':
        return {b['id']: ('unknown', None) for b in config['beds']}
    beds = [r['points'] for r in config['beds']] + [z['points'] for z in config.get('safeZones', [])]
    if not beds: return {}
    outside_only = config.get('floorMode') == 'outside_beds'
    # Full-body geometry is independent of face orientation (supine/prone).
    if outside_only: floor_support = lambda points: True
    owners = {r['id']: [] for r in config['beds']}
    ambiguous = False
    for person in people:
        pts = person['points']
        # A caregiver fully inside a furniture zone must not occupy the
        # patient's event slot and hide a separate person lying outside it.
        if outside_only and len(pts) == 17:
            torso = [pts[i] for i in (5, 6, 11, 12)]
            if all(len(p) >= 3 and all(math.isfinite(v) for v in p[:3]) and p[2] >= .6 and
                   all(0 <= v <= 1 for v in p[:2]) for p in torso) and any(
                all(inside(dict(x=p[0], y=p[1]), zone['points']) for p in torso)
                for zone in config.get('safeZones', [])
            ): continue
        hips = [pts[i] for i in (11, 12) if len(pts) == 17 and len(pts[i]) >= 3 and pts[i][2] >= .35]
        partial = upper_body_floor(person, config) == 'lying'
        if not hips and partial:
            hips = [pts[i] for i in (5, 6, 11, 12)
                    if len(pts[i]) >= 3 and all(math.isfinite(v) for v in pts[i][:3])
                    and pts[i][2] >= .25 and 0 <= pts[i][0] <= 1 and 0 <= pts[i][1] <= 1]
        if not hips or person.get('track') is None:
            ambiguous = True; continue
        center = dict(x=sum(p[0] for p in hips)/len(hips), y=sum(p[1] for p in hips)/len(hips))
        if not all(math.isfinite(v) and 0 <= v <= 1 for v in center.values()):
            ambiguous = True; continue
        distances = sorted((0 if inside(center, r['points']) else distance(center, r['points']), r['id']) for r in config['beds'])
        if len(distances) > 1 and distances[1][0]-distances[0][0] <= .025:
            ambiguous = True; continue
        owners[distances[0][1]].append(person)
    result = {}
    for region, occupants in owners.items():
        if ambiguous or len(occupants) != 1:
            result[region] = ('unknown', None)
        else:
            p = occupants[0]
            observation = classify(p['points'], beds, config['floor'], config['width'], config['height'], config.get('floorRegions', [])[1:], floor_support)
            if outside_only:
                # A floor-facing camera projects a lying body vertically, so
                # full-body geometry can call it upright. Check the trained
                # lying posture outside protected zones before that result.
                reclining = floor_reclining(p, config, pose_only=not require_model_fusion)
                if reclining == 'lying': observation = reclining
                elif observation == 'unknown':
                    observation = 'normal' if upright_recovery(p, config, pose_only=not require_model_fusion) else upper_body_floor(p, config)
                if observation == 'lying' and sum(
                    len(point) >= 3 and point[2] >= .35 and
                    (inside(dict(x=point[0], y=point[1]), bed) or
                     distance(dict(x=point[0], y=point[1]), bed) < .025)
                    # Hands and feet often overlap nearby furniture while the
                    # person's torso is on the floor. Only core torso contact
                    # may suppress an outside-bed fall.
                    for index in (5,6,11,12) if len(p['points']) > index
                    for point in [p['points'][index]] for bed in beds
                ) >= 2: observation = 'unknown'
            elif require_model_fusion:
                # Import here to avoid a module cycle: model_fusion reuses inside().
                from model_fusion import fuse_observation
                if p.get('personFallback'):
                    # The fallback path still has the saved bed/floor geometry
                    # and the team posture label.  A person lying in bed is a
                    # normal recovery state, not an unknown floor posture.  If
                    # this is left as unknown, Temporal.latched stays set after
                    # the first floor event and a later fall can never fire.
                    in_bed_recovery = (
                        observation == 'normal' and
                        p.get('teamLabel') in {
                            'lying_in_bed', 'lying_left_in_bed',
                            'lying_right_in_bed', 'sitting_in_bed',
                            'standing_out_of_bed',
                        } and p.get('teamConfidence', 0) >= .8
                    )
                    observation = 'normal' if in_bed_recovery or upright_recovery(p, config) else floor_reclining(p, config)
                    if observation == 'unknown' and not any(len(p['points'][i]) >= 3 and p['points'][i][2] >= .35 for i in (11,12)):
                        observation = upper_body_floor(p, config)
                else:
                    observation = fuse_observation(observation, p.get('teamLabel'), p.get('poseLabel'), p.get('detectLabel'))
            result[region] = (observation, p['track'])
    return result
