"""Bed-only sustained alerts and optional furniture exclusions; no GPU required."""
import copy
import time
import tempfile
import unittest
from pathlib import Path
from test_edge import person, rectangle
import test_edge as fixtures
from rules import FALL_HOLD_SECONDS, observe
from service import State


def configuration(state, **changes):
    body = dict(bootId=state.boot, captureId=state.capture_id, configVersion=state.version,
                roomId='101', width=640, height=360, floorMode='outside_beds', floor=[], floorRegions=[],
                beds=[dict(id='1', points=rectangle(.05,.1,.55,.3))], safeZones=[])
    body.update(changes)
    return body


class BedExteriorTests(unittest.TestCase):
    def setUp(self):
        self.state = State(require_model_fusion=True)
        self.state.frame_at = time.monotonic()
        self.state.size = (640,360)
        self.assertEqual(self.state.configure(configuration(self.state))[0],200)

    def analyze(self, people, at=None, age=0):
        at = time.monotonic() if at is None else at
        self.state.analyze(people, self.state.config, at, now=at+age)

    def hold(self, people, start=None):
        start=time.monotonic() if start is None else start
        for i in range(6):self.analyze(people,start+i*.5)

    def test_supine_and_prone_require_two_and_a_half_seconds(self):
        # Reversing left/right limbs and omitting face points must not require a supine label.
        for prone in (False, True):
            self.setUp()
            p=person()
            if prone:
                for a,b in ((5,6),(11,12),(13,14),(15,16)):
                    p['points'][a],p['points'][b]=p['points'][b],p['points'][a]
            start=time.monotonic()
            for i in range(5):
                self.analyze([p],start+i*.5)
                self.assertEqual(len(self.state.events),0)
            self.analyze([p],start+2.5)
            self.assertEqual(len(self.state.events),1)
            self.assertEqual(self.state.events[0]['detectionPolicy'],'floor-posture-held')
            self.assertNotIn('evidence',self.state.events[0])

    def test_bed_standing_occlusion_and_multiple_people_do_not_alert(self):
        hidden=person()
        for i in (13,14):hidden['points'][i][2]=0
        for people in ([person(shift=-.5)], [person(True)], [hidden], [person(),person()], []):
            self.analyze(people)
            self.assertEqual(len(self.state.events),0)

    def test_body_on_boundary_does_not_alert(self):
        p=person();p['points'][5][1]=.42
        self.analyze([p]);self.assertEqual(len(self.state.events),0)

    def test_stale_frame_and_stale_configuration_cannot_emit(self):
        self.analyze([person()],age=4)
        self.state.analyze([person()],dict(self.state.config,configVersion=999),time.monotonic())
        self.assertEqual(len(self.state.events),0)

    def test_duplicate_suppression_and_confirmed_recovery_rearm(self):
        start=time.monotonic()
        for i in range(6):self.analyze([person()],start+i*.5)
        self.assertEqual(len(self.state.events),1)
        self.state.events[0]['acknowledged']=True
        self.analyze([person()],start+2.5)
        self.assertEqual(len(self.state.events),1)
        for i in range(6,13):self.analyze([person(True)],start+i*.5)
        self.hold([person()],start+6.5)
        self.assertEqual(len(self.state.events),2)
        self.assertNotEqual(self.state.events[0]['id'],self.state.events[1]['id'])

    def test_chair_and_caregiver_bed_exclude_occupant_but_not_person_outside(self):
        for kind in ('chair','caregiver_bed'):
            self.setUp()
            zone=dict(id='furniture-1',kind=kind,points=rectangle(.05,.65,.55,.25))
            self.assertEqual(self.state.configure(configuration(self.state,safeZones=[zone]))[0],200)
            self.analyze([person()]);self.assertEqual(len(self.state.events),0)
            self.hold([person(shift=-.2)])
            self.assertEqual(len(self.state.events),1)

    def test_caregiver_in_excluded_zone_does_not_hide_separate_fall(self):
        zone=dict(id='care',kind='caregiver_bed',points=rectangle(.05,.65,.55,.25))
        self.assertEqual(self.state.configure(configuration(self.state,safeZones=[zone]))[0],200)
        caregiver=person();caregiver['track']=2
        self.hold([caregiver,person(shift=-.2)])
        self.assertEqual(len(self.state.events),1)

    def test_visible_body_part_in_exclusion_prevents_alert(self):
        zone=dict(id='chair',kind='chair',points=rectangle(.03,.65,.15,.3))
        self.assertEqual(self.state.configure(configuration(self.state,safeZones=[zone]))[0],200)
        self.analyze([person()]);self.assertEqual(len(self.state.events),0)

    def test_wrist_over_bed_does_not_hide_torso_fall(self):
        p=person()
        p['points'][9]=[.2,.2,.95];p['points'][10]=[.25,.2,.95]
        self.hold([p])
        self.assertEqual(len(self.state.events),1)

    def test_strong_reclining_torso_also_respects_exclusions(self):
        p=person();p.update(personFallback=True,teamLabel='lying_in_bed',teamLyingConfidence=.97)
        for i in (13,14,15,16):p['points'][i]=[0,0,0]
        self.hold([p]);self.assertEqual(len(self.state.events),1)
        zone=dict(id='care',kind='caregiver_bed',points=rectangle(.05,.65,.55,.25))
        self.assertEqual(self.state.configure(configuration(self.state,safeZones=[zone]))[0],200)
        self.hold([p]);self.assertEqual(len(self.state.events),1)

    def test_exclusion_input_validation_and_copy_isolation(self):
        zone=dict(id='chair',kind='chair',points=rectangle(.65,.1,.2,.2))
        for zones in (None,{},[zone]*13,[zone,zone],[dict(zone,kind='floor')],[dict(zone,id='<script>')],[dict(zone,points=[])],[dict(zone,points=rectangle(.9,.9,.5,.5))]):
            self.assertEqual(self.state.configure(configuration(self.state,safeZones=zones))[0],400)
        body=configuration(self.state,safeZones=[zone]);self.assertEqual(self.state.configure(body)[0],200)
        body['safeZones'][0]['points'][0]['x']=.9
        self.assertEqual(self.state.config['safeZones'][0]['points'][0]['x'],.65)

    def test_empty_floor_is_explicit_and_beds_remain_required(self):
        for patch in (dict(beds=[]),dict(floor=rectangle(0,0,1,1)),dict(floorRegions=[rectangle(0,0,1,1)]),dict(floorMode='other')):
            self.assertEqual(self.state.configure(configuration(self.state,**patch))[0],400)

    def test_saved_mode_and_exclusions_restore_for_same_camera(self):
        with tempfile.TemporaryDirectory() as folder:
            self.state.zones_path=str(Path(folder)/'zones.json');self.state.camera_signature='camera'
            zone=dict(id='chair',kind='chair',points=rectangle(.65,.1,.2,.2))
            self.assertEqual(self.state.configure(configuration(self.state,safeZones=[zone]))[0],200)
            restored=State(zones_path=self.state.zones_path);restored.camera_signature='camera';restored.size=(640,360);restored.frame_at=time.monotonic()
            restored.restore_saved()
            self.assertEqual(restored.config['floorMode'],'outside_beds')
            self.assertEqual(restored.config['safeZones'],[zone])
            self.assertEqual(len(restored.events),0)


class BedExteriorApiTests(unittest.TestCase):
    setUp=fixtures.ApiTests.setUp
    tearDown=fixtures.ApiTests.tearDown
    call=fixtures.ApiTests.call

    def test_authenticated_config_to_held_event_and_ack(self):
        body=configuration(self.state,safeZones=[dict(id='chair',kind='chair',points=rectangle(.7,.05,.2,.2))])
        self.assertEqual(self.call('PUT','/config',body,token='wrong')[0],401)
        self.assertEqual(self.call('PUT','/config',body,origin='https://evil.example')[0],403)
        self.assertIsNone(self.state.config)
        self.assertEqual(self.call('PUT','/config',body)[0],200)
        now=time.monotonic()
        for i in range(6):self.state.analyze([person()],self.state.config,now+i*.5,now=now+i*.5)
        code,status=self.call('GET','/status');self.assertEqual(code,200)
        event=status['events'][0];self.assertEqual(event['detectionPolicy'],'floor-posture-held')
        self.assertEqual(self.call('POST','/ack',dict(id=event['id'],bootId=self.state.boot))[0],200)
        self.assertTrue(self.call('GET','/status')[1]['events'][0]['acknowledged'])
