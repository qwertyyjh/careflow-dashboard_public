import {displayText} from './display-text.mjs';
const normalize = value => displayText(String(value ?? '')).normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/\s+/g, '');
export function searchPatients(patients, query) {
  const terms = String(query ?? '').trim().split(/\s+/).filter(Boolean).map(normalize);
  if (!terms.length) return patients;
  return patients.filter(patient => {
    const room = normalize(patient.room).replace(/호(?:실)?$/, '');
    const fields = [patient.display_name, patient.patient_code, patient.ward, patient.bed].map(normalize);
    return terms.every(term => /^\d+(?:호|호실)?$/.test(term)
      ? room === term.replace(/호(?:실)?$/, '') || fields.some(value => value === term)
      : fields.some(value => value.includes(term)) || `${room}호`.includes(term));
  });
}
