import test from 'node:test';
import assert from 'node:assert/strict';
import {patientRoster} from '../app/fall-demo/patient-sprites.mjs';
test('13 fictional patients have distinct identities across room sizes',()=>{
 const people=[6,4,2,1].flatMap(patientRoster);assert.equal(people.length,13);assert.equal(new Set(people.map(p=>p.face)).size,13);
});
test('each simulated room groups one gender and preserves identities',()=>{
 for(const count of [6,4,2,1]){const people=patientRoster(count);assert.equal(new Set(people.map(p=>p.gender)).size,1);assert.deepEqual(patientRoster(count),people);assert.deepEqual(people.map(p=>p.bed),Array.from({length:count},(_,i)=>i+1));}
});
