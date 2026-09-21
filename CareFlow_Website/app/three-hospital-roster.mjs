export const demoHospitals = Object.freeze([
  {id:'sample-careflow-20260914',name:'가상 CareFlow 요양병원'},
]);
// Keep the fictional roster scoped to the one canonical CareFlow hospital.
export function threeHospitalPlan(patients, staff) {
  if(patients.length!==30 || patients.some(p=>p.data_origin!=='SAMPLE'||!p.patient_code?.startsWith('SAMPLE')))
    throw Error('Expected exactly 30 explicit SAMPLE patients');
  const base=staff.filter(s=>s.hospital_domain_id===demoHospitals[0].id&&!s.auth_subject&&['간호사','의사'].includes(s.role));
  if(base.filter(s=>s.role==='간호사').length!==6||base.filter(s=>s.role==='의사').length!==3)
    throw Error('Expected six fictional nurses and three fictional doctors');
  const ordered=[...patients].sort((a,b)=>(a.display_order??999999)-(b.display_order??999999)||a.patient_code.localeCompare(b.patient_code)||a.id.localeCompare(b.id));
  return {
    patients:ordered.map(p=>({...p,hospital_domain_id:demoHospitals[0].id})),
    staff:base.map(s=>({...s,hospital_domain_id:demoHospitals[0].id,hospital_name:demoHospitals[0].name})),
  };
}
