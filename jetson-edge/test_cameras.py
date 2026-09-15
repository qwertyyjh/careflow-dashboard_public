import copy
import http.client
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from cameras import camera_definitions, LatestFrames
from service import State, make_server
from test_edge import rectangle, person


class CameraTests(unittest.TestCase):
    def test_definitions(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'cameras.json'
            entries=[dict(id=f'cam-{i}',label=f'카메라 {i}',device=f'/dev/video{i*2}',zones=f'{d}/zones-{i}.json') for i in range(3)]
            p.write_text(json.dumps(entries));self.assertEqual(len(camera_definitions(p)),3)
            for field in ('id','device','zones'):
                bad=copy.deepcopy(entries);bad[1][field]=bad[0][field];p.write_text(json.dumps(bad))
                with self.assertRaises(ValueError):camera_definitions(p)
            p.write_text(json.dumps(entries+[entries[0]]))
            with self.assertRaises(ValueError):camera_definitions(p)

    def test_scheduler_fairness_stale_and_reconnect(self):
        states=[State(camera_id=f'cam-{i}') for i in range(3)]
        for state in states:state.frame=object();state.frame_at=10
        scheduler=LatestFrames(states)
        self.assertEqual([scheduler.next(10).camera_id for _ in range(3)],['cam-0','cam-1','cam-2'])
        self.assertIsNone(scheduler.next(10))
        states[0].frame_at=11;states[2].frame_at=11
        self.assertEqual([scheduler.next(11).camera_id for _ in range(2)],['cam-0','cam-2'])
        states[1].capture_id='reconnected';states[1].frame_at=11
        self.assertIs(scheduler.next(11),states[1])
        states[1].frame_at=12
        self.assertIsNone(scheduler.next(14))

    def test_three_cameras_same_track_independent_events(self):
        states=[State(camera_id=f'cam-{i}',camera_label=f'카메라 {i}') for i in range(3)]
        for state in states:
            state.size=(640,360);state.frame_at=time.monotonic()
            code,_=state.configure(dict(bootId=state.boot,captureId=state.capture_id,configVersion=0,roomId='101',width=640,height=360,beds=[dict(id='1',points=rectangle(.05,.1,.55,.3))],floor=rectangle(.01,.45,.98,.54)))
            self.assertEqual(code,200)
        for n in range(8):
            for state in states:state.analyze([person()],state.config,n*.5,now=n*.5)
        self.assertEqual([len(s.events) for s in states],[1,1,1])
        self.assertEqual(len({s.events[0]['id'] for s in states}),3)
        self.assertEqual([s.events[0]['cameraId'] for s in states],['cam-0','cam-1','cam-2'])

    def test_http_camera_isolation_auth_and_ack(self):
        states={key:State(camera_id=key) for key in ('a','b','c')}
        for state in states.values():state.events.append(dict(id='same-id',acknowledged=False))
        server=make_server(states['a'],'x'*43,{'https://test.example'},port=0,cameras=states)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        def req(path,method='GET',body=None,authenticated=True):
            conn=http.client.HTTPConnection('127.0.0.1',server.server_port)
            headers={'Origin':'https://test.example','Content-Type':'application/json'}
            if authenticated:headers['Authorization']='Bearer '+'x'*43
            conn.request(method,path,json.dumps(body) if body else None,headers)
            result=conn.getresponse();data=json.loads(result.read());conn.close();return result.status,data
        try:
            self.assertEqual(req('/cameras',authenticated=False)[0],401)
            self.assertEqual(len(req('/cameras')[1]['cameras']),3)
            self.assertEqual(req('/status')[0],409)
            self.assertEqual(req('/cameras/missing/status')[0],404)
            self.assertEqual(req('/cameras/b/status')[1]['cameraId'],'b')
            self.assertEqual(req('/cameras/b/ack','POST',dict(id='same-id',bootId=states['a'].boot))[0],409)
            self.assertEqual(req('/cameras/b/ack','POST',dict(id='same-id',bootId=states['b'].boot))[0],200)
            self.assertEqual([s.events[0]['acknowledged'] for s in states.values()],[False,True,False])
        finally:server.shutdown();server.server_close();thread.join()

    def test_models_loaded_once_and_bad_camera_does_not_stop_others(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from service import inference_loop
        from model_fusion import COLAB_LABELS
        states=[State(camera_id=f'cam-{i}') for i in range(3)]
        now=time.monotonic()
        for i,state in enumerate(states):state.frame=i;state.frame_at=now
        calls=[];loads=[]
        class Stop:
            n=0
            def wait(self,_):self.n+=1;return self.n>3
        class Model:
            def __init__(self,path,task):
                self.task=task;self.names=COLAB_LABELS
                self.model=SimpleNamespace(model=[SimpleNamespace(kpt_shape=[17,3])]);loads.append(task)
            def predict(self,frame,**kwargs):
                calls.append((frame,self.task))
                if frame==0:raise ValueError('bad input')
                empty=SimpleNamespace(cpu=lambda:SimpleNamespace(tolist=lambda:[]))
                return [SimpleNamespace(boxes=SimpleNamespace(xyxyn=empty,conf=empty,cls=empty),
                                        keypoints=SimpleNamespace(xyn=empty,conf=None))]
        classifier=SimpleNamespace(engine_name='test.engine',close=lambda:None)
        with patch.dict('sys.modules',{'ultralytics':SimpleNamespace(YOLO=Model)}),patch('model_fusion.TeamPoseClassifier',return_value=classifier) as make:
            inference_loop(states,'pose','detect','classifier',Stop())
        self.assertEqual(loads,['pose','detect']);self.assertEqual(make.call_count,1)
        self.assertIn((1,'detect'),calls);self.assertIn((2,'detect'),calls)
        self.assertEqual(states[0].analysis_at,0)
        self.assertEqual(states[2].detections_at,now)
