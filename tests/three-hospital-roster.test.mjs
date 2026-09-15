import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePatients,sampleStaff} from '../app/sample-roster.mjs';
import {threeHospitalPlan,demoHospitals} from '../app/three-hospital-roster.mjs';
test('three hospitals preserve 30 patients and produce 18 nurses / 9 doctors without copying login accounts',()=>{
 const p=threeHospitalPlan(samplePatients,[...sampleStaff,{id:'login',role:'간호사',auth_subject:'secret-uid',hospital_domain_id:demoHospitals[0].id}]);
 assert.equal(p.patients.length,30);assert.equal(p.staff.length,27);
 assert.deepEqual(p.patients.map(x=>x.id).sort(),samplePatients.map(x=>x.id).sort());
 for(const h of demoHospitals){assert.equal(p.patients.filter(x=>x.hospital_domain_id===h.id).length,10);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='간호사').length,6);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='의사').length,3);}
 assert.ok(p.staff.every(x=>!x.auth_subject));assert.equal(new Set(p.staff.map(x=>x.id)).size,27);
 assert.deepEqual(p.staff,threeHospitalPlan(samplePatients,sampleStaff).staff);
 for(const original of samplePatients){const updated=p.patients.find(x=>x.id===original.id);const {hospital_domain_id,...before}=original;const {hospital_domain_id:_,...after}=updated;assert.deepEqual(after,before);}
});
test('unexpected live rows and incomplete base roster stop planning',()=>{
 assert.throws(()=>threeHospitalPlan(samplePatients.slice(1),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients.map((p,i)=>i===0?{...p,data_origin:'LIVE'}:p),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients,sampleStaff.slice(1)));
});
