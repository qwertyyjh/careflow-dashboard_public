import unittest,copy
from rules import floor_reclining
from test_edge import person,rectangle
class RecliningTests(unittest.TestCase):
 def test_bent_legs_need_lying_torso_and_floor(self):
  p=person();p.update(teamLabel='lying_in_bed',teamConfidence=.95)
  for i in (13,14):p['points'][i][1]=.6
  c=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54),width=640,height=360)
  self.assertEqual(floor_reclining(p,c),'lying')
  for label in ('sitting_in_bed','standing_out_of_bed'):
   q=copy.deepcopy(p);q['teamLabel']=label;self.assertEqual(floor_reclining(q,c),'unknown')
  q=person(True);q.update(teamLabel='lying_in_bed',teamConfidence=.95);self.assertEqual(floor_reclining(q,c),'unknown')
  q=copy.deepcopy(p);q['points'][5][2]=.3;self.assertEqual(floor_reclining(q,c),'unknown')
  q=copy.deepcopy(p);q['teamConfidence']=.5;self.assertEqual(floor_reclining(q,c),'unknown')
  self.assertEqual(floor_reclining(p,dict(c,floorMode='disabled')),'unknown')
  self.assertEqual(floor_reclining(p,dict(c,floor=rectangle(.8,.8,.1,.1))),'unknown')
  self.assertEqual(floor_reclining(p,dict(c,beds=[dict(id='1',points=c['floor'])])),'unknown')
 def test_upright_fallback_rearms_after_three_seconds(self):
  from rules import observe,Temporal
  c=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54),width=640,height=360)
  p=person(True);p.update(personFallback=True,teamLabel='standing_out_of_bed',teamConfidence=.95)
  self.assertEqual(observe([p],c,require_model_fusion=True)['1'][0],'normal')
  t=Temporal()
  for i in range(8):t.update('lying',1,i*.5)
  self.assertTrue(t.latched)
  for i in range(8,16):t.update(observe([p],c,require_model_fusion=True)['1'][0],1,i*.5)
  self.assertFalse(t.latched)
  self.assertEqual(sum(t.update('lying',1,i*.5) for i in range(16,24)),1)

 def test_split_lying_probabilities(self):
  p=person();p.update(teamLabel='lying_right_out_of_bed',teamConfidence=.66,teamLyingConfidence=.97)
  c=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54),width=640,height=360)
  self.assertEqual(floor_reclining(p,c),'lying')
  p['teamLyingConfidence']=.7
  self.assertEqual(floor_reclining(p,c),'unknown')
  p.update(teamLabel='sitting_in_bed',teamLyingConfidence=.95)
  self.assertEqual(floor_reclining(p,c),'unknown')
 def test_upper_torso_without_legs(self):
  p=person();p.update(teamLabel='lying_in_bed',teamConfidence=.7,teamLyingConfidence=.95)
  for i in (13,14,15,16):p['points'][i]=[0,0,0]
  c=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54),width=640,height=360)
  self.assertEqual(floor_reclining(p,c),'lying')
  p['points'][11]=[0,0,0]
  self.assertEqual(floor_reclining(p,c),'unknown')

 def test_camera_facing_reclining_requires_strong_lying_evidence(self):
  import json
  from pathlib import Path
  from rules import Temporal
  x=json.loads((Path(__file__).parent/'fixtures'/'camera-facing-reclining.json').read_text())
  p=dict(points=x['points'],teamLabel='lying_right_out_of_bed',teamConfidence=.58,teamLyingConfidence=.9999)
  self.assertEqual(floor_reclining(p,x['config']),'lying')
  t=Temporal()
  self.assertFalse(any(t.update('lying',1,i*.5) for i in range(5)))
  self.assertFalse(t.update('lying',1,2.5))
  self.assertTrue(t.update('lying',1,3.0))
  p['teamLyingConfidence']=.8
  self.assertEqual(floor_reclining(p,x['config']),'unknown')
  p.update(teamLabel='sitting_in_bed',teamLyingConfidence=.9999)
  self.assertEqual(floor_reclining(p,x['config']),'unknown')
