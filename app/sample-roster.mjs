// Entirely fictional demo records. Shared by the DB seed and offline preview.
export const SAMPLE_HOSPITAL = 'careflow-virtual-hospital';
const id = (kind, n) => `cf091400-0000-4000-8000-${kind}${String(n).padStart(10, '0')}`;
export const sampleStaff = Array.from({ length: 12 }, (_, i) => ({
  id: id('02', i + 1),
  name: ['김O서 간호사','이O진 간호사','박O은 간호사','최O아 간호사','김O훈 간호조무사','이O준 간호조무사','박O민 간호조무사','최O민 간호조무사','김O훈 의사','이O준 의사','박O민 의사','최O현 의사'][i],
  role: i < 4 ? '간호사' : i < 8 ? '간호조무사' : '의사',
  active: true, data_origin: 'SAMPLE', display_order: 101 + i,
  hospital_name: 'CareFlow 가상 요양병원', hospital_domain_id: SAMPLE_HOSPITAL,
}));
export const samplePatients = Array.from({ length: 16 }, (_, i) => ({
  id: id('01', i + 1), patient_code: `SAMPLE-20260914-${String(i + 1).padStart(2, '0')}`,
  name: `가상 환자 ${String(i + 1).padStart(2, '0')}`,
  birth_date: `${1942 + i % 30}-${String(1 + i % 12).padStart(2, '0')}-15`,
  gender: i < 15 ? '여성' : '남성',
  ward: '가상 2병동', room: String(201 + Math.floor(i / 5)), bed: String(1 + i % 5),
  staff_id: sampleStaff[Math.floor(i / 5)].id,
  hospital_domain_id: SAMPLE_HOSPITAL, status: '정상',
  emergency_note: '시연용 가상 인물 · 실제 환자 아님',
  data_origin: 'SAMPLE', display_order: 101 + i, deleted_at: null,
}));
