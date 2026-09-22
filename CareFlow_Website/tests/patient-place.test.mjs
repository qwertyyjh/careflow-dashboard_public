import test from 'node:test';
import assert from 'node:assert/strict';
import {patientPlace,placeKey} from '../app/fall-demo/patient-place.mjs';
const p={id:'p1',display_name:'김O영 환자',data_origin:'SAMPLE'};
test('explicit place assignment displays patient once without legacy display markers',()=>{
 assert.equal(patientPlace([p],{[placeKey('cam','101','1')]:'p1'},'cam','101','1'),'101호 · 김O영 환자 자리 · 침대 1');
});
test('another camera or bed never inherits assignment',()=>{
 const a={[placeKey('cam','101','1')]:'p1'};
 for(const [c,b] of [['other','1'],['cam','2']]) assert.match(patientPlace([p],a,c,'101',b),/환자 미배정/);
});
test('deleted, unavailable or ambiguous patients are not labelled',()=>{
 const a={[placeKey('cam','101','1')]:'p1'};
 for(const roster of [[],[{...p,deleted_at:'2026-09-17'}],[p,p]]) assert.match(patientPlace(roster,a,'cam','101','1'),/환자 미배정/);
});
