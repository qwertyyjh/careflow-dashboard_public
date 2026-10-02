import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {createFallRouter} from '../careflow-backend/src/fall-demo.js';
const express=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('express');
const id='8e8e420d-2658-45e8-af9a-e8060cf75df0';
const sha=b=>createHash('sha256').update(b).digest('hex');

test('derived recording requires matching original and intact output; missing variants stay absent',async()=>{
  const root=await mkdtemp(tmpdir()+'/careflow-variant-');
  try{
    await mkdir(root+'/src');await mkdir(root+'/private-media');
    const original=Buffer.from('original'),derived=Buffer.from('GIF89a-derived');
    await writeFile(root+'/src/variant.mjs',await readFile(new URL('../careflow-backend/src/media-variants.js',import.meta.url)));
    await writeFile(root+'/private-media/manifest.json',JSON.stringify({[id]:{gif:{originalSha256:sha(original),sha256:sha(derived)}}}));
    await writeFile(root+`/private-media/${id}.gif`,derived);
    const api=await import(pathToFileURL(root+'/src/variant.mjs'));
    assert.deepEqual(await api.skeletonMedia(id,'gif',original),derived);
    assert.equal(await api.skeletonMedia(id,'gif',Buffer.from('changed original')),null);
    assert.equal(await api.skeletonMedia(id,'mp4',original),null);
    assert.equal(api.hasSkeleton('unknown','gif'),false);
    await writeFile(root+`/private-media/${id}.gif`,'corrupt');
    await assert.rejects(api.skeletonMedia(id,'gif',original),/integrity/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('HTTP media variants keep authentication and hospital scope; original reads never change',async()=>{
  const original=Buffer.from('GIF89a-original'),calls=[];
  const pool={async query(sql,args){calls.push({sql,args});
    if(sql.includes('current_database'))return {rows:[{name:'careflow'}]};
    if(sql.includes('to_regclass'))return {rows:[{active:true}]};
    if(sql.includes('information_schema'))return {rows:[{ready:true}]};
    if(sql.includes(' AS media FROM')){assert.deepEqual(args,[id,false,'hospital-a']);assert.match(sql,/hospital_domain_id=\$3/);return {rows:[],rowCount:0};}
    throw Error('Unexpected SQL');
  }};
  const app=express();app.use(createFallRouter({pool,
    requireIdentity(req,res,next){if(!req.headers.authorization)return res.sendStatus(401);req.identity={uid:'member'};req.access={isAdmin:false,hospitalId:'hospital-a'};next();},
    auth:{getUser:async()=>({disabled:false,emailVerified:true})},env:{FALL_DEMO_ENABLED:'true'}}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/events/${id}/media/gif`;
  try{
    assert.equal((await fetch(url+'?variant=skeleton')).status,401);
    assert.equal((await fetch(url+'?variant=skeleton',{headers:{Authorization:'Bearer test'}})).status,404);
    assert.equal((await fetch(url+'?variant=arbitrary',{headers:{Authorization:'Bearer test'}})).status,400);
    pool.query=async(sql,args)=>sql.includes('current_database')?{rows:[{name:'careflow'}]}:sql.includes('to_regclass')?{rows:[{active:true}]}:sql.includes('information_schema')?{rows:[{ready:true}]}:{rows:[{media:original}],rowCount:1};
    const response=await fetch(url,{headers:{Authorization:'Bearer test'}});
    assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),original);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.ok(calls.every(c=>!/^UPDATE|^INSERT|^DELETE/.test(c.sql)));
  }finally{await new Promise(resolve=>server.close(resolve));}
});
