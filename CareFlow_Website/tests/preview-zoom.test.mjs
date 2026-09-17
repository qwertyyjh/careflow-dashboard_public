import test from 'node:test';import assert from 'node:assert/strict';
import {initialView,zoomAt,constrainView,imagePoint,canPlaceCorner,wheelScale} from '../app/fall-demo/preview-zoom.mjs';
test('pinch preserves the image point under the moving fingers',()=>{const before={scale:2,x:-100,y:-50},anchor={x:150,y:100},destination={x:170,y:110};const next=zoomAt(before,3,anchor,destination,400,240);assert.deepEqual(imagePoint(anchor,before,400,240),imagePoint(destination,next,400,240));});
test('zoom is limited to 1–5 and panning cannot expose empty space',()=>{assert.deepEqual(constrainView({scale:.1,x:900,y:-900},300,200),initialView());assert.deepEqual(constrainView({scale:9,x:-9000,y:500},300,200),{scale:5,x:-1200,y:0});});
test('tap selects the original unzoomed coordinate',()=>{assert.deepEqual(imagePoint({x:100,y:80},{scale:2,x:-100,y:-40},400,240),{x:.25,y:.25});});
test('pinch, pan and canceled touches never place a bed corner',()=>{assert.equal(canPlaceCorner(0,true),false);assert.equal(canPlaceCorner(0,false,true),false);assert.equal(canPlaceCorner(8,false),false);assert.equal(canPlaceCorner(7,false),true);});
test('wheel up zooms in, down zooms out; line and pixel units agree',()=>{assert.ok(wheelScale(2,-100)>2);assert.ok(wheelScale(2,100)<2);assert.equal(wheelScale(2,2,1),wheelScale(2,32,0));assert.equal(wheelScale(1,10000),1);assert.equal(wheelScale(5,-10000),5);});
