import http.client,json,threading,unittest
from service import State,make_server
from rtc_video import private_offer,tailnet_ip
from detection_overlay import PoseMotionProjector,current_detections

class RTCBoundary(unittest.TestCase):
    def test_old_or_future_detections_do_not_overlay_current_video(self):
        boxes=[{'box':[0,0,1,1]}]
        self.assertEqual(current_detections(boxes,10,10.3),boxes)
        self.assertEqual(current_detections(boxes,10,10.6),boxes)
        self.assertEqual(current_detections(boxes,10,10.8),[])
        self.assertEqual(current_detections(boxes,11,10),[])
    def test_pose_overlay_projects_motion_between_inference_frames(self):
        projector=PoseMotionProjector()
        first={'track':1,'box':[.1,.1,.3,.8],'points':[[.15,.2,.9]]*17}
        second={'track':1,'box':[.2,.1,.4,.8],'points':[[.25,.2,.9]]*17}
        projector.project([first],10,10)
        current=projector.project([second],10.1,10.1)[0]
        future=projector.project([second],10.1,10.15)[0]
        self.assertGreater(future['box'][0],current['box'][0])
        self.assertGreater(future['points'][0][0],current['points'][0][0])
        self.assertEqual(projector.project([second],10.1,10.9),[])
    def test_only_private_media_addresses(self):
        for value in ['100.104.102.98','fd7a:115c:a1e0::1']:self.assertTrue(tailnet_ip(value))
        for value in ['127.0.0.1','192.168.1.1','8.8.8.8','example.com','100.63.255.255']:self.assertFalse(tailnet_ip(value))
    def test_sdp_does_not_probe_arbitrary_addresses(self):
        sdp=('v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n'
             'a=candidate:1 1 udp 123 8.8.8.8 53 typ host\r\n'
             'a=candidate:2 1 udp 123 100.104.102.98 50000 typ host\r\n'
             'a=end-of-candidates\r\n')
        result=private_offer({'type':'offer','sdp':sdp})
        self.assertNotIn('8.8.8.8',result)
        self.assertIn('100.104.102.98',result)
        for body in [{'type':'answer','sdp':sdp},{'type':'offer','sdp':sdp+'m=audio 9 UDP/TLS/RTP/SAVPF 0\r\n'},{'type':'offer','sdp':'x'*16000}]:
            with self.assertRaises(ValueError):private_offer(body)
    def test_identity_allows_only_registered_user_and_origin(self):
        server=make_server(State(),'a'*43,{'https://site.example'},0,allowed_users={'owner@example.com'})
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            for identity,origin,expected in [('owner@example.com','https://site.example',200),('stranger@example.com','https://site.example',401),('','https://site.example',401),('owner@example.com','https://evil.example',403)]:
                c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=3)
                c.request('GET','/status',headers={'Origin':origin,'Tailscale-User-Login':identity})
                r=c.getresponse();r.read();self.assertEqual(r.status,expected);c.close()
        finally:server.shutdown();server.server_close()

if __name__=='__main__':unittest.main()
