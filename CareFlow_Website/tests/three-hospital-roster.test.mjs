import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePatients,sampleStaff} from '../app/sample-roster.mjs';
import {threeHospitalPlan,demoHospitals} from '../app/three-hospital-roster.mjs';
test('the canonical CareFlow hospital keeps all 30 patients and 9 fictional staff without copying login accounts',()=>{
 const p=threeHospitalPlan(samplePatients,[...sampleStaff,{id:'login',role:'간호사',auth_subject:'secret-uid',hospital_domain_id:demoHospitals[0].id}]);
 assert.equal(demoHospitals.length,1);assert.deepEqual(demoHospitals[0],{id:'sample-careflow-20260914',name:'가상 CareFlow 요양병원'});
 assert.equal(p.patients.length,30);assert.equal(p.staff.length,9);
 assert.deepEqual(p.patients.map(x=>x.id).sort(),samplePatients.map(x=>x.id).sort());
 const h=demoHospitals[0];assert.equal(p.patients.filter(x=>x.hospital_domain_id===h.id).length,30);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='간호사').length,6);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='의사').length,3);
 assert.ok(p.staff.every(x=>!x.auth_subject));assert.equal(new Set(p.staff.map(x=>x.id)).size,9);
 assert.deepEqual(p.staff,threeHospitalPlan(samplePatients,sampleStaff).staff);
 for(const original of samplePatients){const updated=p.patients.find(x=>x.id===original.id);const {hospital_domain_id,...before}=original;const {hospital_domain_id:_,...after}=updated;assert.deepEqual(after,before);}
});
test('unexpected live rows and incomplete base roster stop planning',()=>{
 assert.throws(()=>threeHospitalPlan(samplePatients.slice(1),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients.map((p,i)=>i===0?{...p,data_origin:'LIVE'}:p),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients,sampleStaff.slice(1)));
});
