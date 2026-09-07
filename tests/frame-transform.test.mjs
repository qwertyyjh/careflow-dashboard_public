import test from 'node:test';
import assert from 'node:assert/strict';
import {framePlacement,sourcePoint} from '../app/fall-demo/frame-transform.mjs';
test('full wide and portrait frames retain their edges and inverse coordinates',()=>{
 for(const [width,height] of [[1280,720],[640,360],[720,1280]]){
  const p=framePlacement(width,height);
  for(const [x,y] of [[0,0],[width,height],[width*.95,height*.4]]){
   const back=sourcePoint({x:x*p.scale+p.x,y:y*p.scale+p.y,score:.8},p);
   assert.ok(Math.abs(back.x-x)<1e-8);assert.ok(Math.abs(back.y-y)<1e-8);assert.equal(back.score,.8);
  }
  assert.ok(p.x>=0&&p.y>=0&&p.x+p.width<=640&&p.y+p.height<=640);
 }
 assert.throws(()=>framePlacement(0,360));
});
