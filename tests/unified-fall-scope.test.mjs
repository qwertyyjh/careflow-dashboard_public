import test from 'node:test';
import assert from 'node:assert/strict';
import {unifiedFallHandlers,unifiedAlarmAck} from '../careflow-backend/src/fall-events.js';
function pool(){const calls=[];const db={calls,connect:async()=>db,release(){},async query(sql,args){calls.push({sql,args});if(sql.includes('information_schema'))return {rows:[{legacy:false}]};if(sql.includes('UPDATE public.fall_events'))return {rows:[{id:'event',acknowledged_at:'now'}],rowCount:1};return {rows:[],rowCount:0};}};return db;}
const res=()=>({code:200,status(x){this.code=x;return this;},json(x){this.body=x;return this;}});
test('Jetson events without staff_id are listed by verified hospital; admins see all',async()=>{
 for(const access of [{isAdmin:false,hospitalId:'hospital-a'},{isAdmin:true,hospitalId:null}]){
 const db=pool(),r=res();await unifiedFallHandlers(db).list({access},r);assert.equal(r.code,200);
 const select=db.calls.find(x=>x.sql.includes('event_id'));assert.deepEqual(select.args,[access.isAdmin,access.hospitalId]);assert.doesNotMatch(select.sql,/staff_id=/);
 }
});
test('new schema acknowledgment accepts admin without staff assignment and scopes ordinary members',async()=>{
 for(const access of [{isAdmin:false,hospitalId:'hospital-a'},{isAdmin:true,hospitalId:null}]){
 const db=pool(),r=res();await unifiedAlarmAck(db,{access,params:{id:'event'}},r);assert.equal(r.code,200);
 const update=db.calls.find(x=>x.sql.includes('UPDATE public.fall_events'));assert.deepEqual(update.args,['event',access.isAdmin,access.hospitalId]);assert.doesNotMatch(update.sql,/acknowledged_by|notification_status/);
 assert.ok(db.calls.some(x=>x.sql==='COMMIT'));
 }
});
