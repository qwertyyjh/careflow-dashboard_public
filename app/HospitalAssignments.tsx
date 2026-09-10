"use client";
import {useCallback,useEffect,useState} from 'react';

type Account={id:string;email:string;username:string;role:string;hospital_domain_id?:string|null;hospital_name?:string|null;staff_role?:string|null};
type Hospital={id:string;name:string};
type Resource={id:string;label:string;hospital_domain_id:string|null};
type Props={accounts:Account[];request:(path:string,init?:RequestInit)=>Promise<Response>;reload:()=>Promise<void>};

function AccountHospital({account,hospitals,save,busy}: {account:Account;hospitals:Hospital[];save:(id:string,body:object)=>Promise<void>;busy:boolean}) {
 const [hospital,setHospital]=useState(account.hospital_domain_id||'');
 const [role,setRole]=useState(account.staff_role||'');
 const [name,setName]=useState('');
 return <tr><td>{account.username||account.email}</td><td>{account.role==='admin'?'전체 병원':<>
  <select aria-label={`${account.email} 소속 요양병원`} value={hospital} onChange={e=>setHospital(e.target.value)} disabled={busy}>
   <option value="">미지정 · 병원 접근 차단</option>
   {hospitals.map(h=><option key={h.id} value={h.id}>{h.name||h.id}</option>)}
   <option value="new">새 요양병원 등록</option>
  </select>
  {hospital==='new'&&<input aria-label="새 요양병원 이름" placeholder="요양병원 이름" maxLength={50} value={name} onChange={e=>setName(e.target.value)}/>}
 </>}</td><td>{account.role==='admin'?'전체 관리자':<select aria-label={`${account.email} 직무`} value={role} onChange={e=>setRole(e.target.value)} disabled={busy}>
  <option value="">직무 선택</option>{['의사','간호사','관리자','학생'].map(r=><option key={r}>{r}</option>)}
 </select>}</td><td>{account.role!=='admin'&&<button className="primary-button" disabled={busy||!!hospital&&!role||hospital==='new'&&!name.trim()} onClick={()=>void save(account.id,hospital==='new'?{newHospitalName:name.trim(),role}:{hospitalId:hospital||null,role})}>저장</button>}</td></tr>;
}

export default function HospitalAssignments({accounts,request,reload}:Props) {
 const [hospitals,setHospitals]=useState<Hospital[]>([]);
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const [kind,setKind]=useState('patients');const [resources,setResources]=useState<Resource[]>([]);
 const [resource,setResource]=useState('');const [destination,setDestination]=useState('');
 const load=useCallback(async()=>{
  try{const res=await request('/api/admin/hospitals');const data=await res.json();if(!res.ok)throw Error(data.error||'요양병원 조회 실패');setHospitals(data.hospitals);}
  catch(e){setMessage(e instanceof Error?e.message:'목록을 읽지 못했습니다.');}
 },[request]);
 const loadResources=useCallback(async()=>{
  try{const res=await request(`/api/admin/hospital-resources/${kind}`);const data=await res.json();if(!res.ok)throw Error(data.error||'자료 조회 실패');setResources(data.resources);setResource('');}
  catch(e){setMessage(e instanceof Error?e.message:'자료를 읽지 못했습니다.');}
 },[request,kind]);
 useEffect(()=>{void load();},[load]);useEffect(()=>{void loadResources();},[loadResources]);
 const save=async(id:string,body:object)=>{
  setBusy(true);setMessage('');try{
   const res=await request(`/api/admin/accounts/${encodeURIComponent(id)}/hospital`,{method:'PATCH',body:JSON.stringify(body)});const data=await res.json();
   if(!res.ok)throw Error(data.error||'저장 실패');await reload();await load();setMessage(data.message);
  }catch(e){setMessage(e instanceof Error?e.message:'저장 실패');}finally{setBusy(false);}
 };
 const assignResource=async()=>{
  setBusy(true);try{const res=await request(`/api/admin/hospital-resources/${kind}/${resource}`,{method:'PATCH',body:JSON.stringify({hospitalId:destination})});const data=await res.json();if(!res.ok)throw Error(data.error||'지정 실패');await loadResources();setMessage('자료의 소속 병원을 저장했습니다.');}
  catch(e){setMessage(e instanceof Error?e.message:'지정 실패');}finally{setBusy(false);}
 };
 return <section className="panel">
  <h2>계정별 요양병원 지정</h2>
  <p className="muted">일반 계정은 지정된 요양병원 자료만 이용합니다. 병원과 직무를 정하지 않은 계정은 병원 자료에 접근할 수 없습니다. 직무의 ‘관리자’는 전체 관리자가 아닙니다.</p>
  <div className="table-wrap"><table><thead><tr><th>계정</th><th>요양병원</th><th>직무</th><th>저장</th></tr></thead><tbody>
   {accounts.map(a=><AccountHospital key={`${a.id}:${a.hospital_domain_id}:${a.staff_role}`} account={a} hospitals={hospitals} save={save} busy={busy}/>)}
   {!accounts.length&&<tr><td colSpan={4}>계정을 불러오면 병원을 지정할 수 있습니다.</td></tr>}
  </tbody></table></div>
  <p role="status" aria-live="polite">{message}</p>
  <h3>병원이 정해지지 않은 자료</h3>
  <p className="muted">기존 자료의 병원을 확인한 뒤 지정해 주세요. 다른 병원으로 옮기는 작업은 여기서 할 수 없습니다.</p>
  <div className="data-form">
   <label>자료 종류<select value={kind} onChange={e=>setKind(e.target.value)} disabled={busy}><option value="patients">환자</option><option value="devices">기기</option></select></label>
   <label>미지정 자료<select value={resource} onChange={e=>setResource(e.target.value)} disabled={busy}><option value="">자료 선택</option>{resources.filter(r=>!r.hospital_domain_id).map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
   <label>소속 요양병원<select value={destination} onChange={e=>setDestination(e.target.value)} disabled={busy}><option value="">병원 선택</option>{hospitals.map(h=><option key={h.id} value={h.id}>{h.name||h.id}</option>)}</select></label>
   <button className="primary-button" disabled={busy||!resource||!destination} onClick={()=>void assignResource()}>자료 병원 지정</button>
  </div>
 </section>;
}
