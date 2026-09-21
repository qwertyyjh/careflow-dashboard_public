export const demoHospitals = Object.freeze([
  {id:'careflow-virtual-hospital',name:'CareFlow 가상 요양병원'},
]);
// Only fictional clinical staff are replicated; login identities never are.
export function threeHospitalPlan(patients, staff) {
  if(patients.length!==16 || patients.some(p=>p.data_origin!=='SAMPLE'||!p.patient_code?.startsWith('SAMPLE')))
    throw Error('Expected exactly 16 explicit SAMPLE patients');
  const base=staff.filter(s=>s.hospital_domain_id===demoHospitals[0].id&&!s.auth_subject&&['간호사','간호조무사','의사'].includes(s.role));
  if(base.filter(s=>s.role==='간호사').length!==4||base.filter(s=>s.role==='간호조무사').length!==4||base.filter(s=>s.role==='의사').length!==4)
    throw Error('Expected four fictional nurses, assistants, and doctors');
  const ordered=[...patients].sort((a,b)=>(a.display_order??999999)-(b.display_order??999999)||a.patient_code.localeCompare(b.patient_code)||a.id.localeCompare(b.id));
  return {
    patients:ordered.map(p=>({...p,hospital_domain_id:demoHospitals[0].id,hospital_name:demoHospitals[0].name})),
    staff:base.map(s=>({...s,hospital_domain_id:demoHospitals[0].id,hospital_name:demoHospitals[0].name})),
  };
}
