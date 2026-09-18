"""Local Jetson desktop editor. Key stays on device; uses the same checked API as the website."""
import argparse
import json
import re
import time
import urllib.request
from pathlib import Path
import cv2
import numpy as np


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--token-file',required=True)
    p.add_argument('--origin',default='https://careflow-dashboard2-web-482750088123.asia-northeast3.run.app')
    p.add_argument('--room',default='101')
    p.add_argument('--camera-id', help='다중 카메라 설정 파일의 id')
    p.add_argument('--beds',type=int,choices=[1,2,4,6],default=1)
    a=p.parse_args()
    if a.camera_id and not re.fullmatch(r"[A-Za-z0-9_-]{1,16}", a.camera_id): p.error("카메라 ID를 확인하세요")
    prefix = "/cameras/" + a.camera_id if a.camera_id else ""
    key=Path(a.token_file).read_text().strip()
    def call(path,body=None):
        data=None if body is None else json.dumps(body).encode()
        req=urllib.request.Request('http://127.0.0.1:8765'+prefix+path,data=data,method='GET' if data is None else 'PUT',headers={'Origin':a.origin,'Authorization':'Bearer '+key,'Content-Type':'application/json'})
        with urllib.request.urlopen(req,timeout=3) as r: raw=r.read()
        return raw if path=='/frame' else json.loads(raw)
    s=call('/status');room=s.get('config',{}).get('roomId',a.room) if s.get('config') else a.room
    count=len(s['config']['beds']) if s.get('config') else a.beds
    beds={};floor=[];points=[];target='1';message='1-6: bed | F: floor | S: save | L: reload | Q: quit'
    def reload_draft():
        nonlocal s,beds,floor,points
        s=call('/status');cfg=s.get('config') or {}
        beds={str(b['id']):b['points'] for b in cfg.get('beds',[])};floor=cfg.get('floor',[]);points=[]
    reload_draft()
    w,h=s['width'],s['height']
    if not w or not h: raise RuntimeError('Camera not ready')
    def click(event,x,y,_flags,_param):
        nonlocal points,floor,message
        if event!=cv2.EVENT_LBUTTONDOWN or x<0 or y<0 or x>=w or y>=h:return
        points.append(dict(x=x/w,y=y/h))
        if len(points)==4:
            if target=='floor':floor=points[:]
            else:beds[target]=points[:]
            points=[];message='Four corners set. Press S to save to Jetson.'
    title='CareFlow - Jetson bed zones' + (' - ' + a.camera_id if a.camera_id else '')
    cv2.namedWindow(title,cv2.WINDOW_AUTOSIZE);cv2.setMouseCallback(title,click)
    try:
        while True:
            try:
                frame=cv2.imdecode(np.frombuffer(call('/frame'),np.uint8),cv2.IMREAD_COLOR)
                frame=cv2.resize(frame,(w,h))
                for label,poly in list(beds.items())+[('floor',floor)]:
                    if len(poly)==4:
                        pts=np.array([[int(v['x']*w),int(v['y']*h)] for v in poly],dtype=np.int32)
                        color=(0,220,90) if label!='floor' else (0,210,255)
                        cv2.polylines(frame,[pts],True,color,2);cv2.putText(frame,label,tuple(pts[0]),cv2.FONT_HERSHEY_SIMPLEX,.6,color,2)
                for v in points:cv2.circle(frame,(int(v['x']*w),int(v['y']*h)),5,(0,210,255),-1)
                canvas=np.zeros((h+100,w,3),dtype=np.uint8);canvas[:h]=frame
                cv2.putText(canvas,'Room '+room+' | target: '+target+' | corners '+str(len(points))+'/4',(8,h+22),cv2.FONT_HERSHEY_SIMPLEX,.5,(255,255,255),1)
                cv2.putText(canvas,'1-6 bed / F floor / S save / L reload / Q quit',(8,h+48),cv2.FONT_HERSHEY_SIMPLEX,.48,(255,255,255),1)
                cv2.putText(canvas,message[:85],(8,h+78),cv2.FONT_HERSHEY_SIMPLEX,.43,(0,210,255),1)
                cv2.imshow(title,canvas)
            except Exception:message='Camera/API unavailable. Reconnect, then press L.';time.sleep(.3)
            k=cv2.waitKey(60)&0xff
            if k in (ord('q'),27) or cv2.getWindowProperty(title,cv2.WND_PROP_VISIBLE)<1:break
            if k in map(ord,'123456') and int(chr(k))<=count:target=chr(k);points=[]
            if k==ord('f'):target='floor';points=[]
            if k==ord('l'):
                try:reload_draft();message='Loaded Jetson saved zones.'
                except Exception:message='Reload failed.'
            if k==ord('s'):
                if len(beds)!=count or len(floor)!=4:message='Set all beds and four floor corners first.';continue
                try:
                    body=dict(bootId=s['bootId'],captureId=s['captureId'],configVersion=s['configVersion'],roomId=room,width=w,height=h,beds=[dict(id=i,points=v) for i,v in beds.items()],floor=floor)
                    s=call('/config',body);message='SAVED to Jetson. Website uses these zones.'
                except urllib.error.HTTPError as e:
                    message='Conflict: press L, then edit again.' if e.code==409 else 'Save rejected: check corners and service.'
                except Exception:message='Save failed; previous zones kept.'
    finally:cv2.destroyAllWindows()


if __name__=='__main__':main()
