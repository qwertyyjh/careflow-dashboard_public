"use client";

import {displayText} from './display-text.mjs';
import {useCallback,useEffect,useState} from 'react';

type Account={id:string;email:string;username:string;role:string;hospital_domain_id?:string|null;hospital_name?:string|null;staff_role?:string|null};
type Hospital={id:string;name:string};
type Props={accounts:Account[];request:(path:string,init?:RequestInit)=>Promise<Response>;reload:()=>Promise<void>};

function AccountHospital({account,hospitals,save,busy}: {account:Account;hospitals:Hospital[];save:(id:string,body:object)=>Promise<void>;busy:boolean}) {
 const [hospital,setHospital]=useState(account.hospital_domain_id||'');
 const [role,setRole]=useState(account.staff_role||'');
 const [name,setName]=useState('');
 return <tr><td>{account.username||account.email}</td><td>{account.role==='admin'?'전체 병원':<>
  <select aria-label={displayText(`${account.email} 소속 요양병원`)} value={hospital} onChange={e=>setHospital(e.target.value)} disabled={busy}>
   <option value="">미지정 · 가상 병원 접근 차단</option>
   {hospitals.map(h=><option key={h.id} value={h.id}>{h.name||h.id}</option>)}
   <option value="new">새 가상 요양병원 등록</option>
  </select>
  {hospital==='new'&&<input aria-label="새 가상 요양병원 이름" placeholder="가상 요양병원 이름" maxLength={50} value={name} onChange={e=>setName(e.target.value)}/>}
 </>}</td><td>{account.role==='admin'?'전체 관리자':<select aria-label={displayText(`${account.email} 직무`)} value={role} onChange={e=>setRole(e.target.value)} disabled={busy}>
  <option value="">직무 선택</option>{['관리자','의사','간호사','간호조무사'].map(r=><option key={r}>{displayText(r)}</option>)}
 </select>}</td><td>{account.role!=='admin'&&<button className="primary-button" disabled={busy||!!hospital&&!role||hospital==='new'&&!name.trim()} onClick={()=>void save(account.id,hospital==='new'?{newHospitalName:name.trim(),role}:{hospitalId:hospital||null,role})}>저장</button>}</td></tr>;
}

export default function HospitalAssignments({accounts,request,reload}:Props) {
 const [hospitals,setHospitals]=useState<Hospital[]>([]);
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  try{const res=await request('/api/admin/hospitals');const data=await res.json();if(!res.ok)throw Error(data.error||'요양병원 조회 실패');setHospitals(data.hospitals);}
  catch(e){setMessage(e instanceof Error?e.message:'목록을 읽지 못했습니다.');}
 },[request]);
 useEffect(()=>{void load();},[load]);
 const save=async(id:string,body:object)=>{
  setBusy(true);setMessage('');try{
   const res=await request(`/api/admin/accounts/${encodeURIComponent(id)}/hospital`,{method:'PATCH',body:JSON.stringify(body)});const data=await res.json();
   if(!res.ok)throw Error(data.error||'저장 실패');await reload();await load();setMessage(data.message);
  }catch(e){setMessage(e instanceof Error?e.message:'저장 실패');}finally{setBusy(false);}
 };
 return <section className="panel">
  <h2>계정별 가상 요양병원 지정</h2>
  <p className="muted">일반 계정은 관리자가 지정한 가상 요양병원으로만 들어갑니다. 병원과 직무를 정하지 않은 계정은 가상 병원 화면에 접근할 수 없습니다. 직무의 ‘관리자’는 전체 관리자가 아닙니다.</p>
  <div className="table-wrap"><table><thead><tr><th>계정</th><th>요양병원</th><th>직무</th><th>저장</th></tr></thead><tbody>
   {accounts.map(a=><AccountHospital key={`${a.id}:${a.hospital_domain_id}:${a.staff_role}`} account={a} hospitals={hospitals} save={save} busy={busy}/>)}
   {!accounts.length&&<tr><td colSpan={4}>계정을 불러오면 병원을 지정할 수 있습니다.</td></tr>}
  </tbody></table></div>
  <p role="status" aria-live="polite">{displayText(message)}</p>
 </section>;
}
