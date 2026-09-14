import unittest
import numpy as np
from auto_floor import merge_floor, mask_support, SceneGuard
from rules import classify
from test_edge import person, rectangle

class AutoFloorTests(unittest.TestCase):
    def test_wall_bed_and_unknown_are_not_floor(self):
        labels=np.zeros((90,160),np.int32);labels[45:]=3
        labels[60:70,20:30]=19
        confidence=np.ones(labels.shape);confidence[70:,140:]=.3
        bed={'points':rectangle(.45,.5,.2,.4)}
        mask=merge_floor(labels,confidence,None,[bed])
        self.assertFalse(mask_support(mask,[{'x':.1,'y':.1}]))
        self.assertFalse(mask_support(mask,[{'x':.5,'y':.7}]))
        self.assertFalse(mask_support(mask,[{'x':.95,'y':.9}]))
        self.assertFalse(mask[65,25])
        self.assertTrue(mask_support(mask,[{'x':.1,'y':.8}]))

    def test_occlusion_retains_only_seen_floor_without_shrinking(self):
        labels=np.zeros((90,160),np.int32);labels[50:]=3
        conf=np.ones(labels.shape);mask=merge_floor(labels,conf,None,[])
        labels[30:80,20:80]=12
        for _ in range(5): mask=merge_floor(labels,conf,mask,[])
        self.assertTrue(mask[70,40]);self.assertFalse(mask[40,40])
        labels[60:80,30:50]=0
        mask=merge_floor(labels,conf,mask,[],[[0,0,1,1]])
        self.assertFalse(mask[70,40])

    def test_no_manual_fallback_when_automatic_floor_unknown(self):
        self.assertEqual(classify(person()['points'],[rectangle(.05,.1,.55,.3)],rectangle(.01,.45,.98,.54),640,360,floor_support=lambda _:False),'unknown')

    def test_camera_motion_invalidates(self):
        import cv2
        rng=np.random.default_rng(2)
        frame=rng.integers(0,256,(360,640,3),dtype=np.uint8)
        guard=SceneGuard()
        self.assertEqual(guard.check(frame),'stable')
        self.assertEqual(guard.check(frame.copy()),'stable')
        shifted=cv2.warpAffine(frame,np.float32([[1,0,24],[0,1,0]]),(640,360))
        self.assertEqual(guard.check(shifted),'moved')

if __name__=='__main__': unittest.main()
