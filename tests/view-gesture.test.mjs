import test from 'node:test';
import assert from 'node:assert/strict';
import {viewAfterDrag} from '../app/fall-demo/view-gesture.mjs';

test('small pointer movement keeps the view for accurate bed corner placement',()=>{
  for(const view of ['ceiling','side','side-reverse']){
    assert.equal(viewAfterDrag(view,4,-3),view);
    assert.equal(viewAfterDrag(view,20,0),view);
    assert.equal(viewAfterDrag(view,NaN,80),view);
  }
});
test('horizontal drags cycle both ways and vertical drags select ceiling or side',()=>{
  assert.equal(viewAfterDrag('ceiling',-80,5),'side-reverse');
  assert.equal(viewAfterDrag('ceiling',80,5),'side');
  assert.equal(viewAfterDrag('side',80,0),'side-reverse');
  assert.equal(viewAfterDrag('side-reverse',-80,0),'side');
  assert.equal(viewAfterDrag('side-reverse',5,-80),'ceiling');
  assert.equal(viewAfterDrag('ceiling',5,80),'side');
  assert.equal(viewAfterDrag('side-reverse',5,80),'side-reverse');
});
