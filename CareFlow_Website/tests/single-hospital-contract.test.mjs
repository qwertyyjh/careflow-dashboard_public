import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('the dashboard exposes only the canonical CareFlow hospital',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/id: "sample-careflow-20260914"/);
 assert.match(source,/name: "가상 CareFlow 요양병원"/);
 assert.doesNotMatch(source,/sample-hospital|가상 늘푸른 요양병원|가상 하늘빛 요양병원|전체 요양병원/);
 assert.doesNotMatch(source,/관리자 병원 조회/);
});

test('the database alignment is guarded and targets only the canonical SAMPLE hospital',async()=>{
 const source=await readFile(new URL('../db/align-canonical-careflow-hospital.sql',import.meta.url),'utf8');
 assert.match(source,/sample_patient_count <> 30/);
 assert.match(source,/conflicting_patient_count <> 0/);
 assert.match(source,/UPDATE public\.patients/);
 assert.match(source,/UPDATE public\.staff/);
 assert.match(source,/sample-careflow-20260914/g);
 assert.match(source,/sample_nurse_count <> 6/);
 assert.match(source,/sample_doctor_count <> 3/);
 assert.match(source,/auth_subject IS NOT NULL/);
 assert.doesNotMatch(source,/\bDELETE\b/);
});
