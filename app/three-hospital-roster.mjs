export const demoHospitals = Object.freeze([
  {id:'sample-careflow-20260914',name:'CareFlow 요양병원'},
  {id:'sample-saebom-20260915',name:'새봄 요양병원'},
  {id:'sample-neulbom-20260915',name:'늘봄 요양병원'},
]);
// Only fictional clinical staff are replicated; login identities never are.
export function threeHospitalPlan(patients, staff) {
  if(patients.length!==30 || patients.some(p=>p.data_origin!=='SAMPLE'||!p.patient_code?.startsWith('SAMPLE')))
    throw Error('Expected exactly 30 explicit SAMPLE patients');
  const base=staff.filter(s=>s.hospital_domain_id===demoHospitals[0].id&&!s.auth_subject&&['간호사','의사'].includes(s.role));
  if(base.filter(s=>s.role==='간호사').length!==6||base.filter(s=>s.role==='의사').length!==3)
    throw Error('Expected six fictional nurses and three fictional doctors');
  const ordered=[...patients].sort((a,b)=>(a.display_order??999999)-(b.display_order??999999)||a.patient_code.localeCompare(b.patient_code)||a.id.localeCompare(b.id));
  return {
    patients:ordered.map((p,i)=>({...p,hospital_domain_id:demoHospitals[Math.floor(i/10)].id})),
    staff:demoHospitals.flatMap((h,hi)=>base.map((s,i)=>hi===0?{...s,hospital_name:h.name}:{
      id:`cf091500-0000-4000-8000-${String(hi*100+i+1).padStart(12,'0')}`,
      name:`${hi===1?'새봄':'늘봄'} 가상 ${s.role} ${base.slice(0,i+1).filter(x=>x.role===s.role).length}`,
      role:s.role,active:true,hospital_domain_id:h.id,hospital_name:h.name,
      display_order:101+i,data_origin:'SAMPLE',auth_subject:null,
    })),
  };
}
