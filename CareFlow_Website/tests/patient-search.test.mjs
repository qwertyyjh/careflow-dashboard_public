import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPatients} from '../app/patient-search.mjs';
import {displayText} from '../app/display-text.mjs';
const patients = [
 {id:'a',display_name:'SAMPLE 김민수',patient_code:'SAMPLE P-001',ward:'SAMPLE 1병동',room:'SAMPLE 101',bed:'SAMPLE 1'},
 {id:'b',display_name:'이영희',patient_code:'P-002',ward:'1병동',room:'101',bed:'2'},
 {id:'c',display_name:'김민정',patient_code:'P-003',ward:'2병동',room:'1010',bed:'1'},
];
const ids=query=>searchPatients(patients,query).map(p=>p.id);
test('finds room with optional suffix, spaces and full-width numbers without adjacent room leakage',()=>{
 for(const query of ['101','101호','101호실',' 101 호 ','１０１'])assert.deepEqual(ids(query),['a','b']);
});
test('finds partial Korean names and room plus name',()=>{
 assert.deepEqual(ids('김민'),['a','c']);assert.deepEqual(ids('101 김민'),['a']);assert.deepEqual(ids(' p-002 '),['b']);
});
test('empty query restores authorized input only; no matches are empty',()=>{
 assert.equal(searchPatients(patients,''),patients);assert.deepEqual(ids('없는환자'),[]);assert.deepEqual(searchPatients([], '101'),[]);
 const before=JSON.stringify(patients);ids('101');assert.equal(JSON.stringify(patients),before);
});
test('presentation removes legacy markers and leaves record identity and React values untouched',()=>{
 assert.equal(displayText('SAMPLE / MOCKUP 병실'), '병실');
 assert.equal(displayText('김O영 (SAMPLE) · 침대 1'),'김O영 · 침대 1');
 assert.equal(displayText('SAMPLE MOCKUP 실시간 집계'),'실시간 집계');
 const node={type:'span',props:{}};assert.equal(displayText(node),node);assert.equal(displayText(0),0);
 assert.equal(displayText('SAMPLE-P-001'),'P-001');
 assert.equal(displayText('SAMPLE_CareFlow_자료.xlsx'),'CareFlow_자료.xlsx');
 assert.equal(displayText('sample@example.com'),'sample@example.com');
});
