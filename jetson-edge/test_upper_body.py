import unittest,copy
from rules import upper_body_floor,observe,Temporal
from test_edge import rectangle
class UpperBodyTests(unittest.TestCase):
 def setUp(self):
  self.c=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.05,.5,.2))],floor=rectangle(.01,.4,.98,.59),width=640,height=360)
  pts=[[0,0,0]for _ in range(17)]
  for i,x,y in [(0,.8,.7),(5,.65,.65),(6,.65,.75),(7,.5,.62),(8,.5,.78)]:pts[i]=[x,y,.95]
  self.p=dict(track=1,points=pts,personFallback=True)
 def test_partial_floor_and_duration(self):
  self.assertEqual(upper_body_floor(self.p,self.c),'lying')
  self.assertEqual(observe([self.p],self.c,require_model_fusion=True)['1'],('lying',1))
  t=Temporal();self.assertEqual(sum(t.update('lying',1,i*.5)for i in range(8)),1)
 def test_low_confidence_offfloor_bed_and_upright(self):
  p=copy.deepcopy(self.p);p['points'][0][2]=.4;self.assertEqual(upper_body_floor(p,self.c),'unknown')
  self.assertEqual(upper_body_floor(self.p,dict(self.c,floorMode='disabled')),'unknown')
  self.assertEqual(upper_body_floor(self.p,dict(self.c,floor=rectangle(.1,.1,.1,.1))),'unknown')
  self.assertEqual(upper_body_floor(self.p,dict(self.c,beds=[dict(id='1',points=self.c['floor'])])),'unknown')
  p=copy.deepcopy(self.p);p['points'][0]=[.65,.5,.95];self.assertEqual(upper_body_floor(p,self.c),'unknown')
 def test_existing_upright_never_uses_partial_override(self):
  p=copy.deepcopy(self.p);p['points'][11]=[.65,.85,.9];p['points'][12]=[.66,.85,.9]
  self.assertEqual(observe([p],self.c,require_model_fusion=True)['1'][0],'unknown')
