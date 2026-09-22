"""Compare the display adapter with the device's native YOLO renderer."""
import copy
import unittest
import numpy as np
from ultralytics.utils.plotting import Annotator
from detection_overlay import draw_people

class NativePoseStyleTests(unittest.TestCase):
    def test_pixel_output_matches_native_yolo_with_missing_joints(self):
        width,height=640,480
        xy=[(320,70),(307,60),(333,60),(292,72),(348,72),
            (270,120),(370,120),(240,200),(400,200),(220,280),(420,280),
            (285,270),(355,270),(280,350),(360,350),(275,440),(365,440)]
        pixels=np.array([[x,y,.95] for x,y in xy],dtype=np.float32)
        pixels[3]=[0,0,0]  # Occluded face joint must not create a corner line.
        points=[[float(x/width),float(y/height),float(c)] for x,y,c in pixels]
        detection={'box':[.2,.02,.8,.98],'points':points}
        original=copy.deepcopy(detection)
        frame=np.zeros((height,width,3),dtype=np.uint8)
        expected=Annotator(frame.copy(),pil=False)
        expected.kpts(pixels,shape=(height,width),radius=5,conf_thres=.45)
        actual=draw_people(frame.copy(),[detection],10,10)
        np.testing.assert_array_equal(actual,expected.result())
        self.assertEqual(original,detection)
        # Arms and legs must visibly differ from the green bed outline.
        self.assertEqual(actual[200,240].tolist(),[255,128,0])
        self.assertEqual(actual[350,280].tolist(),[51,153,255])
        self.assertEqual(int(actual[:10,:10].sum()),0)

if __name__=='__main__':unittest.main()
