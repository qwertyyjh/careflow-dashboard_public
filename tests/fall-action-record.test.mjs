import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('fall action recording requires hospital staff and stores bounded action fields',async()=>{
  const source=await readFile(new URL('../careflow-backend/src/fall-events.js',import.meta.url),'utf8');
  assert.match(source,/outcomes=new Set\(\['CONFIRMED','FALSE_ALARM','RESOLVED'\]\)/);
  assert.match(source,/note\.length<2\|\|note\.length>1000/);
  assert.match(source,/const staff=await actor\(db,req\)/);
  assert.match(source,/WHERE id=\$1 AND hospital_domain_id=\$5/);
  assert.match(source,/handled_by=\$3,processed_at=now\(\),handling_note=\$4/);
});

test('tablet alert UI records a human-confirmed outcome and note',async()=>{
  const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
  assert.match(source,/현장 조치 기록/);
  assert.match(source,/영상 판정만으로 확정하지 말고 현장에서 환자 상태를 확인/);
  assert.match(source,/\/api\/alarms\/\$\{encodeURIComponent\(id\)\}\/action/);
});
