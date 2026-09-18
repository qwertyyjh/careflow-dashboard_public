import test from 'node:test';
import assert from 'node:assert/strict';
import {phoneLink,parsePhonePair} from '../app/fall-demo/phone-links.mjs';
const origin='https://careflow.example';const id='9b6f0632-1b09-4f44-9cab-251d07250897';
test('phone capture URL is reusable and contains no session or account data',()=>{assert.equal(phoneLink(origin),origin+'/?camera=send');});
test('receiver URL keeps pairing ID in fragment and requires same site',()=>{const url=phoneLink(origin,'receive',id);assert.equal(new URL(url).search,'?camera=receive');assert.equal(parsePhonePair(url,origin),id);assert.equal(parsePhonePair(id,origin),id);assert.equal(parsePhonePair(url.replace(origin,'https://attacker.example'),origin),'');});
test('malformed IDs, arbitrary streams, and wrong routes are rejected',()=>{for(const value of ['rtsp://camera/stream',origin+'/?camera=send#pair='+id,origin+'/other?camera=receive#pair='+id,'../'+id,'not-an-id'])assert.equal(parsePhonePair(value,origin),'');});
