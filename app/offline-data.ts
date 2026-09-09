// Local fixture adapter: no endpoint, credentials, network client or fallback.
type Row=Record<string,any>;
const KEY='careflow-review-193-data-v1';
const common={data_origin:'SAMPLE',created_at:'2026-09-09T00:00:00Z',updated_at:'2026-09-09T00:00:00Z'};
function seed():Record<string,Row[]>{return {
patients:[101,102,103].map((n,i)=>({...common,id:`sample-patient-${n}`,patient_code:`SAMPLE-${n}`,display_name:`SAMPLE 환자 ${n}`,birth_date:null,birth_year:null,ward:'SAMPLE 1병동',room:`SAMPLE ${n}`,bed:'1',status:['정상','낙상 의심','오프라인'][i],emergency_note:null,display_order:i+1,deleted_at:null})),
staff:[{...common,id:'sample-staff-1',display_name:'SAMPLE 간호사 A',role:'간호사',active:true,display_order:1},{...common,id:'sample-staff-2',display_name:'SAMPLE 의사 B',role:'의사',active:true,display_order:2}],
alarm_events:[{...common,id:'sample-fall-102',patient_id:'sample-patient-102',alarm_type:'낙상 의심',message:'SAMPLE 카메라 02에서 낙상 의심 상황이 감지되었습니다.',severity:'높음',occurred_at:common.created_at,acknowledged_at:null}],
vital_signs:[],infusion_records:[],medication_orders:[],handoff_notes:[],sample_handoff_drafts:[],sample_handoff_shift_states:[],sample_therapy_schedule_entries:[],sample_billing_records:[],sample_export_files:[],qr_tokens:[],
profiles:[{...common,id:'offline-review-user',username:'admin',display_name:'SAMPLE 검토자',email:'review@example.invalid',role:'admin'}],review_allowlist:[],review_accounts:[{...common,id:'offline-review-user',username:'admin',display_name:'SAMPLE 검토자',email:'review@example.invalid',role:'admin',banned:false,email_confirmed_at:common.created_at,last_sign_in_at:common.created_at,banned_until:null}],review_events:[]};}
function read(){try{const data=JSON.parse(localStorage.getItem(KEY)||'null');if(data&&Array.isArray(data.patients))return {...seed(),...data};}catch{}return seed();}
let tables:Record<string,Row[]>=read();
const listeners=new Set<()=>void>();
const copy=<T,>(x:T):T=>JSON.parse(JSON.stringify(x));
function persist(){localStorage.setItem(KEY,JSON.stringify(tables));setTimeout(()=>listeners.forEach(fn=>fn()),0);}
export function resetReviewData(){tables=seed();persist();}
class Query implements PromiseLike<any>{
private filters:Array<(r:Row)=>boolean>=[];private operation='select';private payload:any;private sorts:Array<[string,boolean]>=[];private max=Infinity;private one=false;private conflict='id';
constructor(private table:string){}
select(_columns?:string){return this;}
eq(k:string,v:any){this.filters.push(r=>r[k]===v);return this;}
neq(k:string,v:any){this.filters.push(r=>r[k]!==v);return this;}
is(k:string,v:any){this.filters.push(r=>v===null?r[k]==null:r[k]===v);return this;}
in(k:string,vs:any[]){this.filters.push(r=>vs.includes(r[k]));return this;}
match(v:Row){for(const[k,x]of Object.entries(v))this.eq(k,x);return this;}
order(k:string,o:any={}){this.sorts.push([k,o.ascending!==false]);return this;}
limit(n:number){this.max=n;return this;}
single(){this.one=true;return this;}
maybeSingle(){this.one=true;return this;}
insert(v:any){this.operation='insert';this.payload=v;return this;}
upsert(v:any,o:any={}){this.operation='upsert';this.payload=v;this.conflict=o.onConflict||'id';return this;}
update(v:any){this.operation='update';this.payload=v;return this;}
delete(){this.operation='delete';return this;}
private run(){try{
if(!Object.hasOwn(tables,this.table))throw new Error('검토본에 정의되지 않은 데이터입니다: '+this.table);
const original=copy(tables[this.table]),rows=tables[this.table];let data=rows.filter(r=>this.filters.every(f=>f(r)));
if(this.operation==='insert'||this.operation==='upsert'){data=(Array.isArray(this.payload)?this.payload:[this.payload]).map(value=>{const keys=this.conflict.split(',');const old=this.operation==='upsert'?rows.find(r=>keys.every(k=>value[k]!==undefined&&r[k]===value[k])):undefined;if(old){Object.assign(old,copy(value));return old;}const now=new Date().toISOString();const row={id:crypto.randomUUID(),created_at:now,updated_at:now,measured_at:now,occurred_at:now,deleted_at:null,revoked_at:null,acknowledged_at:null,active:true,...copy(value)};rows.push(row);return row;});}
else if(this.operation==='update')data.forEach(r=>Object.assign(r,copy(this.payload)));
else if(this.operation==='delete')tables[this.table]=rows.filter(r=>!data.includes(r));
if(this.operation!=='select'){try{persist();}catch{tables[this.table]=original;throw new Error('브라우저 저장 공간이 부족하거나 저장이 차단되었습니다.');}}
data=[...data].sort((a,b)=>{for(const[k,asc]of this.sorts){const c=a[k]===b[k]?0:a[k]>b[k]?1:-1;if(c)return asc?c:-c;}return 0;}).slice(0,this.max);
return {data:copy(this.one?(data[0]??null):data),error:null,count:data.length};
}catch(e){return {data:null,error:{message:e instanceof Error?e.message:String(e)}};}}
then(a:any,b?:any){return Promise.resolve(this.run()).then(a,b);}
}
const blobKey=(b:string,p:string)=>`careflow-review-blob:${b}:${p}`;
export const localData:any={from:(n:string)=>new Query(n),channel:()=>{let cb=()=>{};const ch={on:(_e:any,_f:any,fn:()=>void)=>{cb=fn;return ch;},subscribe:()=>{listeners.add(cb);return ch;},unsubscribe:()=>listeners.delete(cb)};return ch;},removeChannel:(ch:any)=>ch.unsubscribe(),
storage:{from:(bucket:string)=>({
upload:async(path:string,blob:Blob)=>{try{const bytes=new Uint8Array(await blob.arrayBuffer());let raw='';for(const b of bytes)raw+=String.fromCharCode(b);localStorage.setItem(blobKey(bucket,path),JSON.stringify({type:blob.type,data:btoa(raw)}));return {data:{path},error:null};}catch{return {data:null,error:{message:'이 브라우저에 파일을 저장하지 못했습니다.'}};}},
download:async(path:string)=>{try{const v=JSON.parse(localStorage.getItem(blobKey(bucket,path))||'null');if(!v)throw Error();return {data:new Blob([Uint8Array.from(atob(v.data),(s:string)=>s.charCodeAt(0))],{type:v.type}),error:null};}catch{return {data:null,error:{message:'이 브라우저에 보관된 파일이 없습니다.'}};}},
remove:async(paths:string[])=>{paths.forEach(p=>localStorage.removeItem(blobKey(bucket,p)));return {data:[],error:null};}
})},auth:{signOut:async()=>({error:null}),updateUser:async()=>({error:{message:'검토본에서는 실제 비밀번호를 변경하지 않습니다.'}})}};
function response(v:unknown,status=200){return new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});}
export async function localRequest(path:string,init:RequestInit={}){
if(!path.startsWith('/api/'))throw new Error('외부 연결이 차단되었습니다.');
const method=init.method||'GET',body=init.body?JSON.parse(String(init.body)):{};
if(path==='/api/admin/access')return response({ok:true});
if(path==='/api/dashboard')return response({patients:tables.patients,staff:tables.staff,alarms:tables.alarm_events});
if(path==='/api/account/profile'){if(method!=='GET'){Object.assign(tables.profiles[0],{display_name:body.displayName,username:body.username});persist();}return response({ok:true,profile:tables.profiles[0]});}
if(path.startsWith('/api/admin/signup-allowlist')){if(method==='POST'){tables.review_allowlist.push({...common,id:crypto.randomUUID(),email:body.email,active:true});persist();}if(method==='DELETE'){const id=path.split('/').pop();tables.review_allowlist=tables.review_allowlist.filter(x=>x.id!==id);persist();}return response({ok:true,entries:tables.review_allowlist});}
if(path.startsWith('/api/admin/accounts'))return response({ok:method==='GET',accounts:tables.review_accounts,error:'검토본에서 실제 계정을 변경하지 않습니다.'},method==='GET'?200:403);
if(path.startsWith('/api/fall-demo/')){if(path.endsWith('/status'))return response({ok:true,mode:'offline'});if(path.endsWith('/events')&&method==='GET')return response({events:tables.review_events});if(path.endsWith('/events')&&method==='POST'){if(!tables.review_events.some(x=>x.event_id===body.eventId)){tables.review_events.unshift({event_id:body.eventId,source_id:body.sourceId,detected_at:body.detectedAt,acknowledged_at:null});persist();}return response({ok:true});}if(path.endsWith('/acknowledge')){const id=path.split('/').at(-2);const row=tables.review_events.find(x=>x.event_id===id);if(row){row.acknowledged_at=new Date().toISOString();persist();}return response({ok:true});}}
if(path==='/api/ai')return response({reply:'SAMPLE 검토 답변입니다. 외부 AI에 연결하지 않았습니다.',text:'SAMPLE 검토 답변입니다. 외부 AI에 연결하지 않았습니다.'});
return response({error:'오프라인 검토본에서는 이 운영 기능을 실행하지 않습니다.'},403);
}
export async function blockedCamera(..._args:any[]):Promise<MediaStream>{throw new Error('오프라인 검토본에서는 실제 카메라를 열지 않습니다.');}
