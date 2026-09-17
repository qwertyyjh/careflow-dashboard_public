import test from 'node:test';
import assert from 'node:assert/strict';
import {transition} from '../scripts/deployment-harness.mjs';
const target={projectId:'site-test',versionId:'new-version',commitSha:'a'.repeat(40),archiveSha256:'b'.repeat(64)};
const event={type:'begin-rollback',target:{...target,versionId:'old-version'},proof:{approvalReference:'User explicitly approved rollback',reason:'Published site regression observed',backupPath:'verified-backup.json'}};
test('rollback is explicit and only follows a resolved successful deployment',()=>{for(const phase of ['published','verified'])assert.equal(transition({phase,target,attempts:1},event).phase,'starting');});
test('rollback cannot bypass an uncertain, pending or blocked deployment',()=>{for(const phase of ['starting','pending','blocked'])assert.throws(()=>transition({phase,target,attempts:1},event));});
test('rollback rejects missing permission and cross-site targets',()=>{const p={phase:'published',target,attempts:1};assert.throws(()=>transition(p,{...event,proof:{}}));assert.throws(()=>transition(p,{...event,target:{...event.target,projectId:'other'}}));assert.throws(()=>transition(p,{...event,target}));});
