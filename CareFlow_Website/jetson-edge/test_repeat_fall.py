import copy
import unittest
from rules import Temporal, observe, upright_recovery
from service import State
from test_edge import person, rectangle

class RepeatFallTests(unittest.TestCase):
    def setUp(self):
        self.config=dict(floorMode='manual',beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54),width=640,height=360,roomId='101')
    def upright(self):
        p=person(True);p.update(personFallback=True,teamLabel='standing_out_of_bed',teamConfidence=.95)
        for i in (13,14,15,16):p['points'][i]=[0,0,0]
        return p
    def state(self):
        s=State();s.config=self.config;s.rules={'1':Temporal()};return s
    def feed(self,s,people,start,count=8,**kwargs):
        for i in range(count):
            at=start+i*.5;s.analyze(people,self.config,at,now=at,**kwargs)
    def test_occluded_legs_upright_recovery_emits_new_uuid(self):
        s=self.state();self.feed(s,[person()],0)
        self.assertEqual(len(s.events),1)
        s.require_model_fusion=True
        self.assertEqual(observe([self.upright()],self.config,require_model_fusion=True)['1'][0],'normal')
        self.feed(s,[self.upright()],4)
        s.require_model_fusion=False;self.feed(s,[person()],8)
        self.assertEqual(len(s.events),2)
        self.assertNotEqual(s.events[0]['id'],s.events[1]['id'])
        self.assertEqual([e['sequence'] for e in s.events],[1,2])
    def test_clear_scene_then_reentry_rearms_without_refresh(self):
        s=self.state();self.feed(s,[person()],0)
        self.feed(s,[],4,scene_empty=True)
        self.assertEqual(s.results,{'1':'unknown'})
        self.feed(s,[person()],8)
        self.assertEqual(len(s.events),2)
    def test_unknown_occlusion_stale_or_brief_clear_does_not_rearm(self):
        for mode in ('unknown','stale','brief','disabled'):
            s=self.state();self.feed(s,[person()],0)
            if mode=='unknown':self.feed(s,[],4)
            elif mode=='stale':
                for i in range(8):s.analyze([],self.config,4+i*.5,now=6+i*.5,scene_empty=True)
            elif mode=='disabled':
                self.config['floorMode']='disabled';self.feed(s,[],4,scene_empty=True);self.config['floorMode']='manual'
            else:self.feed(s,[],4,count=5,scene_empty=True)
            self.feed(s,[person()],8)
            self.assertEqual(len(s.events),1,mode)
    def test_continuous_lying_and_track_change_do_not_duplicate(self):
        s=self.state();self.feed(s,[person()],0,count=30)
        p=person();p['track']=2;self.feed(s,[p],15,count=12)
        self.assertEqual(len(s.events),1)
    def test_weak_hidden_or_horizontal_torso_not_recovery(self):
        self.assertTrue(upright_recovery(self.upright(),self.config))
        for mode in ('confidence','sitting','lying','hidden','nan'):
            p=self.upright()
            if mode=='confidence':p['teamConfidence']=.79
            elif mode in ('sitting','lying'):p['teamLabel']=mode+'_in_bed'
            elif mode=='hidden':p['points'][11][2]=.1
            else:p['points'][5][0]=float('nan')
            self.assertFalse(upright_recovery(p,self.config),mode)
        p=person();p.update(teamLabel='standing_out_of_bed',teamConfidence=.99)
        self.assertFalse(upright_recovery(p,self.config))
    def test_clear_scene_does_not_generate_an_event(self):
        s=self.state();self.feed(s,[],0,count=30,scene_empty=True)
        self.assertEqual(len(s.events),0)
    def test_gap_during_recovery_requires_new_three_seconds(self):
        r=Temporal()
        for i in range(8):r.update('lying',1,i*.5)
        for i in range(5):r.update('clear',None,4+i*.5)
        r.update('clear',None,8)
        self.assertTrue(r.latched)
        for i in range(1,7):r.update('clear',None,8+i*.5)
        self.assertFalse(r.latched)

if __name__=='__main__':unittest.main()
