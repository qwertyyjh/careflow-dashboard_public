import copy
import http.client
import json
import socket
import threading
import time
import unittest
import tempfile
from pathlib import Path
from service import State, make_server
from rules import FALL_HOLD_SECONDS, Temporal, classify, observe, valid_polygon, overlap


def rectangle(x, y, w, h):
    return [dict(x=x,y=y),dict(x=x+w,y=y),dict(x=x+w,y=y+h),dict(x=x,y=y+h)]


def person(standing=False, shift=0):
    pts = [[0,0,0] for _ in range(17)]
    values = [[.1,.75],[.25,.75],[.4,.75],[.55,.75]] if not standing else [[.8,.2],[.8,.4],[.8,.6],[.8,.85]]
    for ids in ((5,11,13,15),(6,12,14,16)):
        for i, (x,y) in zip(ids, values): pts[i]=[x,y+shift,.95]
    return dict(track=1, points=pts)


def floor_edge_person():
    """Image-2-like reclining body with one ankle just beyond the zone edge."""
    pts = [[0, 0, 0] for _ in range(17)]
    values = [[.78, .68], [.86, .70], [.93, .73], [.99, .76]]
    for ids in ((5, 11, 13, 15), (6, 12, 14, 16)):
        for i, (x, y) in zip(ids, values): pts[i] = [x, y, .95]
    return dict(track=1, points=pts)


class RulesTests(unittest.TestCase):
    def setUp(self):
        self.bed=rectangle(.05,.1,.55,.3)
        self.floor=rectangle(.01,.45,.98,.54)

    def test_pose_and_support(self):
        self.assertEqual(classify(person()['points'],[self.bed],self.floor,640,360),'lying')
        self.assertEqual(classify(person(True)['points'],[self.bed],self.floor,640,360),'normal')
        self.assertEqual(classify(person(shift=-.5)['points'],[self.bed],self.floor,640,360),'normal')
        self.assertEqual(classify(person()['points'],[self.bed],rectangle(.6,.5,.3,.4),640,360),'unknown')
        hidden=person()['points'];hidden[13][2]=0;hidden[14][2]=0
        self.assertEqual(classify(hidden,[self.bed],self.floor,640,360),'unknown')

    def test_polygon_rejects_crossing_and_nan(self):
        self.assertTrue(valid_polygon(self.bed))
        self.assertFalse(valid_polygon([self.bed[i] for i in (0,2,1,3)]))
        bad=copy.deepcopy(self.bed);bad[0]['x']=float('nan')
        self.assertFalse(valid_polygon(bad))
        self.assertTrue(overlap(rectangle(.4,.1,.2,.8),rectangle(.1,.4,.8,.2)))
        self.assertFalse(overlap(rectangle(.1,.1,.2,.2),rectangle(.6,.6,.2,.2)))

    def test_hold_recovery_and_duplicate_suppression(self):
        rule=Temporal()
        fires=[rule.update('lying',1,n*.5) for n in range(20)]
        self.assertEqual(sum(fires),1);self.assertTrue(fires[5])
        for n in range(20,27): self.assertFalse(rule.update('normal',1,n*.5))
        self.assertEqual(sum(rule.update('lying',1,n*.5) for n in range(27,35)),1)

    def test_unknown_does_not_rearm_but_bed_recovery_does(self):
        rule=Temporal()
        first=[rule.update('lying', 1, n*.5) for n in range(7)]
        self.assertEqual(sum(first), 1)
        for n in range(7, 15): self.assertFalse(rule.update('unknown', 1, n*.5))
        self.assertFalse(rule.update('lying', 1, 7.5))
        for n in range(16, 23): self.assertFalse(rule.update('normal', 1, n*.5))
        fires=[rule.update('lying', 1, n*.5) for n in range(23, 31)]
        self.assertEqual(sum(fires), 1)

    def test_gap_identity_and_unknown_break_evidence(self):
        for reason in ('gap','identity','unknown'):
            rule=Temporal()
            for n in range(5): self.assertFalse(rule.update('lying',1,n*.5))
            if reason=='gap': self.assertFalse(rule.update('lying',1,4))
            if reason=='identity': self.assertFalse(rule.update('lying',2,3))
            if reason=='unknown': self.assertFalse(rule.update('unknown',1,3))

    def test_second_floor_detects_lying_without_marking_bed_or_gap_as_floor(self):
        right=rectangle(.7,.5,.28,.48)
        self.assertEqual(classify(person()['points'],[self.bed],right,640,360),'unknown')
        self.assertEqual(classify(person()['points'],[self.bed],right,640,360,[self.floor]),'lying')
        self.assertEqual(classify(person(shift=-.5)['points'],[self.bed],right,640,360,[self.floor]),'normal')
        narrow=rectangle(.05,.65,.18,.25)
        self.assertEqual(classify(person()['points'],[self.bed],right,640,360,[narrow]),'unknown')

    def test_floor_edge_reclining_body_is_supported_without_turning_bed_lie_into_fall(self):
        right=rectangle(.7,.5,.28,.48)
        self.assertEqual(classify(floor_edge_person()['points'],[self.bed],right,640,360),'lying')
        self.assertEqual(classify(person(shift=-.5)['points'],[self.bed],right,640,360,[self.floor]),'normal')

    def test_model_fusion_accepts_image_two_style_fallback_for_three_seconds(self):
        config=dict(roomId='101',beds=[dict(id='1',points=self.bed)],floor=self.floor,width=640,height=360,floorMode='manual')
        candidate=floor_edge_person()
        candidate.update(personFallback=True,teamLabel='lying_out_of_bed',teamConfidence=.96,
                         teamLyingConfidence=.96,poseLabel='supine_in_bed',detectLabel='supine_in_bed',
                         inSafeZone=False)
        self.assertEqual(observe([candidate],config,require_model_fusion=True)['1'][0],'lying')
        inside_bed=person(shift=-.5)
        inside_bed.update(personFallback=True,teamLabel='lying_in_bed',teamConfidence=.96,
                          teamLyingConfidence=.96,poseLabel='supine_in_bed',detectLabel='supine_in_bed',
                          inSafeZone=True)
        self.assertEqual(observe([inside_bed],config,require_model_fusion=True)['1'][0],'normal')

    def test_fallback_bed_recovery_then_floor_fall_can_fire_again(self):
        config=dict(roomId='101',beds=[dict(id='1',points=self.bed)],floor=self.floor,width=640,height=360,floorMode='manual')
        floor=floor_edge_person()
        floor.update(personFallback=True,teamLabel='lying_out_of_bed',teamConfidence=.96,
                     teamLyingConfidence=.96,poseLabel='supine_in_bed',detectLabel='supine_in_bed',inSafeZone=False)
        bed=person(shift=-.5)
        bed.update(personFallback=True,teamLabel='lying_in_bed',teamConfidence=.96,
                   teamLyingConfidence=.96,poseLabel='supine_in_bed',detectLabel='supine_in_bed',inSafeZone=True)
        self.assertEqual(observe([floor],config,require_model_fusion=True)['1'][0],'lying')
        self.assertEqual(observe([bed],config,require_model_fusion=True)['1'][0],'normal')

        # Bed recovery is followed by a fresh floor timer.  The alert must be
        # emitted on the first sample at the configured three-second boundary.
        rule=Temporal()
        for n in range(5): self.assertFalse(rule.update('lying', 1, n*.5))
        for n in range(6, 13): self.assertFalse(rule.update('normal', 1, n*.5))
        floor_start = 6.5
        self.assertFalse(rule.update('lying', 1, floor_start))
        for n in range(14, 18): self.assertFalse(rule.update('lying', 1, n*.5))
        self.assertFalse(rule.update('lying', 1, floor_start + FALL_HOLD_SECONDS - .01))
        self.assertTrue(rule.update('lying', 1, floor_start + FALL_HOLD_SECONDS + .01))

    def test_fallback_floor_standing_then_floor_lying_emits_a_new_event(self):
        config=dict(roomId='101',beds=[dict(id='1',points=self.bed)],floor=self.floor,width=640,height=360,floorMode='manual')
        floor=floor_edge_person()
        floor.update(personFallback=True,teamLabel='lying_out_of_bed',teamConfidence=.96,
                     teamLyingConfidence=.96,poseLabel='supine_in_bed',detectLabel='supine_in_bed',inSafeZone=False)
        standing=person(True)
        standing.update(personFallback=True,teamLabel='standing_out_of_bed',teamConfidence=.96,
                        teamLyingConfidence=0,poseLabel='standing_out_of_bed',detectLabel='standing_out_of_bed',inSafeZone=False)
        state=State(require_model_fusion=True);state.size=(640,360);state.config=config;state.version=1;state.applied=1;state.rules={'1':Temporal()}
        for n in range(7): state.analyze([floor],config,n*.5,now=n*.5)
        for n in range(7,15): state.analyze([standing],config,n*.5,now=n*.5)
        for n in range(15,22): state.analyze([floor],config,n*.5,now=n*.5)
        self.assertEqual(len(state.events),2)
        self.assertNotEqual(state.events[0]['id'],state.events[1]['id'])

    def test_multiple_people_do_not_merge(self):
        c=dict(beds=[dict(id='1',points=self.bed)],floor=self.floor,width=640,height=360)
        self.assertEqual(observe([person(),person()],c)['1'][0],'unknown')


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.state=State();self.state.frame_at=time.monotonic();self.state.size=(640,360)
        self.server=make_server(self.state,'a'*43,{'https://site.example'},0)
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
        self.config=dict(bootId=self.state.boot,captureId=self.state.capture_id,configVersion=0,roomId='101',width=640,height=360,
                         beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54))

    def tearDown(self): self.server.shutdown();self.server.server_close()

    def call(self,method,path,body=None,origin='https://site.example',token='a'*43):
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        headers={'Origin':origin,'Authorization':'Bearer '+token,'Content-Type':'application/json'}
        conn.request(method,path,json.dumps(body) if body is not None else None,headers)
        response=conn.getresponse();raw=response.read();code=response.status;conn.close()
        return code,json.loads(raw) if raw else None

    def test_auth_and_origin_on_all_routes(self):
        for method,path in [('GET','/status'),('GET','/frame'),('GET','/frame-overlay'),('GET','/stream'),('PUT','/config'),('POST','/ack'),('POST','/rtc/offer'),('POST','/rtc/close')]:
            self.assertEqual(self.call(method,path,{},token='wrong')[0],401)
            self.assertEqual(self.call(method,path,{},origin='https://evil.example')[0],403)
        self.assertEqual(self.call('OPTIONS','/config',origin='https://evil.example')[0],403)
        self.assertEqual(self.call('OPTIONS','/config')[0],204)

    def test_config_conflict_and_capture_change(self):
        code,result=self.call('PUT','/config',self.config);self.assertEqual(code,200)
        self.assertEqual(result['configVersion'],1);self.assertEqual(result['appliedVersion'],0)
        self.assertEqual(self.call('PUT','/config',self.config)[0],409)
        self.config.update(configVersion=1,captureId='old')
        self.assertEqual(self.call('PUT','/config',self.config)[0],409)

    def test_disabled_floor_stops_detection(self):
        self.config.update(floorMode='disabled',floor=[],floorRegions=[])
        code,result=self.call('PUT','/config',self.config)
        self.assertEqual(code,200)
        config=copy.deepcopy(self.state.config)
        start=time.monotonic()
        for i in range(10):self.state.analyze([person()],config,start+i*.5,now=start+i*.5)
        self.assertEqual(len(self.state.events),0)
        self.assertEqual(self.state.results,{'1':'unknown'})
        self.assertEqual(self.state.applied,1)
        self.assertIsNone(self.state.active_floor())
        self.config.update(configVersion=1,floorMode='manual')
        self.assertEqual(self.call('PUT','/config',self.config)[0],400)

    def test_invalid_body_and_stale_video(self):
        self.assertEqual(self.call('PUT','/config',[])[0],400)
        self.config['beds'][0]['points']=rectangle(.9,.9,.5,.5)
        self.assertEqual(self.call('PUT','/config',self.config)[0],400)
        self.assertEqual(self.call('GET','/frame')[0],503)
        self.assertEqual(self.call('GET','/status?token=wrong')[0],400)

    def test_end_to_end_rule_event_ack_and_stale_config(self):
        self.assertEqual(self.call('PUT','/config',self.config)[0],200)
        config=copy.deepcopy(self.state.config)
        start=time.monotonic()
        for n in range(8): self.state.analyze([person()],config,start+n*.5,now=start+n*.5)
        code,s=self.call('GET','/status');self.assertEqual(code,200);self.assertEqual(len(s['events']),1)
        self.assertEqual(s['appliedVersion'],1)
        event=s['events'][0]
        self.assertEqual(self.call('POST','/ack',dict(id=event['id'],bootId=self.state.boot))[0],200)
        self.assertTrue(self.call('GET','/status')[1]['events'][0]['acknowledged'])
        self.state.analysis_at=0;self.assertEqual(self.call('GET','/status')[1]['state'],'unknown')
        self.state.config=None;self.state.analyze([person()],config,start+5,now=start+5)
        self.assertEqual(len(self.state.events),1)

    def test_live_progress_and_stale_detection_are_not_reported_as_current(self):
        self.assertEqual(self.call('PUT','/config',self.config)[0],200)
        start=time.monotonic()
        for n in range(5): self.state.analyze([person()],self.state.config,start+n*.5,now=start+n*.5)
        self.assertEqual(self.state.snapshot()['holdSeconds']['1'],2)
        self.state.analyze([],self.state.config,start+2.1,now=start+2.1)
        self.assertEqual(self.state.snapshot()['holdSeconds'],{})
        self.state.detections=[dict(box=[0,0,1,1],confidence=.9,label='person',track=1)]
        self.state.detections_at=time.monotonic()-2
        self.assertEqual(self.state.snapshot()['detections'],[])

    def test_slow_inference_cannot_fire(self):
        self.assertEqual(self.call('PUT','/config',self.config)[0],200)
        start=time.monotonic()
        for n in range(20): self.state.analyze([person()],self.state.config,start+n*.5,now=start+n*.5+2)
        self.assertEqual(len(self.state.events),0)
        self.assertEqual(self.state.results,{'1':'unknown'})

    def test_authenticated_stream_is_fresh_and_not_cached(self):
        self.state.jpeg=b'\xff\xd8\xff\xd9';self.state.jpeg_at=time.monotonic()
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        conn.request('GET','/stream',headers={'Origin':'https://site.example','Authorization':'Bearer '+'a'*43})
        response=conn.getresponse();self.assertEqual(response.status,200)
        self.assertEqual(response.getheader('Cache-Control'),'no-store')
        packet=json.loads(response.readline());self.assertEqual(packet['captureId'],self.state.capture_id)
        self.assertEqual(packet['jpeg'],'/9j/2Q==');response.close();conn.close()

    def test_zone_file_persists_and_rejects_changed_camera_or_size(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'zones.json';self.state.zones_path=path;self.state.camera_signature='camera-a'
            self.assertEqual(self.call('PUT','/config',self.config)[0],200)
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            for signature,size,expected in [('camera-a',(640,360),True),('camera-b',(640,360),False),('camera-a',(320,180),False)]:
                restored=State(path);restored.camera_signature=signature;restored.size=size;restored.frame_at=time.monotonic();restored.restore_saved()
                self.assertEqual(restored.config is not None,expected)
            path.write_text('[]')
            bad=State(path);bad.camera_signature='camera-a';bad.size=(640,360);bad.frame_at=time.monotonic();bad.restore_saved()
            self.assertIsNone(bad.config)
            path.chmod(0o644)
            restored=State(path);restored.camera_signature='camera-a';restored.size=(640,360);restored.frame_at=time.monotonic();restored.restore_saved()
            self.assertIsNone(restored.config)

    def test_multiple_floor_regions_persist_and_legacy_edits_preserve_them(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.state.zones_path=Path(tmp)/'zones.json';self.state.camera_signature='camera-a'
            second=rectangle(.01,.01,.15,.2)
            config=dict(self.config,floorRegions=[self.config['floor'],second])
            self.assertEqual(self.call('PUT','/config',config)[0],200)
            legacy=dict(self.config,configVersion=1)
            self.assertEqual(self.call('PUT','/config',legacy)[0],200)
            self.assertEqual(self.state.config['floorRegions'][1],second)
            restored=State(self.state.zones_path);restored.camera_signature='camera-a';restored.size=(640,360);restored.frame_at=time.monotonic();restored.restore_saved()
            self.assertEqual(len(restored.config['floorRegions']),2)
            invalid=dict(self.config,configVersion=2,floorRegions=[])
            self.assertEqual(self.call('PUT','/config',invalid)[0],400)

    def test_failed_zone_save_keeps_previous_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.state.zones_path=Path(tmp)
            self.assertEqual(self.call('PUT','/config',self.config)[0],503)
            self.assertEqual(self.state.version,0);self.assertIsNone(self.state.config)

    def test_absolute_deadline_closes_slow_headers(self):
        conn=socket.create_connection(('127.0.0.1',self.server.server_port),timeout=2)
        try:
            conn.sendall(b'GET /status HTTP/1.1\r\nX-Slow: ')
            for _ in range(3):
                time.sleep(1)
                conn.sendall(b'a')
            time.sleep(2.2)
            self.assertEqual(conn.recv(1),b'')
        finally: conn.close()


if __name__=='__main__': unittest.main()
