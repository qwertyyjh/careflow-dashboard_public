import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePatients,sampleStaff} from '../app/sample-roster.mjs';
import {threeHospitalPlan,demoHospitals} from '../app/three-hospital-roster.mjs';
test('single virtual hospital keeps 16 patients and four staff per clinical role',()=>{
 const p=threeHospitalPlan(samplePatients,[...sampleStaff,{id:'login',role:'간호사',auth_subject:'secret-uid',hospital_domain_id:demoHospitals[0].id}]);
 assert.equal(p.patients.length,16);assert.equal(p.staff.length,12);
 assert.deepEqual(p.patients.map(x=>x.id).sort(),samplePatients.map(x=>x.id).sort());
 for(const h of demoHospitals){assert.equal(p.patients.filter(x=>x.hospital_domain_id===h.id).length,16);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='간호사').length,4);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='간호조무사').length,4);assert.equal(p.staff.filter(x=>x.hospital_domain_id===h.id&&x.role==='의사').length,4);}
 assert.ok(p.staff.every(x=>!x.auth_subject));assert.equal(new Set(p.staff.map(x=>x.id)).size,12);
 assert.deepEqual(p.staff,threeHospitalPlan(samplePatients,sampleStaff).staff);
 for(const original of samplePatients){const updated=p.patients.find(x=>x.id===original.id);const {hospital_domain_id,...before}=original;const {hospital_domain_id:_,hospital_name:__,...after}=updated;assert.deepEqual(after,before);}
});
test('unexpected live rows and incomplete base roster stop planning',()=>{
 assert.throws(()=>threeHospitalPlan(samplePatients.slice(1),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients.map((p,i)=>i===0?{...p,data_origin:'LIVE'}:p),sampleStaff));
 assert.throws(()=>threeHospitalPlan(samplePatients,sampleStaff.slice(1)));
});
