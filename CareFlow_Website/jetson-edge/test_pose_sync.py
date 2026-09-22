import copy
import unittest
import numpy as np
import cv2
from detection_overlay import align_people, draw_people, visible_point, current_detections, synchronized_preview
from service import State
from rules import Temporal

class PoseSyncTests(unittest.TestCase):
    def test_joints_follow_pixels_not_velocity_prediction(self):
        rng=np.random.default_rng(22)
        reference=rng.integers(0,256,(180,320,3),dtype=np.uint8)
        frame=cv2.warpAffine(reference,np.float32([[1,0,8],[0,1,4]]),(320,180))
        points=[[.3+(i%4)*.06,.25+(i//4)*.08,.95] for i in range(17)]
        detections=[dict(box=[.2,.15,.7,.85],points=points,track=1)]
        original=copy.deepcopy(detections)
        result=align_people(reference,frame,detections,10,10.1)
        visible=[(a,b) for a,b in zip(points,result[0]['points']) if b[2]>.45]
        self.assertGreaterEqual(len(visible),12)
        for a,b in visible:
            self.assertAlmostEqual(b[0]-a[0],8/320,delta=.006)
            self.assertAlmostEqual(b[1]-a[1],4/180,delta=.008)
        self.assertEqual(detections,original)

    def test_old_future_missing_and_wrong_size_frames_hide_joints(self):
        frame=np.zeros((180,320,3),dtype=np.uint8)
        for reference,at in ((frame,9),(frame,11),(None,10.1),(frame[:90],10.1)):
            self.assertEqual(align_people(reference,frame,[{'box':[0,0,1,1]}],10,at),[])

    def test_occlusion_does_not_keep_old_joints(self):
        rng=np.random.default_rng(3)
        source=rng.integers(0,256,(180,320,3),dtype=np.uint8)
        blank=np.zeros_like(source)
        d=[dict(box=[.1,.1,.9,.9],points=[[.5,.5,.99] for _ in range(17)])]
        result=align_people(source,blank,d,10,10.1)
        self.assertTrue(not result or all(p[2]==0 for p in result[0]['points']))

    def test_invalid_joints_are_not_drawn_at_image_corners(self):
        box=[.2,.2,.8,.8]
        for point in ([0,0,.99],[float('nan'),.5,.9],[.5,.5,.1],[.99,.99,.9]):
            self.assertFalse(visible_point(point,box))
        frame=np.zeros((180,320,3),dtype=np.uint8)
        draw_people(frame,[dict(box=box,points=[[0,0,.99]]*17)],10,10)
        self.assertEqual(int(frame.sum()),0)

    def test_preview_cache_is_shared_and_never_changes_model_input(self):
        state=State()
        frame=np.zeros((180,320,3),dtype=np.uint8)
        state.pose_frame=frame
        state.pose_identity=(state.capture_id,state.version)
        state.detections_at=10
        state.detections=[dict(box=[.1,.1,.9,.9],keypoints=[[.5,.5,.95] for _ in range(17)])]
        before=copy.deepcopy(state.detections)
        a=synchronized_preview(state,frame,10)
        b=synchronized_preview(state,frame,10)
        self.assertIs(a,b)
        self.assertGreater(int(a.sum()),0)
        self.assertEqual(int(frame.sum()),0)
        self.assertEqual(state.detections,before)
        self.assertEqual(len(state.events),0)
        state.version+=1
        c=synchronized_preview(state,frame,10)
        self.assertEqual(int(c.sum()),0)

    def test_display_failure_falls_back_to_raw_frame(self):
        from unittest.mock import patch
        state=State();frame=np.zeros((90,160,3),dtype=np.uint8)
        with patch('detection_overlay.align_people',side_effect=RuntimeError('display only')):
            output=synchronized_preview(state,frame,10)
        self.assertTrue(state.overlay_error)
        np.testing.assert_array_equal(output,frame)
        self.assertEqual(state.events,State().events)

    def test_opt_in_jpeg_is_aligned_and_legacy_jpeg_remains_raw(self):
        import http.client, threading, time
        from service import make_server
        state=State();frame=np.zeros((180,320,3),dtype=np.uint8)
        state.frame=state.pose_frame=frame
        state.frame_at=state.detections_at=state.jpeg_at=time.monotonic()
        state.pose_identity=(state.capture_id,state.version)
        state.detections=[dict(box=[.1,.1,.9,.9],keypoints=[[.5,.5,.95] for _ in range(17)])]
        state.jpeg=cv2.imencode('.jpg',frame)[1].tobytes()
        server=make_server(state,'x'*43,{'https://test.example'},port=0)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            for path,expected in [('/frame',False),('/frame-overlay',True)]:
                c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=3)
                c.request('GET',path,headers={'Origin':'https://test.example','Authorization':'Bearer '+'x'*43})
                r=c.getresponse();raw=r.read();c.close()
                self.assertEqual(r.status,200)
                result=cv2.imdecode(np.frombuffer(raw,dtype=np.uint8),cv2.IMREAD_COLOR)
                self.assertEqual(int(result.sum())>0,expected)
            self.assertEqual(int(state.frame.sum()),0)
            self.assertEqual(len(state.events),0)
        finally:
            server.shutdown();server.server_close();thread.join()

if __name__=='__main__':unittest.main()
