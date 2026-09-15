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
