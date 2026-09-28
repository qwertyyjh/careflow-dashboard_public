"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";


import {displayText} from './display-text.mjs';
import {searchPatients} from './patient-search.mjs';
import './patient-search.css';

import { supabase } from "./supabase-client";
import HospitalAssignments from "./HospitalAssignments";
import {
  googleProvider,
  identityAuth,
  identityConfigured,
  type IdentityUser,
} from "./identity-client";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as identitySignOut,
  updateProfile,
} from "firebase/auth";
import {
  createSampleWorkbook,
  sampleExportFileName,
  type SampleWorkbookType,
} from "./sample-xlsx";
import QrWorkspace, { QrCodePreview, type QrToken } from "./qr";
import PhoneCamera, { SmartphoneCapturePage } from "./fall-demo/PhoneCamera";
import VirtualCamera from "./fall-demo/VirtualCamera";
import { FallEventList } from "./fall-demo/BedAnalysis";
import RoomAnalysis from './fall-demo/RoomAnalysis';
import {defaultJetsonOrigin} from './fall-demo/jetson-autoconnect.mjs';
import JetsonEdge from './fall-demo/JetsonEdge';
import {useJetsonSession} from './fall-demo/JetsonSession';
import JetsonEvents from './fall-demo/JetsonEvents';
import { legacyBirthYear, patientAgeLabel } from "./patient-age";
import samplePatients from "./existing-sample-patients.json";

type Tab =
  | "main"
  | "camera"
  | "overview"
  | "floor-map"
  | "patients"
  | "nurses"
  | "handoff-board"
  | "input"
  | "alarms"
  | "records"
  | "excel"
  | "settings"
  | "audit"
  | "qr"
  | "account"
  | "admin";
type ShiftLabel = "SAMPLE Day" | "SAMPLE Evening" | "SAMPLE Night";
type InputKind =
  | "patient"
  | "staff"
  | "vital"
  | "infusion"
  | "medication"
  | "handoff"
  | "alarm";
type DataKind =
  "patients" | "vitals" | "infusions" | "medications" | "handoffs" | "alarms";
type PatientViewMode = "patient" | "room" | "ward";
type PatientSortOrder =
  | "name-asc"
  | "name-desc"
  | "ward-asc"
  | "ward-desc"
  | "room-asc"
  | "room-desc";
type Patient = {
  hospital_domain_id?: string;
  hospital_name?: string;
  id: string;
  patient_code: string;
  display_name: string;
  birth_date: string | null;
  birth_year: number | null;
  ward: string;
  room: string;
  bed: string;
  status: string;
  emergency_note: string | null;
  data_origin: string;
  deleted_at: string | null;
};
type Staff = {
  hospital_domain_id?: string;
  hospital_name?: string;
  id: string;
  display_name: string;
  role: string;
  active: boolean;
  data_origin: string;
};
type Alarm = {
  id: string;
  alarm_type: string;
  message: string;
  severity: string;
  occurred_at: string;
  acknowledged_at: string | null;
  patient_id: string;
  data_origin: string;
  fall_status?: string;
  processed_at?: string | null;
  handling_note?: string | null;
};
type Infusion = {
  id: string;
  patient_id: string;
  fluid_name: string;
  total_volume_ml: number;
  remaining_volume_ml: number | null;
  rate_ml_per_hour: number | null;
  status: string;
  note: string | null;
  created_at: string;
  data_origin: string;
};
type Medication = {
  id: string;
  patient_id: string;
  medication_name: string;
  dose: string;
  route: string;
  schedule_text: string;
  status: string;
  note: string | null;
  created_at: string;
  data_origin: string;
};
type Vital = {
  id: string;
  patient_id: string;
  measured_at: string;
  temperature_c: number | null;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  pulse: number | null;
  oxygen_saturation: number | null;
  note: string | null;
  data_origin: string;
};
type Handoff = {
  id: string;
  patient_id: string;
  shift_name: string;
  content: string;
  priority: string;
  created_at: string;
  data_origin: string;
};
type HandoffDraft = {
  id: string;
  patient_id: string;
  shift_name: ShiftLabel;
  content: string;
  updated_at: string;
  data_origin: string;
};
type HandoffShiftState = {
  id: string;
  shift_date: string;
  shift_name: ShiftLabel;
  status: string;
  approved_at: string | null;
  approved_by: string | null;
  approval_signature: string | null;
  data_origin: string;
};
type TherapyEntry = {
  id: string;
  patient_id: string;
  schedule_date: string;
  time_slot: string;
  bed_number: number;
  therapy_type: string;
  status: string;
  note: string;
  created_at: string;
  updated_at: string;
  data_origin: string;
};
type BillingRecord = {
  id: string;
  patient_id: string;
  billing_date: string;
  item_name: string;
  amount_won: number;
  payment_status: string;
  note: string;
  created_at: string;
  updated_at: string;
  data_origin: string;
};
type ExportFile = {
  id: string;
  file_name: string;
  export_type: SampleWorkbookType;
  storage_bucket: string;
  storage_path: string;
  file_size_bytes: number;
  created_at: string;
  updated_at: string;
  created_by: string;
  last_edited_by: string;
  note: string;
  workbook_metadata: Record<string, unknown>;
  data_origin: string;
};
type Store = {
  patients: Patient[];
  staff: Staff[];
  alarms: Alarm[];
  infusions: Infusion[];
  medications: Medication[];
  vitals: Vital[];
  handoffs: Handoff[];
  handoffDrafts: HandoffDraft[];
  handoffStates: HandoffShiftState[];
  therapy: TherapyEntry[];
  billing: BillingRecord[];
  exportFiles: ExportFile[];
  qrTokens: QrToken[];
};

const CAREFLOW_HOSPITAL = {
  id: "sample-careflow-20260914",
  name: "가상 CareFlow 요양병원",
} as const;
const emptyStore: Store = {
  patients: [],
  staff: [],
  alarms: [],
  infusions: [],
  medications: [],
  vitals: [],
  handoffs: [],
  handoffDrafts: [],
  handoffStates: [],
  therapy: [],
  billing: [],
  exportFiles: [],
  qrTokens: [],
};
const localSampleStore: Store = {
  ...emptyStore,
  patients: samplePatients.map((row, index) => ({
    id: row.id || `local-sample-patient-${index}`,
    hospital_domain_id: CAREFLOW_HOSPITAL.id,
    hospital_name: CAREFLOW_HOSPITAL.name,
    patient_code: row.patient_code || `SAMPLE-PATIENT-${index + 1}`,
    display_name: row.display_name || "SAMPLE 가상 환자",
    birth_date: row.birth_date || null,
    birth_year: row.birth_date ? Number(row.birth_date.slice(0, 4)) : null,
    ward: row.ward || "SAMPLE 1병동",
    room: row.room || "101",
    bed: row.bed || String(index + 1),
    status: row.status || "정상",
    emergency_note: row.emergency_note || "가상 시연 데이터 · 실제 환자 아님",
    data_origin: "SAMPLE",
      deleted_at: row.deleted_at || null,
  })),
};
const localSampleStaff = (hospitalId = CAREFLOW_HOSPITAL.id, hospitalName = CAREFLOW_HOSPITAL.name): Staff[] =>
  [
    ["김O서 간호사", "간호사"],
    ["이O진 간호사", "간호사"],
    ["박O은 간호사", "간호사"],
    ["최O아 간호사", "간호사"],
    ["정O연 간호사", "간호사"],
    ["한O정 간호사", "간호사"],
    ["김O훈 의사", "의사"],
    ["이O준 의사", "의사"],
    ["박O민 의사", "의사"],
  ].map(([display_name, role], index) => ({
    id: `local-sample-staff-${index + 1}`,
    display_name,
    role,
    active: true,
    data_origin: "SAMPLE",
    hospital_domain_id: hospitalId,
    hospital_name: hospitalName,
  }));
localSampleStore.staff = localSampleStaff();
const CARE_FLOW_API_URL =
  process.env.NEXT_PUBLIC_CAREFLOW_API_URL || "";

function postgresStoreFromPayload(payload: {
  hospitals?: Array<{id:string;name:string}>;
  patients?: Array<Record<string, unknown>>;
  staff?: Array<Record<string, unknown>>;
  alarms?: Array<Record<string, unknown>>;
}): Store {
  const text = (value: unknown, fallback: string) =>
    typeof value === "string" && value ? value : fallback;
  const patients = (payload.patients ?? []).map((row, index) => ({
    id: text(row.id, `postgres-patient-${index}`),
    hospital_domain_id:text(row.hospital_domain_id,""),
    hospital_name:payload.hospitals?.find(h=>h.id===row.hospital_domain_id)?.name||"미배정",
    patient_code: text(row.patient_code, `PATIENT-${index + 1}`),
    display_name: text(row.display_name, "환자 정보 없음"),
    birth_date: typeof row.birth_date === "string" ? row.birth_date : null,
    birth_year: typeof row.birth_year === "number" ? row.birth_year : null,
    ward: text(row.ward, "미지정 병동"),
    room: text(row.room, "미지정 병실"),
    bed: text(row.bed, "미지정"),
    status: text(row.status, "정상"),
    emergency_note: typeof row.emergency_note === "string" ? row.emergency_note : null,
    data_origin: text(row.data_origin, "SAMPLE"),
    deleted_at: typeof row.deleted_at === "string" ? row.deleted_at : null,
  }));
  const staff = (payload.staff ?? []).map((row, index) => ({
    id: text(row.id, `postgres-staff-${index}`),
    hospital_domain_id:text(row.hospital_domain_id,""),
    hospital_name:payload.hospitals?.find(h=>h.id===row.hospital_domain_id)?.name||"미배정",
    display_name: text(row.display_name, "근무자 정보 없음"),
    role: text(row.role, "역할 미지정"),
    active: row.active !== false,
    data_origin: text(row.data_origin, "SAMPLE"),
  }));
  const sampleOnly = patients.length > 0 && patients.every(row => row.data_origin === "SAMPLE");
  const staffWithSampleFallback = sampleOnly && staff.length === 0
    ? localSampleStaff(patients[0].hospital_domain_id || CAREFLOW_HOSPITAL.id, patients[0].hospital_name || CAREFLOW_HOSPITAL.name)
    : staff;
  return {
    ...emptyStore,
    patients,
    staff: staffWithSampleFallback,
    alarms: (payload.alarms ?? []).map((row, index) => ({
      id: text(row.id, `postgres-alarm-${index}`),
      alarm_type: text(row.alarm_type || row.alarm_stage, "낙상 의심"),
      message: text(row.message, "낙상 감지 이벤트가 확인되었습니다."),
      severity: text(row.severity, "높음"),
      occurred_at: text(row.occurred_at, new Date().toISOString()),
      acknowledged_at: typeof row.acknowledged_at === "string" ? row.acknowledged_at : null,
      patient_id: text(row.patient_id, ""),
      data_origin: text(row.data_origin, "SAMPLE"),
      fall_status: text(row.fall_status, "FALL_SUSPECTED"),
      processed_at: typeof row.processed_at === "string" ? row.processed_at : null,
      handling_note: typeof row.handling_note === "string" ? row.handling_note : null,
    })),
  };
}
const labels: Record<Tab, string> = {
  main: "병실별 현황",
  camera: "병실별 현황",
  overview: "종합 현황",
  "floor-map": "구역 배치도",
  patients: "환자카드",
  nurses: "근무 인력",
  "handoff-board": "회진·인수인계",
  input: "데이터 입력",
  alarms: "알람센터",
  records: "환자 기록",
  excel: "엑셀 작업공간",
  settings: "환경설정",
  audit: "감사로그",
  qr: "QR 스캔·환자 요약",
  account: "계정 관리",
  admin: "관리자 모드",
};
const sidebarItems: Array<{ label: string; tab: Tab }> = [
  { label: "병실별 현황", tab: "main" },
  { label: "낙상 알림", tab: "alarms" },
  { label: "알림 기록", tab: "audit" },
  { label: "알림 설정", tab: "settings" },
];
const roomDefinitions = [
  { room: "SAMPLE 101", beds: 4, label: "SAMPLE 101호 · 4인실" },
  { room: "SAMPLE 102", beds: 4, label: "SAMPLE 102호 · 4인실" },
  { room: "SAMPLE 103", beds: 4, label: "SAMPLE 103호 · 4인실" },
  { room: "SAMPLE 201", beds: 6, label: "SAMPLE 201호 · 6인실" },
  { room: "SAMPLE 202", beds: 6, label: "SAMPLE 202호 · 6인실" },
] as const;
const wardMapDefinitions = [
  { id: "1병동", label: "SAMPLE 1병동", rooms: ["101호", "102호", "103호"], nurseStation: "1병동 간호사실" },
  { id: "2병동", label: "SAMPLE 2병동", rooms: ["201호", "202호"], nurseStation: "2병동 간호사실" },
] as const;
const sampleContacts = [
  ["SAMPLE 당직 의사", "SAMPLE 발표용 주치의", "SAMPLE 010-2001-0004"],
  ["SAMPLE 원무과", "SAMPLE 행정 데스크", "SAMPLE 02-1234-1000"],
  ["SAMPLE 시설/보안팀", "SAMPLE 야간 당직실", "SAMPLE 02-1234-1900"],
  ["SAMPLE 소방/응급", "SAMPLE 인근 소방서", "SAMPLE 119"],
] as const;
const icons: Record<string, string> = {
  alert: "!",
  settings: "⚙",
  search: "⌕",
  moon: "☾",
  sun: "☼",
  wifi: "⌁",
  check: "✓",
  arrow: "›",
  home: "⌂",
  plus: "+",
  table: "▦",
  video: "▣",
};

function I({ n }: { n: string }) {
  if (n === "patient") {
    return (
      <span className="icon icon-patient" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          <path d="M9 3h6v4l2 2v7a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4V9l2-2V3Z" />
          <path d="M10 3v2h4V3M9 11h6M12 11v4m0 5v2" />
        </svg>
      </span>
    );
  }
  if (n === "database") {
    return (
      <span className="icon icon-database" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
      </span>
    );
  }
  if (n === "moon") {
    return (
      <span className="icon icon-moon" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      </span>
    );
  }
  if (n === "sun") {
    return (
      <span className="icon icon-sun" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
      </span>
    );
  }
  return (
    <span className={`icon icon-${n}`} aria-hidden="true">
      {displayText(icons[n] ?? "•")}
    </span>
  );
}
function Logo({ onHomeClick, dark = false }: { onHomeClick?: () => void; dark?: boolean }) {
  const brandContent = (
    <>
      <span className="brand-mark" aria-hidden="true">
        <img
          src={dark ? "/brand/careflow-mark-dark-transparent.png" : "/brand/careflow-mark-light-transparent.png"}
          alt=""
        />
      </span>
      <span className="brand-copy">
        <b>CareFlow</b>
        <small>돌봄의 흐름을 잇다</small>
      </span>
    </>
  );
  return onHomeClick ? (
    <button
      className="brand brand-home"
      type="button"
      onClick={onHomeClick}
      aria-label="CareFlow 홈으로 이동"
    >
      {displayText(brandContent)}
    </button>
  ) : (
    <div className="brand">{displayText(brandContent)}</div>
  );
}
function Title({
  ey,
  title,
  action,
}: {
  ey: string;
  title: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-head">
      <div>
        <span className="section-kicker">{displayText(ey)}</span>
        <h2>{displayText(title)}</h2>
      </div>
      {displayText(action)}
    </div>
  );
}
function when(value: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000),
  );
  return minutes < 1
    ? "방금 전"
    : minutes < 60
      ? `${minutes}분 전`
      : `${Math.floor(minutes / 60)}시간 전`;
}
function severity(value: string) {
  return /긴급|high|danger|critical/i.test(value)
    ? "danger"
    : /주의|medium|warn/i.test(value)
      ? "caution"
      : "normal";
}
function patientLabel(id: string, patients: Patient[]) {
  return (
    patients.find((patient) => patient.id === id)?.display_name ??
    "SAMPLE 미지정 환자"
  );
}

const patientSortOptions: Record<
  PatientViewMode,
  Array<{ value: PatientSortOrder; label: string }>
> = {
  patient: [
    { value: "name-asc", label: "환자 가나다순" },
    { value: "name-desc", label: "환자 가나다 역순" },
    { value: "ward-asc", label: "병동순" },
    { value: "ward-desc", label: "병동 역순" },
  ],
  room: [
    { value: "room-asc", label: "병실순 (1호부터)" },
    { value: "room-desc", label: "병실 역순 (마지막 호부터)" },
  ],
  ward: [
    { value: "ward-asc", label: "병동순 (1동부터)" },
    { value: "ward-desc", label: "병동 역순 (마지막 동부터)" },
  ],
};

const defaultPatientSort: Record<PatientViewMode, PatientSortOrder> = {
  patient: "name-asc",
  room: "room-asc",
  ward: "ward-asc",
};

const patientCollator = new Intl.Collator("ko-KR", {
  numeric: true,
  sensitivity: "base",
});

function comparePatientSortValue(
  first: string,
  second: string,
  descending = false,
) {
  const result = patientCollator.compare(first, second);
  return descending ? -result : result;
}

function comparePatients(
  first: Patient,
  second: Patient,
  order: PatientSortOrder,
) {
  const primary =
    order === "name-asc" || order === "name-desc"
      ? comparePatientSortValue(
          first.display_name,
          second.display_name,
          order === "name-desc",
        )
      : order === "room-asc" || order === "room-desc"
        ? comparePatientSortValue(
            first.room,
            second.room,
            order === "room-desc",
          )
        : comparePatientSortValue(
            first.ward,
            second.ward,
            order === "ward-desc",
          );
  if (primary !== 0) return primary;

  const wardTie = comparePatientSortValue(first.ward, second.ward);
  if (wardTie !== 0) return wardTie;
  const roomTie = comparePatientSortValue(first.room, second.room);
  if (roomTie !== 0) return roomTie;
  const bedTie = comparePatientSortValue(first.bed, second.bed);
  return bedTie !== 0
    ? bedTie
    : comparePatientSortValue(first.display_name, second.display_name);
}

function sample(text: string) {
  return text.startsWith("SAMPLE") ? text : `SAMPLE ${text}`;
}
type DbErrorLike = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};
const dbErrorLabels: Record<string, string> = {
  "23505": "중복 데이터 오류",
  "23514": "데이터 제약조건 위반",
  "23503": "연결된 데이터가 없어 저장할 수 없음",
  "42501": "DB 권한 없음",
  PGRST116: "조회 결과가 없음",
};
const firebaseAuthErrorLabels: Record<string, string> = {
  "auth/email-already-in-use": "이 이메일은 Firebase Authentication에 이미 등록되어 있습니다",
  "auth/network-request-failed": "Firebase Authentication 네트워크 요청에 실패했습니다",
  "auth/unauthorized-domain": "Firebase Authentication 허용 도메인이 아닙니다",
  "auth/popup-blocked": "브라우저가 Firebase 로그인 팝업을 차단했습니다",
  "auth/cancelled-popup-request": "Firebase 로그인 팝업 요청이 취소되었습니다",
  "auth/invalid-api-key": "Firebase Authentication API 키 설정이 올바르지 않습니다",
  "auth/invalid-credential": "Firebase Authentication 인증 정보가 올바르지 않습니다",
  "auth/user-disabled": "Firebase Authentication 계정이 비활성화되어 있습니다",
};
function formatDbError(error: DbErrorLike | null | undefined) {
  if (!error) return "알 수 없는 Google Cloud DB 오류";
  const authLabel = error.code ? firebaseAuthErrorLabels[error.code] : undefined;
  const code = error.code
    ? `오류 코드 ${error.code}(${authLabel ?? dbErrorLabels[error.code] ?? (error.code.startsWith("auth/") ? "Firebase Authentication 오류" : "Google Cloud SQL 오류")})`
    : "오류 코드 없음(일반 Google Cloud DB 오류)";
  const constraint = error.message?.includes("patients_status_check")
    ? "환자 상태 값은 입원·전원·퇴원 중 하나여야 합니다."
    : "";
  return `${code}: ${constraint || error.message || "저장할 수 없습니다."}${error.hint ? ` 안내: ${error.hint}` : ""}`;
}

function Metric({
  icon,
  label,
  value,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <article className="metric">
      <div className={`metric-icon ${tone}`}>
        <I n={icon} />
      </div>
      <div>
        <span>{displayText(label)}</span>
        <strong>{displayText(value)}</strong>
        <small>실시간 집계</small>
      </div>
    </article>
  );
}

function NoticeList({
  alarms,
  patients,
  onAck,
  userEmail = "현재 사용자",
  onAction,
}: {
  alarms: Alarm[];
  patients: Patient[];
  onAck: (id: string) => void;
  userEmail?: string;
  onAction?: (id: string, outcome: string, note: string) => Promise<boolean>;
}) {
  const [actionId,setActionId]=useState<string|null>(null);
  const [outcome,setOutcome]=useState('RESOLVED');
  const [note,setNote]=useState('');
  const [saving,setSaving]=useState(false);
  if (!alarms.length)
    return <div className="empty">미조치 알림이 없습니다.</div>;
  return (
    <div className="alert-list">
      {alarms.map((alarm) => (
        <article
          className={`notice-card ${severity(alarm.severity)}`}
          key={alarm.id}
        >
          <div className="notice-mark">
            <I n="alert" />
          </div>
          <div className="notice-body">
            <div>
              <span className="severity">{displayText(sample(alarm.alarm_type))}</span>
              <time>{displayText(when(alarm.occurred_at))}</time>
            </div>
            <b>{displayText(sample(alarm.message))}</b>
            <small>
              {displayText(patientLabel(alarm.patient_id, patients))} · DB 연동
            </small>
            <small className="notice-meta">
              확인자: {displayText(alarm.acknowledged_at ? userEmail : "미확인")} · 확인
              시각:{" "}
              {displayText(alarm.acknowledged_at
                ? new Date(alarm.acknowledged_at).toLocaleString("ko-KR")
                : "-")}{" "}
              · 처리 상태: {alarm.acknowledged_at ? "완료" : "미처리"}
            </small>
          </div>
          <div className="notice-actions">
            <button className="ack-btn" disabled={Boolean(alarm.acknowledged_at)} onClick={() => onAck(alarm.id)}>
              <I n="check" /> {alarm.acknowledged_at ? "확인됨" : "확인"}
            </button>
            {onAction&&<button className="outline-button" onClick={()=>setActionId(actionId===alarm.id?null:alarm.id)}>현장 조치 기록</button>}
          </div>
          {onAction&&actionId===alarm.id&&<form className="fall-action-form" onSubmit={async e=>{e.preventDefault();setSaving(true);const ok=await onAction(alarm.id,outcome,note);setSaving(false);if(ok){setActionId(null);setNote('');}}}>
            <label>현장 확인 결과<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="RESOLVED">안전 확인·조치 완료</option><option value="CONFIRMED">낙상 확인</option><option value="FALSE_ALARM">오감지 확인</option></select></label>
            <label>조치 내용<textarea required minLength={2} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} placeholder="환자 상태, 시행한 조치, 추가 관찰 또는 보고 내용을 입력하세요." /></label>
            <small>영상 판정만으로 확정하지 말고 현장에서 환자 상태를 확인한 뒤 기록하세요.</small>
            <button className="primary-button" disabled={saving}>{saving?'저장 중…':'조치 기록 저장'}</button>
          </form>}
        </article>
      ))}
    </div>
  );
}

function PatientCard({
  patient,
  vital,
  infusion,
  medication,
  handoff,
  alarms = [],
  qrToken,
  showKoreanAge,
}: {
  patient: Patient;
  vital?: Vital;
  infusion?: Infusion;
  medication?: Medication;
  handoff?: Handoff;
  alarms?: Alarm[];
  qrToken?: QrToken;
  showKoreanAge: boolean;
}) {
  return (
    <article className="patient-card">
      <div className="patient-top">
        <div>
          <span className="sample-code">
            {displayText(patient.patient_code)}
          </span>
          <h3>{displayText(patient.display_name)}</h3>
          <p>
            {displayText(patient.ward)} · {displayText(patient.room)}호 · {displayText(patient.bed)}번 · {displayText(patientAgeLabel(patient, showKoreanAge))}
          </p>
        </div>
        <span className="state good">{displayText(patient.status)}</span>
      </div>
      <div className="patient-values">
        <div>
          <span>체온</span>
          <b>
            {displayText(vital?.temperature_c
              ? `${vital.temperature_c}°C`
              : "SAMPLE 미입력")}
          </b>
        </div>
        <div>
          <span>수액</span>
          <b>
            {displayText(infusion
              ? `SAMPLE ${infusion.remaining_volume_ml ?? "-"}/${infusion.total_volume_ml}ml`
              : "SAMPLE 없음")}
          </b>
        </div>
        <div>
          <span>복약</span>
          <b>{displayText(medication ? `SAMPLE ${medication.status}` : "SAMPLE 없음")}</b>
        </div>
      </div>
      <div className="patient-focus-grid">
        <div>
          <span>환자 기본정보</span>
          <b>
            {displayText(patient.room)}호 · {displayText(patient.bed)}번 · {displayText(patient.status)}
          </b>
        </div>
        <div>
          <span>활력징후</span>
          <b>
            {displayText(vital
              ? `${vital.temperature_c ?? "-"}°C · ${vital.systolic_bp ?? "-"}/${vital.diastolic_bp ?? "-"}`
              : "SAMPLE 미입력")}
          </b>
        </div>
        <div>
          <span>투약·수액</span>
          <b>
            {displayText(medication?.medication_name ??
              infusion?.fluid_name ??
              "SAMPLE 기록 없음")}
          </b>
        </div>
        <div>
          <span>알림·조치 이력</span>
          <b>
            {displayText(alarms.length
              ? `${alarms.length}건 · ${alarms.some((alarm) => !alarm.acknowledged_at) ? "미처리" : "처리 완료"}`
              : "SAMPLE 이력 없음")}
          </b>
        </div>
        <div>
          <span>인수인계</span>
          <b>{displayText(handoff?.content ?? "SAMPLE 미확인 인수인계 없음")}</b>
        </div>
      </div>
      {qrToken ? (
        <QrCodePreview
          code={qrToken.token_code}
          token={qrToken.token_code}
          patientName={displayText(patient.display_name)}
          birthDate={patient.birth_date}
          birthYear={patient.birth_year}
          showKoreanAge={showKoreanAge}
          compact
        />
      ) : (
        <div className="qr-inline-empty">QR 식별 코드 준비 중</div>
      )}
    </article>
  );
}

type PatientEditDraft = {
  display_name: string;
  birth_date: string;
  birth_year: string;
  ward: string;
  room: string;
  bed: string;
  status: string;
  emergency_note: string;
  temperature_c: string;
  systolic_bp: string;
  diastolic_bp: string;
  pulse: string;
  oxygen_saturation: string;
  vital_note: string;
  fluid_name: string;
  total_volume_ml: string;
  remaining_volume_ml: string;
  rate_ml_per_hour: string;
  infusion_status: string;
  infusion_note: string;
  medication_name: string;
  dose: string;
  route: string;
  schedule_text: string;
  medication_status: string;
  medication_note: string;
};

function patientEditDraft(patient: Patient, store: Store): PatientEditDraft {
  const vital = store.vitals.find((row) => row.patient_id === patient.id);
  const infusion = store.infusions.find((row) => row.patient_id === patient.id);
  const medication = store.medications.find(
    (row) => row.patient_id === patient.id,
  );
  const text = (value: string | number | null | undefined) =>
    value == null ? "" : String(value);
  return {
    display_name: patient.display_name.replace(/^SAMPLE\s+/, ""),
    birth_date: patient.birth_date ?? "",
    birth_year: text(patient.birth_year),
    ward: patient.ward.replace(/^SAMPLE\s+/, ""),
    room: patient.room,
    bed: patient.bed.replace(/\D/g, ""),
    status: patient.status,
    emergency_note: patient.emergency_note?.replace(/^SAMPLE\s+/, "") ?? "",
    temperature_c: text(vital?.temperature_c),
    systolic_bp: text(vital?.systolic_bp),
    diastolic_bp: text(vital?.diastolic_bp),
    pulse: text(vital?.pulse),
    oxygen_saturation: text(vital?.oxygen_saturation),
    vital_note: vital?.note?.replace(/^SAMPLE\s+/, "") ?? "",
    fluid_name: infusion?.fluid_name?.replace(/^SAMPLE\s+/, "") ?? "",
    total_volume_ml: text(infusion?.total_volume_ml),
    remaining_volume_ml: text(infusion?.remaining_volume_ml),
    rate_ml_per_hour: text(infusion?.rate_ml_per_hour),
    infusion_status: infusion?.status ?? "",
    infusion_note: infusion?.note?.replace(/^SAMPLE\s+/, "") ?? "",
    medication_name:
      medication?.medication_name?.replace(/^SAMPLE\s+/, "") ?? "",
    dose: medication?.dose?.replace(/^SAMPLE\s+/, "") ?? "",
    route: medication?.route ?? "경구",
    schedule_text: medication?.schedule_text?.replace(/^SAMPLE\s+/, "") ?? "",
    medication_status: medication?.status ?? "",
    medication_note: medication?.note?.replace(/^SAMPLE\s+/, "") ?? "",
  };
}

function AgeDisplayToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="age-display-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />{" "}
      한국식 나이 함께 표시
    </label>
  );
}

function PatientWorkspace({
  patients,
  allStore,
  onTab,
  onSaved,
  showKoreanAge,
  setShowKoreanAge,
}: {
  patients: Patient[];
  allStore: Store;
  onTab: (tab: Tab) => void;
  onSaved: () => Promise<void>;
  showKoreanAge: boolean;
  setShowKoreanAge: (value: boolean) => void;
}) {
  const [viewMode, setViewMode] = useState<PatientViewMode>("patient");
  const [sortOrder, setSortOrder] = useState<PatientSortOrder>("name-asc");
  const [editing, setEditing] = useState(false);
  const [editingPatientId, setEditingPatientId] = useState(
    patients[0]?.id ?? "",
  );
  const [draft, setDraft] = useState<PatientEditDraft | null>(
    patients[0] ? patientEditDraft(patients[0], allStore) : null,
  );
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const updateDraft = (key: keyof PatientEditDraft, value: string) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  const numberOrNull = (value: string) =>
    value.trim() === "" ? null : Number(value);
  const selectedPatient = patients.find(
    (patient) => patient.id === editingPatientId,
  );
  const displayPatients = patients;
  const activeSortOptions = patientSortOptions[viewMode];
  const activeSortOrder = activeSortOptions.some(
    (option) => option.value === sortOrder,
  )
    ? sortOrder
    : defaultPatientSort[viewMode];
  const sortedPatients = useMemo(
    () =>
      [...displayPatients].sort((first, second) =>
        comparePatients(first, second, activeSortOrder),
      ),
    [activeSortOrder, displayPatients],
  );
  useEffect(() => {
    const patient = patients.find((item) => item.id === editingPatientId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(patient ? patientEditDraft(patient, allStore) : null);
  }, [editingPatientId, patients, allStore]);
  const patientCard = (patient: Patient) => (
    <PatientCard
      key={patient.id}
      patient={patient}
      vital={allStore.vitals.find((row) => row.patient_id === patient.id)}
      infusion={allStore.infusions.find((row) => row.patient_id === patient.id)}
      medication={allStore.medications.find(
        (row) => row.patient_id === patient.id,
      )}
      handoff={allStore.handoffs.find((row) => row.patient_id === patient.id)}
      alarms={allStore.alarms.filter(
        (alarm) => alarm.patient_id === patient.id,
      )}
      qrToken={allStore.qrTokens.find(
        (token) => token.patient_id === patient.id,
      )}
      showKoreanAge={showKoreanAge}
    />
  );
  const groups =
    viewMode === "room"
      ? Array.from(
          new Set(
            sortedPatients.map(
              (patient) => `${patient.ward} · ${patient.room}호`,
            ),
          ),
        )
      : Array.from(new Set(sortedPatients.map((patient) => patient.ward)));

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !selectedPatient || !draft) return;
    setSaving(true);
    setMessage("");
    try {
      const patientUpdate = await supabase
        .from("patients")
        .update({
          display_name: sample(draft.display_name),
          birth_date: draft.birth_date || null,
          birth_year: draft.birth_date
            ? legacyBirthYear(draft.birth_date)
            : numberOrNull(draft.birth_year),
          ward: sample(draft.ward),
          room: draft.room,
          bed: sample(draft.bed),
          status: draft.status,
          emergency_note: draft.emergency_note.trim()
            ? sample(draft.emergency_note)
            : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedPatient.id)
        .eq("data_origin", "SAMPLE");
      if (patientUpdate.error) throw patientUpdate.error;
      const vital = allStore.vitals.find(
        (row) => row.patient_id === selectedPatient.id,
      );
      const vitalValues = {
        measured_at: new Date().toISOString(),
        temperature_c: numberOrNull(draft.temperature_c),
        systolic_bp: numberOrNull(draft.systolic_bp),
        diastolic_bp: numberOrNull(draft.diastolic_bp),
        pulse: numberOrNull(draft.pulse),
        oxygen_saturation: numberOrNull(draft.oxygen_saturation),
        note: draft.vital_note.trim() ? sample(draft.vital_note) : null,
        data_origin: "SAMPLE",
      };
      const vitalResult = vital
        ? await supabase
            .from("vital_signs")
            .update(vitalValues)
            .eq("id", vital.id)
            .eq("data_origin", "SAMPLE")
        : await supabase
            .from("vital_signs")
            .insert({ patient_id: selectedPatient.id, ...vitalValues });
      if (vitalResult.error) throw vitalResult.error;
      const infusion = allStore.infusions.find(
        (row) => row.patient_id === selectedPatient.id,
      );
      if (draft.fluid_name.trim()) {
        const infusionValues = {
          fluid_name: sample(draft.fluid_name),
          total_volume_ml: Number(draft.total_volume_ml || 0),
          remaining_volume_ml: numberOrNull(draft.remaining_volume_ml),
          rate_ml_per_hour: numberOrNull(draft.rate_ml_per_hour),
          ...(draft.infusion_status ? { status: draft.infusion_status } : {}),
          note: draft.infusion_note.trim() ? sample(draft.infusion_note) : null,
          data_origin: "SAMPLE",
        };
        const infusionResult = infusion
          ? await supabase
              .from("infusion_records")
              .update(infusionValues)
              .eq("id", infusion.id)
              .eq("data_origin", "SAMPLE")
          : await supabase
              .from("infusion_records")
              .insert({ patient_id: selectedPatient.id, ...infusionValues });
        if (infusionResult.error) throw infusionResult.error;
      }
      const medication = allStore.medications.find(
        (row) => row.patient_id === selectedPatient.id,
      );
      if (draft.medication_name.trim()) {
        const medicationValues = {
          medication_name: sample(draft.medication_name),
          dose: sample(draft.dose),
          route: draft.route || "경구",
          schedule_text: sample(draft.schedule_text),
          ...(draft.medication_status
            ? { status: draft.medication_status }
            : {}),
          note: draft.medication_note.trim()
            ? sample(draft.medication_note)
            : null,
          data_origin: "SAMPLE",
        };
        const medicationResult = medication
          ? await supabase
              .from("medication_orders")
              .update(medicationValues)
              .eq("id", medication.id)
              .eq("data_origin", "SAMPLE")
          : await supabase
              .from("medication_orders")
              .insert({ patient_id: selectedPatient.id, ...medicationValues });
        if (medicationResult.error) throw medicationResult.error;
      }
      await onSaved();
      setMessage("SAMPLE 환자·활력징후·수액·복약 정보가 저장되었습니다.");
    } catch (error) {
      setMessage(`저장 실패: ${formatDbError(error as DbErrorLike)}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleEditing = () => {
    setEditing((current) => !current);
    setMessage("");
  };
  const changeViewMode = (nextMode: PatientViewMode) => {
    setViewMode(nextMode);
    setSortOrder(defaultPatientSort[nextMode]);
  };
  const actions = (
    <div className="patient-workspace-actions">
      <AgeDisplayToggle checked={showKoreanAge} onChange={setShowKoreanAge} />
      <button
        className={editing ? "primary-button" : "outline-button"}
        onClick={toggleEditing}
      >
        편집
      </button>
      <button className="outline-button" onClick={() => onTab("input")}>
        + 환자 입력
      </button>
    </div>
  );
  const editPanel =
    editing && selectedPatient && draft ? (
      <section className="panel patient-edit-panel">
        <Title ey="SAMPLE INLINE EDITOR" title="환자 정보 바로 수정" />
        <p className="muted">
          환자 기본정보, 생체 데이터, 수액, 복약을 한 번에 수정하고 저장합니다.
          데이터만 저장됩니다.
        </p>
        <form className="data-form patient-edit-form" onSubmit={saveEdit}>
          <label>
            환자 선택
            <select
              value={editingPatientId}
              onChange={(event) => setEditingPatientId(event.target.value)}
            >
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {displayText(patient.display_name)} · {displayText(patient.room)}호 · {displayText(patient.bed)}번
                </option>
              ))}
            </select>
          </label>
          <span className="edit-form-spacer" />
          <label>
            환자 이름
            <input
              value={draft.display_name}
              onChange={(event) =>
                updateDraft("display_name", event.target.value)
              }
              required
            />
          </label>
          <label>
            생년월일
            <input
              type="date"
              value={draft.birth_date}
              onChange={(event) =>
                updateDraft("birth_date", event.target.value)
              }
            />
          </label>
          <label>
            병동
            <input
              value={draft.ward}
              onChange={(event) => updateDraft("ward", event.target.value)}
              required
            />
          </label>
          <label>
            병실
            <select
              value={draft.room}
              onChange={(event) => updateDraft("room", event.target.value)}
            >
              {roomDefinitions.map((room) => (
                <option key={room.room} value={room.room}>
                  {displayText(room.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            침상
            <input
              type="number"
              min="1"
              max="6"
              value={draft.bed}
              onChange={(event) => updateDraft("bed", event.target.value)}
              required
            />
          </label>
          <label>
            상태
            <select
              value={draft.status}
              onChange={(event) => updateDraft("status", event.target.value)}
            >
              <option>입원</option>
              <option>전원</option>
              <option>퇴원</option>
            </select>
          </label>
          <label className="full">
            특이사항
            <textarea
              value={draft.emergency_note}
              onChange={(event) =>
                updateDraft("emergency_note", event.target.value)
              }
            />
          </label>
          <div className="edit-section-label full">활력징후</div>
          <label>
            체온(°C)
            <input
              type="number"
              step="0.1"
              value={draft.temperature_c}
              onChange={(event) =>
                updateDraft("temperature_c", event.target.value)
              }
            />
          </label>
          <label>
            수축기 혈압
            <input
              type="number"
              value={draft.systolic_bp}
              onChange={(event) =>
                updateDraft("systolic_bp", event.target.value)
              }
            />
          </label>
          <label>
            이완기 혈압
            <input
              type="number"
              value={draft.diastolic_bp}
              onChange={(event) =>
                updateDraft("diastolic_bp", event.target.value)
              }
            />
          </label>
          <label>
            맥박
            <input
              type="number"
              value={draft.pulse}
              onChange={(event) => updateDraft("pulse", event.target.value)}
            />
          </label>
          <label>
            산소포화도(%)
            <input
              type="number"
              step="0.1"
              value={draft.oxygen_saturation}
              onChange={(event) =>
                updateDraft("oxygen_saturation", event.target.value)
              }
            />
          </label>
          <label className="full">
            활력징후 메모
            <input
              value={draft.vital_note}
              onChange={(event) =>
                updateDraft("vital_note", event.target.value)
              }
            />
          </label>
          <div className="edit-section-label full">수액</div>
          <label>
            수액명
            <input
              value={draft.fluid_name}
              onChange={(event) =>
                updateDraft("fluid_name", event.target.value)
              }
              placeholder="비워 두면 새 수액 기록을 만들지 않습니다."
            />
          </label>
          <label>
            총 용량(ml)
            <input
              type="number"
              min="0"
              value={draft.total_volume_ml}
              onChange={(event) =>
                updateDraft("total_volume_ml", event.target.value)
              }
            />
          </label>
          <label>
            남은 용량(ml)
            <input
              type="number"
              min="0"
              value={draft.remaining_volume_ml}
              onChange={(event) =>
                updateDraft("remaining_volume_ml", event.target.value)
              }
            />
          </label>
          <label>
            속도(ml/h)
            <input
              type="number"
              min="0"
              step="0.1"
              value={draft.rate_ml_per_hour}
              onChange={(event) =>
                updateDraft("rate_ml_per_hour", event.target.value)
              }
            />
          </label>
          <label>
            수액 상태
            <input
              value={draft.infusion_status}
              onChange={(event) =>
                updateDraft("infusion_status", event.target.value)
              }
            />
          </label>
          <label>
            수액 메모
            <input
              value={draft.infusion_note}
              onChange={(event) =>
                updateDraft("infusion_note", event.target.value)
              }
            />
          </label>
          <div className="edit-section-label full">복약</div>
          <label>
            약품명
            <input
              value={draft.medication_name}
              onChange={(event) =>
                updateDraft("medication_name", event.target.value)
              }
              placeholder="비워 두면 새 복약 기록을 만들지 않습니다."
            />
          </label>
          <label>
            용량
            <input
              value={draft.dose}
              onChange={(event) => updateDraft("dose", event.target.value)}
            />
          </label>
          <label>
            투여 경로
            <input
              value={draft.route}
              onChange={(event) => updateDraft("route", event.target.value)}
            />
          </label>
          <label>
            일정
            <input
              value={draft.schedule_text}
              onChange={(event) =>
                updateDraft("schedule_text", event.target.value)
              }
            />
          </label>
          <label>
            복약 상태
            <input
              value={draft.medication_status}
              onChange={(event) =>
                updateDraft("medication_status", event.target.value)
              }
            />
          </label>
          <label>
            복약 메모
            <input
              value={draft.medication_note}
              onChange={(event) =>
                updateDraft("medication_note", event.target.value)
              }
            />
          </label>
          <div className="full form-actions">
            <button className="primary-button" disabled={saving}>
              {displayText(saving ? "저장 중…" : "SAMPLE 정보 저장")}
            </button>
            {message && (
              <span
                className={
                  message.includes("실패") ? "form-error" : "form-success"
                }
              >
                {displayText(message)}
              </span>
            )}
          </div>
        </form>
      </section>
    ) : null;
  const cards =
    viewMode === "patient" ? (
      <section
        className="patient-grid patient-mode-grid"
      >
        {sortedPatients.map((patient) => (
          <div
            className="patient-drag-item"
            key={patient.id}
          >
            {displayText(patientCard(patient))}
          </div>
        ))}
      </section>
    ) : (
      groups.map((group) => {
        const groupPatients = sortedPatients.filter((patient) =>
          viewMode === "room"
            ? `${patient.ward} · ${patient.room}호` === group
            : patient.ward === group,
        );
        return (
          <section className="panel patient-group" key={group}>
            <Title
              ey={viewMode === "room" ? "SAMPLE ROOM VIEW" : "SAMPLE WARD VIEW"}
              title={displayText(group)}
            />
            <div className="patient-grid">{displayText(groupPatients.map(patientCard))}</div>
          </section>
        );
      })
    );
  return (
    <section className="patient-workspace">
      <section className="panel">
        <Title
          ey="SAMPLE PATIENT WORKSPACE"
          title="환자 중심 작업공간"
          action={actions}
        />
        <p className="muted">
          기본정보, 활력징후, 투약·수액, 인수인계, 알림·조치 이력을 한 화면에서
          확인합니다. 총 {patients.length}명
        </p>
        <div
          className="view-mode-switch"
          role="group"
          aria-label="환자 표시 기준"
        >
          <span>보기 기준</span>
          {(
            [
              ["patient", "환자별"],
              ["room", "병실별"],
              ["ward", "병동별"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={viewMode === value ? "active" : ""}
              onClick={() => changeViewMode(value)}
            >
              {displayText(label)}
            </button>
          ))}
        </div>
        <div className="patient-sort-control">
          <label htmlFor="patient-sort-order">정렬 기준</label>
          <select
            id="patient-sort-order"
            aria-label={displayText(`${viewMode === "patient" ? "환자별" : viewMode === "room" ? "병실별" : "병동별"} 정렬 기준`)}
            value={activeSortOrder}
            onChange={(event) =>
              setSortOrder(event.target.value as PatientSortOrder)
            }
          >
            {activeSortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {displayText(option.label)}
              </option>
            ))}
          </select>
        </div>
      </section>
      {displayText(editPanel)}
      {message && !editPanel && (
        <div className="form-success workspace-message">{displayText(message)}</div>
      )}
      {displayText(cards)}
    </section>
  );
}

function ManagementWorkspace({
  onTab,
  fontScale,
  setFontScale,
}: {
  onTab: (tab: Tab) => void;
  fontScale: number;
  setFontScale: (value: number) => void;
}) {
  return (
    <section className="management-workspace">
      <section className="panel">
        <Title ey="SAMPLE MANAGEMENT WORKSPACE" title="관리 작업공간" />
        <p className="muted">
          환경설정과 데이터 작업 기능을 한곳에 모았습니다. 좌측 메뉴는 웹
          대시보드와 동일한 초록색 공통 사이드바를 사용합니다.
        </p>
        <div className="management-grid">
          <button className="setting-card" onClick={() => onTab("patients")}>
            <span className="setting-icon">
              <I n="patient" />
            </span>
            <div>
              <b>환자 중심 보기</b>
              <small>환자별·병실별·병동별 표시 기준을 선택합니다.</small>
            </div>
          </button>
          <button className="setting-card" onClick={() => onTab("input")}>
            <span className="setting-icon">
              <I n="plus" />
            </span>
            <div>
              <b>데이터 입력</b>
              <small>환자, 의사·간호사, 활력징후, 수액, 복약, 인수인계를 입력합니다.</small>
            </div>
          </button>
          <button className="setting-card" onClick={() => onTab("excel")}>
            <span className="setting-icon">▦</span>
            <div>
              <b>엑셀 작업공간</b>
              <small>
                데이터를 내보내고 저장된 작업 파일을 관리합니다.
              </small>
            </div>
          </button>
          <button
            className="setting-card"
            onClick={() => onTab("handoff-board")}
          >
            <span className="setting-icon">↔</span>
            <div>
              <b>교대 인수인계</b>
              <small>환자별 인수인계와 교대 상태를 확인합니다.</small>
            </div>
          </button>
        </div>
      </section>
      <section className="panel accessibility-panel">
        <Title ey="SAMPLE ACCESSIBILITY" title="접근성 설정" />
        <p className="muted">
          글자 크기는 헤더에서 분리해 이곳에서 조정합니다. 데스크톱과 모바일에
          동일하게 적용됩니다.
        </p>
        <label className="font-scale-setting" htmlFor="management-font-scale">
          <span>글자 크기</span>
          <output>{displayText(fontScale)}%</output>
          <input
            id="management-font-scale"
            type="range"
            min="100"
            max="140"
            step="1"
            value={fontScale}
            onChange={(event) => setFontScale(Number(event.target.value))}
          />
        </label>
      </section>
    </section>
  );
}

function DashboardPage({
  userId,
  userEmail,
  userUsername,
  onSignOut,
}: {
  userId: string;
  userEmail: string;
  userUsername: string;
  onSignOut: () => Promise<void>;
}) {
  const initialQrCode = useMemo(
    () =>
      typeof window === "undefined"
        ? ""
        : (new URLSearchParams(window.location.search).get("qr") ?? ""),
    [],
  );
  const [dark, setDark] = useState(false);
  const [tab, setTab] = useState<Tab>(()=>initialQrCode ? "qr" : typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('edge')?'camera':'main');
  const [query, setQuery] = useState("");
  const [searchPatientId, setSearchPatientId] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(true);
  // 데스크톱에서는 첫 화면부터 왼쪽 메뉴를 펼친다. 좁은 화면만 기존처럼
  // 접힌 상태로 시작해 콘텐츠 영역을 우선한다.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(min-width: 1101px)").matches,
  );
  const [currentTime, setCurrentTime] = useState("00시 00분 00초");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window === "undefined" ||
    window.matchMedia("(max-width: 1100px)").matches,
  );
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [fontScale, setFontScale] = useState(100);
  const appRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [store, setStore] = useState<Store>(emptyStore);
  const [db, setDb] = useState("소속 요양병원 확인 중");
  const loadGeneration=useRef(0);
  const [loading, setLoading] = useState(true);
  const [showKoreanAge, setShowKoreanAge] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const effectiveAdmin =
    isAdmin ||
    (userEmail.trim().toLowerCase() === ADMIN_EMAIL &&
      userUsername.trim().toLowerCase() === ADMIN_USERNAME);
  const selectedHospital = effectiveAdmin ? CAREFLOW_HOSPITAL.id : "";
  useEffect(() => {
    const updateCurrentTime = () => {
      const parts = new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date());
      const value = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? "00";
      const weekday = new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        weekday: "short",
      })
        .format(new Date())
        .replace("요일", "");
      setCurrentTime(
        `${value("year")}년 ${value("month")}월 ${value("day")}일 ${weekday}요일 ${value("hour")}시 ${value("minute")}분 ${value("second")}초`,
      );
    };

    updateCurrentTime();
    const timer = window.setInterval(updateCurrentTime, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const syncHeaderHeight = () => {
      appRef.current?.style.setProperty(
        "--careflow-header-height",
        `${Math.ceil(header.getBoundingClientRect().height)}px`,
      );
    };
    syncHeaderHeight();
    const observer = new ResizeObserver(syncHeaderHeight);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const root = appRef.current;
    if (!root) return;
    const scale = fontScale / 100;
    let frame = 0;
    const applyFontScale = () => {
      const elements = [
        root,
        ...Array.from(root.querySelectorAll<HTMLElement>("*")),
      ].filter(
        (element) =>
          !["SVG", "PATH", "IMG", "VIDEO", "CANVAS"].includes(element.tagName),
      );
      elements.forEach((element) => {
        element.style.removeProperty("font-size");
        element.style.removeProperty("line-height");
      });
      const baseStyles = elements.map((element) => {
        const computed = window.getComputedStyle(element);
        const lineHeight = computed.lineHeight.endsWith("px")
          ? Number.parseFloat(computed.lineHeight)
          : null;
        return {
          element,
          fontSize: Number.parseFloat(computed.fontSize),
          lineHeight,
        };
      });
      baseStyles.forEach(({ element, fontSize, lineHeight }) => {
        if (Number.isFinite(fontSize))
          element.style.fontSize = `${fontSize * scale}px`;
        if (lineHeight !== null && Number.isFinite(lineHeight))
          element.style.lineHeight = `${lineHeight * scale}px`;
      });
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(applyFontScale);
    };
    applyFontScale();
    const observer = new MutationObserver(schedule);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [fontScale]);
  const load = useCallback(async () => {
    const generation=++loadGeneration.current;
    const current=()=>generation===loadGeneration.current&&identityAuth?.currentUser?.uid===userId;
    try {
      const token=await identityAuth?.currentUser?.getIdToken();
      if(!token||identityAuth?.currentUser?.uid!==userId)throw Error('로그인이 필요합니다.');
      const response=await fetch(`${CARE_FLOW_API_URL}/api/dashboard${selectedHospital?`?hospitalId=${encodeURIComponent(selectedHospital)}`:''}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(12000)});
      const payload=await response.json();if(!current())return;
      if(!response.ok)throw Error(payload.error||'병원 자료를 읽지 못했습니다.');
      const nextStore = postgresStoreFromPayload(payload);
      try {
        const qrResponse=await fetch(`${CARE_FLOW_API_URL}/api/qr/tokens${selectedHospital?`?hospitalId=${encodeURIComponent(selectedHospital)}`:''}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(qrResponse.ok){const qrPayload=await qrResponse.json();nextStore.qrTokens=(qrPayload.tokens||[]).map((row:Record<string,unknown>)=>({id:String(row.id||''),patient_id:String(row.patient_id||''),token_code:String(row.token||''),token_hash:String(row.token_hash||''),revoked_at:typeof row.revoked_at==='string'?row.revoked_at:null,data_origin:'CLOUD_SQL',expires_at:typeof row.expires_at==='string'?row.expires_at:undefined}));}
      } catch { /* QR is unavailable until the backend migration and key are configured. */ }
      setStore(nextStore.patients.length ? nextStore : localSampleStore);
      setIsAdmin(payload.access?.isAdmin===true);
      const label=payload.access?.isAdmin?CAREFLOW_HOSPITAL.name:payload.access?.hospitalName;
      setDb(`${label||'소속 요양병원'} · ${nextStore.patients.length ? 'DB 연결됨' : 'SAMPLE 가상 환자 표시'}`);
    } catch(error) {
      if(!current())return;
      setStore(localSampleStore);
      setDb(error instanceof Error?error.message:'병원 자료를 읽지 못했습니다.');
    } finally {if(current())setLoading(false);}
  }, [userId,selectedHospital,effectiveAdmin]);
  useEffect(()=>{setStore(emptyStore);setLoading(true);void load();const timer=window.setInterval(()=>void load(),15000);return()=>{loadGeneration.current++;window.clearInterval(timer);};},[load]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel("careflow-sample-input-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "patients" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "staff" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "alarm_events" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vital_signs" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "infusion_records" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "medication_orders" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "handoff_notes" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sample_handoff_drafts" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sample_handoff_shift_states" },
        load,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "sample_therapy_schedule_entries",
        },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sample_billing_records" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sample_export_files" },
        load,
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load]);
  useEffect(() => {
    let mounted = true;
    const verifyAdmin = async () => {
      if (userEmail.trim().toLowerCase() !== ADMIN_EMAIL) {
        if (mounted) setIsAdmin(false);
        return;
      }
      try {
        const currentUser = identityAuth?.currentUser;
        const adminLoginMarker =
          typeof window !== "undefined"
            ? window.sessionStorage.getItem("careflow_admin_login")
            : null;
        const localAdminSession =
          currentUser?.email?.trim().toLowerCase() === ADMIN_EMAIL &&
          currentUser.emailVerified === true &&
          (userUsername.trim().toLowerCase() === ADMIN_USERNAME ||
            adminLoginMarker === ADMIN_USERNAME);
        if (mounted && localAdminSession) setIsAdmin(true);
        if (
          adminLoginMarker === ADMIN_USERNAME &&
          currentUser?.email?.trim().toLowerCase() === ADMIN_EMAIL &&
          currentUser.emailVerified === true &&
          currentUser.displayName?.trim().toLowerCase() !== ADMIN_USERNAME
        ) {
          await updateProfile(currentUser, { displayName: ADMIN_USERNAME });
          await currentUser.getIdToken(true);
        }
        const token = await identityAuth?.currentUser?.getIdToken();
        if (!token) throw new Error("Missing identity token");
        const response = await fetch(`${CARE_FLOW_API_URL}/api/admin/access`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (mounted) setIsAdmin(response.ok);
        if (mounted && !response.ok) {
          setIsAdmin(localAdminSession && response.status !== 403);
        }
      } catch {
        if (mounted) {
          const currentUser = identityAuth?.currentUser;
          const adminLoginMarker =
            typeof window !== "undefined"
              ? window.sessionStorage.getItem("careflow_admin_login")
              : null;
          setIsAdmin(
            currentUser?.email?.trim().toLowerCase() === ADMIN_EMAIL &&
              currentUser.emailVerified === true &&
              (userUsername.trim().toLowerCase() === ADMIN_USERNAME ||
                adminLoginMarker === ADMIN_USERNAME),
          );
        }
      }
    };
    void verifyAdmin();
    return () => {
      mounted = false;
    };
  }, [userId, userEmail, userUsername]);
  useEffect(() => {
    navRef.current
      ?.querySelector("button.active")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [tab]);
  const activeAlarms = useMemo(
    () => store.alarms.filter((alarm) => !alarm.acknowledged_at),
    [store.alarms],
  );
  const searchMatches = useMemo(() => searchPatients(store.patients, query), [store.patients, query]);
  const filteredPatients = searchPatientId ? searchMatches.filter((patient:Patient) => patient.id === searchPatientId) : searchMatches;
  const searchRooms = [...new Set(searchMatches.map((patient:Patient) => displayText(patient.room)))];
  // A desktop drawer is user-controlled: only its hamburger button can close it.
  // On narrow screens navigation still closes the overlay so the destination is usable.
  const go = (next: Tab, preserveDesktopDrawer = true) => {
    setTab(next);
    const shouldCloseDrawer =
      !preserveDesktopDrawer ||
      window.matchMedia("(max-width: 1100px)").matches;
    if (shouldCloseDrawer) {
      setMobileMenuOpen(false);
      setSidebarCollapsed(true);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const toggleSidebar = () => {
    setMobileMenuOpen((open) => {
      const nextOpen = !open;
      setSidebarCollapsed(!nextOpen);
      return nextOpen;
    });
  };
  const closeSidebar = () => {
    setMobileMenuOpen(false);
    setSidebarCollapsed(true);
  };
  const acknowledge = async (id: string) => {
    if (!supabase) {
      try {
        const token = await identityAuth?.currentUser?.getIdToken();
        if (!token) return;
        const response = await fetch(`${CARE_FLOW_API_URL}/api/alarms/${encodeURIComponent(id)}/acknowledge`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) await load();
      } catch {
        // Keep the alert visible when the server cannot confirm the update.
      }
      return;
    }
    const { error } = await supabase
      .from("alarm_events")
      .update({ acknowledged_at: new Date().toISOString() })
      .eq("id", id)
      .eq("data_origin", "SAMPLE");
    if (!error) await load();
  };
  const recordAction = async (id: string, outcome: string, note: string) => {
    try {
      const token = await identityAuth?.currentUser?.getIdToken();
      if (!token) return false;
      const response = await fetch(`${CARE_FLOW_API_URL}/api/alarms/${encodeURIComponent(id)}/action`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ outcome, note }),
      });
      if (!response.ok) return false;
      await load();
      return true;
    } catch {
      return false;
    }
  };
  return (
    <main
      ref={appRef}
      className={`${dark ? "app dark" : "app"} scale-${fontScale}${sidebarCollapsed ? " sidebar-collapsed" : ""}${mobileMenuOpen ? " menu-open" : ""}`}
    >
      <header
        ref={headerRef}
        className={`html-header${mobileMenuOpen ? " menu-open" : ""}${mobileSearchOpen ? " mobile-search-open" : ""}`}
      >
        <div className="mobile-brand-row">
          <button
            className="circle-btn mobile-menu-button"
            onClick={toggleSidebar}
            aria-expanded={mobileMenuOpen}
            aria-controls="sample-mobile-sidebar"
            aria-label={
              mobileMenuOpen
                ? "메뉴 바 접기"
                : "메뉴 바 펼치기"
            }
          >
            <svg className="menu-bars" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 6h14M5 12h14M5 18h14" />
            </svg>
          </button>
          <Logo dark={dark} onHomeClick={() => go("main")} />
        </div>
        <div className="html-actions">
          <label
            className={`search ${mobileSearchOpen ? "mobile-search-open" : ""}`}
          >
            <I n="search" />
            <input
              value={query}
              onChange={(event) => {setQuery(event.target.value);setSearchPatientId("");setSearchExpanded(true);}}
              onFocus={() => setSearchExpanded(true)}
              onKeyDown={(event) => {if(event.key==="Enter"&&query.trim()){event.preventDefault();go("patients");setSearchExpanded(false);}if(event.key==="Escape"){setQuery("");setSearchPatientId("");}}}
              type="search"
              aria-controls="patient-search-results"
              placeholder="병실 또는 환자 검색"
              aria-label="병실 또는 환자 검색"
            />
          </label>
          <button
            className="circle-btn mobile-search-toggle"
            onClick={() => setMobileSearchOpen((open) => !open)}
            aria-expanded={mobileSearchOpen}
            aria-label={displayText(mobileSearchOpen ? "SAMPLE 검색 닫기" : "SAMPLE 검색 열기")}
          >
            <I n="search" />
          </button>
          <button
            className="circle-btn"
            onClick={() => go("input")}
            aria-label="데이터 입력"
            title="환자·간호 데이터 입력"
            data-tooltip="환자·간호 데이터 입력"
          >
            <I n="plus" />
          </button>
          <button
            className="circle-btn theme-toggle"
            onClick={() => setDark(!dark)}
            aria-label="테마 전환"
            title={dark ? "라이트 테마로 전환" : "다크 테마로 전환"}
            data-tooltip={dark ? "라이트 테마로 전환" : "다크 테마로 전환"}
          >
            <I n={dark ? "sun" : "moon"} />
          </button>
          <button
            className="circle-btn bell-button"
            onClick={() => go("alarms")}
            aria-label="데이터 표"
            title="알림·데이터 표 보기"
            data-tooltip="알림·데이터 표 보기"
          >
            <I n="database" />
            {activeAlarms.length > 0 && <i className="bell-dot" />}
          </button>
          <button
            className="auth-user-chip account-user-button"
            title="계정 정보 관리"
            aria-label="계정 정보 관리"
            onClick={() => go("account")}
          >
            {userEmail}
          </button>
          <button
            className="circle-btn auth-logout-button"
            onClick={() => void onSignOut()}
            aria-label="로그아웃"
            title="로그아웃"
            data-tooltip="로그아웃"
          >
            <span className="logout-glyph" aria-hidden="true">⎋</span>
          </button>
        </div>
        <nav ref={navRef} className="html-nav">
          <button
            className={tab === "main" ? "active" : ""}
            onClick={() => go("main")}
          >
            웹 대시보드
          </button>
          <button
            className={tab === "camera" ? "active" : ""}
            onClick={() => go("camera")}
          >
            Camera
          </button>
        </nav>
        <nav className="mobile-reference-nav" aria-label="CareFlow 작업공간">
          {[
            { label: "Main", tab: "main" as Tab },
            { label: "Camera", tab: "camera" as Tab },
            { label: "Patients", tab: "patients" as Tab },
            { label: "Nurses", tab: "nurses" as Tab },
            { label: "Input", tab: "input" as Tab },
          ].map((item, index) => (
            <button
              key={item.label}
              className={tab === item.tab ? "active" : ""}
              onClick={() => go(item.tab)}
            >
              {displayText(item.label)}
            </button>
          ))}
        </nav>
        <div className="mobile-mode-banner" role="status">
          <span aria-hidden="true">●</span> 돌봄 모니터링
        </div>
      </header>
      <div className="app-body">
        <aside
          id="sample-mobile-sidebar"
          className={`html-sidebar ${mobileMenuOpen ? "mobile-open" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`}
        >
          <div className="sidebar-brand-row">
            <button
              className="circle-btn sidebar-menu-toggle"
              onClick={closeSidebar}
              aria-label="메뉴 바 닫기"
              title="메뉴 바 닫기"
            >
              <svg className="menu-bars" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M5 6h14M5 12h14M5 18h14" />
              </svg>
            </button>
            <Logo dark={dark} onHomeClick={() => go("main")} />
          </div>
          <div
            className="sidebar-control-actions"
            aria-label="CareFlow 빠른 작업"
          >
            <div className="sidebar-quick-actions-grid">
              <button
                className="circle-btn sidebar-input-button"
                onClick={() => go("input")}
                aria-label="데이터 입력"
                title="환자·간호 데이터 입력"
                data-tooltip="환자·간호 데이터 입력"
              >
                <I n="plus" />
              </button>
              <button
                className="circle-btn bell-button"
                onClick={() => go("alarms")}
                aria-label="알람센터"
                title="알람센터"
                data-tooltip="알람센터"
              >
                <I n="database" />
                {activeAlarms.length > 0 && <i className="bell-dot" />}
              </button>
              <button
                className="circle-btn auth-logout-button"
                onClick={() => void onSignOut()}
                aria-label="로그아웃"
                title="로그아웃"
                data-tooltip="로그아웃"
              >
                <span className="logout-glyph" aria-hidden="true">⎋</span>
              </button>
              <button
                className="circle-btn theme-toggle"
                onClick={() => setDark(!dark)}
                aria-label="테마 전환"
                title={dark ? "라이트 테마로 전환" : "다크 테마로 전환"}
                data-tooltip={dark ? "라이트 테마로 전환" : "다크 테마로 전환"}
              >
                <I n={dark ? "sun" : "moon"} />
              </button>
            </div>
            <button
              className="auth-user-chip account-user-button sidebar-account-button"
              title="계정 정보 관리"
              aria-label="계정 정보 관리"
              onClick={() => go("account")}
              style={{ fontSize: `${accountEmailFontSize(userEmail)}px` }}
            >
              {userEmail}
            </button>
          </div>
          <nav className="sidebar-top-nav" aria-label="CareFlow 상단 메뉴">
            <button
              className={tab === "main" ? "active" : ""}
              onClick={() => go("main", true)}
            >
              웹 대시보드
            </button>
          <button
            className={tab === "camera" ? "active" : ""}
            onClick={() => go("camera", true)}
          >
            Camera
          </button>
          </nav>
          <nav className="sidebar-menu" aria-label="CareFlow 메뉴">
            {sidebarItems.map((item) => (
              <button
                key={item.label}
                className={tab === item.tab ? "active" : ""}
                onClick={() => go(item.tab)}
              >
                {displayText(item.label)}
              </button>
            ))}
          </nav>
          <div className="sidebar-footer">
            <a
              className="sample-mode walkthrough-link"
              href="/walkthrough/index.html"
              target="_blank"
              rel="noopener noreferrer"
              title="더블클릭하여 웹사이트 시연 열기 (키보드: Enter)"
              onClick={(event) => { if (event.detail > 0) event.preventDefault(); }}
              onDoubleClick={(event) => {
                event.preventDefault();
                window.open(event.currentTarget.href, "_blank", "noopener,noreferrer");
              }}
            >
              <span aria-hidden="true" /> 돌봄 모니터링
            </a>
            <p>요양병원 안전·돌봄 모니터링</p>
          </div>
        </aside>
        <section className="content">
          <div className="page-context">
            <p className="eyebrow">
              <time dateTime={currentTime}>{currentTime}</time>
            </p>
            <h1>
              {displayText(tab === "main"
                ? "SAMPLE 실시간 안전 모니터링"
                : tab === "excel"
                  ? "SAMPLE 엑셀 작업공간"
                  : `SAMPLE ${labels[tab]}`)}
            </h1>
            <span>{displayText(db)} · 병원 돌봄 지원</span>
            {effectiveAdmin&&<span>병원 조회 {displayText(CAREFLOW_HOSPITAL.name)}</span>}
            <span className="page-privacy-note">
              실환자 정보는 저장하지 않습니다.
            </span>
          </div>
          <div className="dashboard">
            {query.trim()&&<section id="patient-search-results" className="patient-search-results panel" aria-label="병실·환자 검색 결과">
              <div className="patient-search-heading"><h2>검색 결과</h2><button type="button" onClick={()=>{setQuery("");setSearchPatientId("");setSearchExpanded(true);}}>검색 지우기</button></div>
              <p role="status">{loading?'환자 목록을 불러오는 중입니다.':`${displayText(query)} · 환자 ${searchMatches.length}명 · 병실 ${searchRooms.length}개`}</p>
              {!loading&&!searchMatches.length&&<p>일치하는 병실이나 환자가 없습니다. 이름 또는 병실 번호를 확인해 주세요.</p>}
              {!loading&&searchExpanded&&<><div className="search-room-results">{searchRooms.map(room=><button type="button" key={String(room)} onClick={()=>{setQuery(`${String(room).replace(/호(?:실)?$/, '')}호`);setSearchPatientId("");setSearchExpanded(false);go("patients");}}>{String(room).replace(/호(?:실)?$/, '')}호 · {searchMatches.filter((p:Patient)=>displayText(p.room)===room).length}명 보기</button>)}</div>
              <ul className="search-patient-results">{searchMatches.map((patient:Patient)=><li key={patient.id}><button type="button" onClick={()=>{setSearchPatientId(patient.id);setSearchExpanded(false);go("patients");}}><strong>{displayText(patient.display_name)}</strong><span>{displayText(patient.room).replace(/호(?:실)?$/, '')}호 · {displayText(patient.bed)} · 상세 보기</span></button></li>)}</ul></>}
              {!searchExpanded&&searchMatches.length>0&&<button type="button" onClick={()=>{setSearchPatientId("");setSearchExpanded(true);}}>검색 결과 목록 다시 보기</button>}
            </section>}
            {loading ? (
              <section className="panel empty">
                데이터를 불러오는 중입니다.
              </section>
            ) : (
              <Dashboard
                key={`${userId}:${selectedHospital}`}
                tab={tab}
                store={{ ...store, patients: filteredPatients }}
                allStore={store}
                activeAlarms={activeAlarms}
                onTab={go}
                onAck={acknowledge}
                onAction={recordAction}
                onSaved={load}
                initialQrCode={initialQrCode}
                fontScale={fontScale}
                setFontScale={setFontScale}
                userEmail={userEmail}
                userId={userId}
                onSignOut={onSignOut}
                showKoreanAge={showKoreanAge}
                setShowKoreanAge={setShowKoreanAge}
                isAdmin={effectiveAdmin}
              />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function FallAlertWorkspace({
  activeAlarms,
  onAlerts,
}: {
  activeAlarms: Alarm[];
  onAlerts: () => void;
}) {
  const edgeSession=useJetsonSession();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState(() => edgeSession.connection?'Jetson Nano':typeof window !== 'undefined'&&new URLSearchParams(window.location.search).get('edge')==='receive'?'Jetson Nano':typeof window !== "undefined" && new URLSearchParams(window.location.search).get("camera") === "receive" ? "스마트폰 카메라" : "SAMPLE 영상");
  const [jetsonCapture]=useState(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('edge')==='capture');
  const [roomCount,setRoomCount]=useState(()=>{const n=edgeSession.status?.config?.beds.length||(typeof window!=='undefined'?Number(new URLSearchParams(window.location.search).get('beds')):1);return [1,2,4,6].includes(n)?n:1;});
  const [roomId,setRoomId]=useState(()=>{const r=edgeSession.status?.config?.roomId||(typeof window!=='undefined'?new URLSearchParams(window.location.search).get('room')||'101':'101');return /^\d{1,4}$/.test(r)?r:'101';});
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [inputVersion, setInputVersion] = useState(0);
  const localFileUrl = useRef<string | null>(null);
  const [detectedAlert,setDetectedAlert]=useState(false);
  const [cameraState, setCameraState] = useState("연결 대기");
  const [cameraVisible, setCameraVisible] = useState(true);
  const [virtualView,setVirtualView]=useState<"ceiling"|"side"|"side-reverse">("ceiling");
  const [virtualScenes,setVirtualScenes]=useState<number[]>([]);
  const sources = ["SAMPLE 영상", "웹캠", "스마트폰 카메라", "Jetson Nano"];

  const stopBrowserCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startBrowserCamera = async (label: "웹캠") => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("브라우저 카메라를 사용할 수 없음");
      return;
    }
    try {
      stopBrowserCamera();
      if (videoRef.current) videoRef.current.removeAttribute("src");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setInputVersion((n) => n + 1);
      setCameraState(`${label} 연결됨`);
    } catch {
      setCameraState("카메라 권한 필요");
    }
  };

  useEffect(() => () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if(localFileUrl.current)URL.revokeObjectURL(localFileUrl.current);
  }, []);

  useEffect(()=>{if(edgeSession.connection){setSource('Jetson Nano');setCameraVisible(true);}},[edgeSession.connection]);

  const selectSource = (next: string) => {
    setInputVersion(n=>n+1);
    if(videoRef.current){videoRef.current.pause();videoRef.current.removeAttribute("src");videoRef.current.load();}
    setSource(next);
    if(next==='Jetson Nano'&&!edgeSession.connection)edgeSession.connect(defaultJetsonOrigin,'');
    setDetectedAlert(false);
    if (next === "웹캠") void startBrowserCamera(next);
    else {
      stopBrowserCamera();
      setCameraState(next === "SAMPLE 영상" ? "SAMPLE 영상 준비됨" : "연결 대기");
    }
  };

  const connectionControls = <>
          <div className="camera-controls"><button className="outline-button mini" type="button" onClick={() => setCameraVisible((visible) => !visible)}>{cameraVisible ? "화면 끄기" : "화면 켜기"}</button><span className="camera-privacy-note">{cameraVisible ? "화면 표시 중" : "화면만 숨김 · 연결 유지"}</span></div>
          <div className="camera-source-list" role="group" aria-label="카메라 선택">
            {sources.map((item) => <button key={item} className={source === item ? "active" : ""} onClick={() => selectSource(item)}>{displayText(item)}</button>)}
          </div>
          {source !== "Jetson Nano" && <>
          <div className="bed-buttons"><label>이 기기 카메라<select value={facing} onChange={e=>{stopBrowserCamera();setFacing(e.target.value as "user"|"environment");setInputVersion(n=>n+1);setCameraState("카메라 선택 후 연결 버튼을 눌러 주세요");}}><option value="environment">후면</option><option value="user">전면</option></select></label><label>시험 영상 열기<input type="file" accept="video/*" onChange={async e=>{const file=e.target.files?.[0];if(!file||!videoRef.current)return;stopBrowserCamera();if(localFileUrl.current)URL.revokeObjectURL(localFileUrl.current);localFileUrl.current=URL.createObjectURL(file);videoRef.current.src=localFileUrl.current;videoRef.current.loop=false;setSource("시험 MP4");setInputVersion(n=>n+1);try{await videoRef.current.play();setCameraState("미리 촬영한 영상 분석 입력");}catch{setCameraState("영상 재생 실패");}}}/></label></div>
          <details className="phone-connection-details" open={source === "스마트폰 카메라" || source === "스마트폰 수신"}><summary>스마트폰 카메라 연결 안내</summary><PhoneCamera videoRef={videoRef} source={source} visible={cameraVisible} onBeforeConnect={()=>{stopBrowserCamera();}} onConnected={()=>{setSource("스마트폰 수신");setCameraState("같은 계정 스마트폰 연결됨");setInputVersion(n=>n+1);}} /></details>
          </>}
          {source === "SAMPLE 영상" && roomCount===1 && <label className="camera-view-select">촬영 시점<select aria-label="가상 카메라 시점" value={virtualView} onChange={e=>{setVirtualView(e.target.value as "ceiling"|"side"|"side-reverse");setDetectedAlert(false);}}><option value="ceiling">천장 시점 · 기본</option><option value="side">측면 시점 · 정방향</option><option value="side-reverse">측면 시점 · 반대 방향</option></select><small>시점마다 침대 구역을 따로 저장합니다. 반대 방향은 좌우 반전입니다.</small></label>}
  </>;

  return (
    <section className="fall-alert-workspace" aria-label="낙상 감지 대시보드">
      <div className="panel room-setup"><h2>{jetsonCapture?'Jetson 촬영·감지':'병실 카메라'} · 카메라 1대로 다인실 보기</h2><div className="bed-buttons"><label>병실 번호<input value={roomId} inputMode="numeric" maxLength={4} onChange={e=>setRoomId(e.target.value.replace(/\D/g,'')||'1')}/></label><label>병실 크기<select value={roomCount} onChange={e=>{setRoomCount(Number(e.target.value));setInputVersion(n=>n+1);setDetectedAlert(false);}}>{[1,2,4,6].map(n=><option key={n} value={n}>{displayText(n)}인실</option>)}</select></label></div><p>{source==='Jetson Nano'?'웹캠 → 젯슨 YOLO11s-Pose 분석 → Tailscale → 이 웹사이트의 영상·알림. 젯슨에 저장된 침대 구역을 사용하며, 아래 화면에서 보정할 수 있습니다.':'카메라 → 이 촬영 기기의 자세 분석 → 알림 서버 → 수신 PC. 실제 감지는 사람 확인을 돕는 시연 기능입니다.'}</p></div>
      <div className={`fall-alert-banner${detectedAlert ? "" : " is-normal"}`}>
        <span className="fall-alert-icon" aria-hidden="true">!</span>
        <div><strong>{displayText(detectedAlert ? (source === "SAMPLE 영상" ? "가상 AI 시연 · 낙상 의심 알림" : "낙상 의심 알림") : "이 화면에서 새 낙상 의심 판정 없음")}</strong><small>사람이 확인하기 전까지는 낙상 의심 상태입니다.</small></div>
        <button onClick={onAlerts}>{detectedAlert ? "확인 필요" : "알림 기록 보기"}</button>
      </div>
      <div className="fall-alert-grid">
        <section className="panel camera-panel compact-camera-panel">
          <div className="panel-head"><div><span className="section-kicker">LIVE CAMERA</span><h2>카메라 화면</h2></div><span className="camera-status"><i /> {displayText(source==='Jetson Nano'?'아래 젯슨 연결 상태 확인':cameraState)}</span></div>
          {source==='Jetson Nano'&&<JetsonEdge connectionControls={connectionControls} key={`${roomId}:${roomCount}`} roomId={roomId} count={roomCount} visible={cameraVisible} onAlert={()=>setDetectedAlert(true)}/>}
          {<div hidden={source==='Jetson Nano'}><RoomAnalysis connectionControls={connectionControls} virtualScenes={virtualScenes} key={`${roomId}:${roomCount}`} visible={cameraVisible} videoRef={videoRef} sourceKey={`${source}:${facing}:${inputVersion}:${virtualView}`} roomId={roomId} count={roomCount} jetson={jetsonCapture} simulation={source==='SAMPLE 영상'} view={virtualView} onAlert={()=>setDetectedAlert(true)}>{source==='SAMPLE 영상'&&<VirtualCamera onScenes={setVirtualScenes} key={`${virtualView}:${roomCount}:${inputVersion}`} view={virtualView} count={roomCount} videoRef={videoRef} onReady={()=>setCameraState('가상 영상 연결됨')}/>}</RoomAnalysis></div>}
          <p className="camera-note">스마트폰은 촬영용 URL로, Jetson Nano는 등록된 Tailscale 계정으로 로그인하면 자동 연결됩니다. 장치가 없으면 시연 영상을 선택하세요.</p>
        </section>
        <div className="fall-side-stack">
          <section className="panel"><div className="panel-head"><div><span className="section-kicker">PATIENT / DEVICE</span><h2>환자·장치 상태</h2></div></div><div className="device-status-list"><div><b>101호</b><span className="state good">정상</span><small>카메라 01 · 온라인</small></div><div><b>102호</b><span className="state danger">낙상 의심</span><small>카메라 02 · 확인 필요</small></div><div><b>103호</b><span className="state">오프라인</span><small>카메라 03 · 연결 대기</small></div></div></section>
          <section className="panel"><div className="panel-head"><div><span className="section-kicker">FALL ALERT LOG</span><h2>낙상 알림 기록</h2></div><button className="text-button" onClick={onAlerts}>전체 보기 <I n="arrow" /></button></div><NoticeList alarms={activeAlarms.slice(0, 4)} patients={[]} onAck={() => undefined} userEmail="SAMPLE 사용자" /></section>
        </div>
      </div>
    </section>
  );
}

function CareFlowDesignDashboard({
  store,
  activeAlarms,
  onTab,
  showKoreanAge,
}: {
  store: Store;
  activeAlarms: Alarm[];
  onTab: (tab: Tab) => void;
  showKoreanAge: boolean;
}) {
  const jetson = useJetsonSession();
  const totalBeds = 24;
  const occupancy = Math.min(100, Math.round((store.patients.length / totalBeds) * 100));
  const wards = Array.from(new Set(store.patients.map((patient) => patient.ward).filter(Boolean)));
  const today = new Date();
  const todayAlerts = store.alarms.filter((alarm) => {
    const date = new Date(alarm.occurred_at);
    return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
  });
  const pendingToday = todayAlerts.filter((alarm) => !alarm.acknowledged_at);
  const safetyScore = Math.max(0, 100 - pendingToday.length * 12);
  const colors = ["violet", "cyan", "yellow", "orange", "pink"];
  return (
    <section className="design-dashboard" aria-label="CareFlow 운영 대시보드">
      <div className="design-welcome">
        <div><span className="section-kicker">CARE MONITORING · </span><h2>Dashboard</h2><p>환자와 병동의 안전 상태를 한눈에 확인하세요.</p></div>
        <button className="design-primary" onClick={() => onTab("camera")}><span>＋</span> Camera 열기</button>
        <button className="design-outline" onClick={() => onTab("input")}>데이터 입력</button>
      </div>
      <div className="design-kpis">
        <article className="design-kpi featured"><span>전체 환자</span><strong>{store.patients.length}</strong><small>현재 등록 환자</small></article>
        <article className="design-kpi"><span>활성 낙상 알림</span><strong>{activeAlarms.length}</strong><small>확인 필요</small></article>
        <article className="design-kpi"><span>운영 병동</span><strong>{wards.length}</strong><small>등록 환자 기준</small></article>
        <article className="design-kpi"><span>병상 사용률</span><strong>{displayText(occupancy)}%</strong><small>총 {displayText(totalBeds)}병상</small></article>
      </div>
      <div className="design-columns">
        <section className="design-card analytics-card"><div className="design-card-head"><h3>병동 운영 현황</h3><button onClick={() => onTab("patients")}>환자 목록 ↗</button></div><div className="design-bars">{wards.map((ward, index) => {const wardPatients=store.patients.filter(patient=>patient.ward===ward);const wardAlerts=activeAlarms.filter(alarm=>wardPatients.some(patient=>patient.id===alarm.patient_id));return <div className="design-bar-item" key={ward}><div className={`design-bar bar-${index}`} style={{height: `${Math.max(12,Math.min(100,Math.round(wardPatients.length/Math.max(1,store.patients.length)*100)))}%`}} title={`환자 ${wardPatients.length}명 · 미확인 낙상 알림 ${wardAlerts.length}건`} /><span>{displayText(ward.replace("병동", ""))}</span>{wardAlerts.length>0&&<small role="alert">낙상 {wardAlerts.length}건</small>}</div>})}{!wards.length&&<p className="design-empty">환자 자료를 불러오면 병동별 운영 상태가 표시됩니다.</p>}</div><div className="design-legend"><span><i className="legend-green"/> 등록 환자 분포</span><span><i className="legend-dark"/> 낙상 알림 확인 필요</span></div></section>
        <section className="design-card reminder-card"><div className="design-card-head"><h3>젯슨 카메라 상태</h3><button onClick={() => onTab("camera")}>카메라 화면 ↗</button></div>{jetson.cameras.length?jetson.cameras.map(camera=><div className="design-patient" key={camera.cameraId}><i className={`patient-dot ${camera.state==='active'?'cyan':'orange'}`}/><span><b>{displayText(camera.cameraLabel||camera.cameraId)} · {displayText(camera.config?.roomId||'병실 미설정')}호</b><small>{displayText(camera.modelFile||camera.models?.pose||'모델 상태 확인 중')}</small></span><em>{camera.state==='active'?'온라인':'점검 필요'}</em></div>):<><strong>{jetson.fresh?'Jetson 분석 상태 수신 중':'Jetson 연결 대기'}</strong><p>{displayText(jetson.message||'카메라·분석 연결 상태를 확인합니다.')}</p></>}<button className="design-primary full" onClick={() => onTab("camera")}>실시간 영상 확인</button></section>
        <section className="design-card patient-summary"><div className="design-card-head"><h3>최근 환자</h3><button onClick={() => onTab("patients")}>전체 보기 ↗</button></div>{store.patients.slice(0, 5).map((patient, index) => <button className="design-patient" key={patient.id} onClick={() => onTab("patients")}><i className={`patient-dot ${colors[index % colors.length]}`}/><span><b>{displayText(patient.display_name)}</b><small>{displayText(patient.ward)} · {displayText(patient.room)} · {displayText(patient.bed)}</small></span><em>{activeAlarms.some(a => a.patient_id === patient.id) ? "주의" : "정상"}</em></button>)}{!store.patients.length && <p className="design-empty">표시할 환자가 없습니다.</p>}</section>
        <section className="design-card progress-card"><div className="design-card-head"><h3>오늘의 안전 지표</h3><span className="design-date">낙상 의심 {todayAlerts.length}건</span></div><div className="ring-progress" style={{"--progress": `${safetyScore}%`} as React.CSSProperties}><strong>{displayText(safetyScore)}<small>%</small></strong></div><div className="design-legend"><span><i className="legend-green"/> 확인 완료 {todayAlerts.length-pendingToday.length}건</span><span><i className="legend-light"/> 확인 대기 {pendingToday.length}건</span></div>{todayAlerts.length>0&&<button className="design-primary full" onClick={()=>onTab("alarms")}>오늘 낙상 알림 확인</button>}</section>
      </div>
    </section>
  );
}

function AccountWorkspace({
  userId,
  userEmail,
  isAdmin,
  onSignOut,
}: {
  userId: string;
  userEmail: string;
  isAdmin: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const canManageAdmin =
    isAdmin ||
    (userEmail.trim().toLowerCase() === ADMIN_EMAIL &&
      username.trim().toLowerCase() === ADMIN_USERNAME);

  useEffect(() => {
    let mounted = true;
    const loadProfile = async () => {
      const firebaseName = identityAuth?.currentUser?.displayName ?? "";
      const isConfiguredAdmin = userEmail.trim().toLowerCase() === ADMIN_EMAIL;
      try {
        const token = await identityAuth?.currentUser?.getIdToken();
        if (!token) throw new Error("로그인 세션이 없습니다.");
        const response = await fetch(`${CARE_FLOW_API_URL}/api/account/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 404 && isConfiguredAdmin) {
          setDisplayName(firebaseName || ADMIN_USERNAME);
          setUsername(ADMIN_USERNAME);
          return;
        }
        const result = (await response.json()) as { profile?: { display_name?: string; username?: string }; error?: string };
        if (!response.ok || !result.profile) throw new Error(result.error ?? "프로필 조회에 실패했습니다.");
        if (!mounted) return;
        setDisplayName(result.profile.display_name ?? firebaseName ?? userEmail.split("@")[0]);
        setUsername(result.profile.username ?? (isConfiguredAdmin ? ADMIN_USERNAME : firebaseName));
      } catch (error) {
        if (mounted) {
          setMessage(`프로필 조회 실패: ${formatDbError(error)}`);
          setDisplayName(firebaseName || userEmail.split("@")[0]);
          setUsername(isConfiguredAdmin ? ADMIN_USERNAME : firebaseName);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadProfile();
    return () => {
      mounted = false;
    };
  }, [userEmail, userId]);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = displayName.trim();
    const normalizedUsername = username.trim();
    if (!normalizedName) {
      setMessage("표시 이름을 입력해 주세요.");
      return;
    }
    if (!usernamePattern.test(normalizedUsername)) {
      setMessage("아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
      return;
    }
    setSavingProfile(true);
    setMessage("");
    try {
      const token = await identityAuth?.currentUser?.getIdToken();
      if (!token) throw new Error("로그인 세션이 없습니다.");
      const response = await fetch(`${CARE_FLOW_API_URL}/api/account/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ displayName: normalizedName, username: normalizedUsername }),
      });
      const result = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error ?? "프로필 저장에 실패했습니다.");
      if (typeof window !== "undefined" && userEmail.trim().toLowerCase() === ADMIN_EMAIL && normalizedUsername.toLowerCase() === ADMIN_USERNAME) {
        window.sessionStorage.setItem("careflow_admin_login", ADMIN_USERNAME);
      }
      setMessage("계정 기본 정보가 PostgreSQL careflow에 저장되었습니다.");
    } catch (error) {
      setMessage(`프로필 저장 실패: ${formatAuthError(error as DbErrorLike)}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      setMessage("새 비밀번호는 8자 이상 입력해 주세요.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("새 비밀번호가 서로 일치하지 않습니다.");
      return;
    }
    setSavingPassword(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingPassword(false);
    if (error) {
      setMessage(`비밀번호 변경 실패: ${formatAuthError(error)}`);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setMessage("비밀번호가 변경되었습니다.");
  };

  return (
    <section className="account-workspace">
      <section className="panel">
        <Title ey="SAMPLE ACCOUNT" title="계정 관리" />
        <p className="muted">
          Dashboard2 전용 계정 정보와 보안 설정을 관리합니다. 원본 CareFlow
          사이트와 계정·DB를 공유하지 않습니다.
        </p>
      </section>
      {loading ? (
        <section className="panel empty">
          계정 정보를 불러오는 중입니다.
        </section>
      ) : (
        <div className="account-grid">
          <section className="panel">
            <Title ey="SAMPLE PROFILE" title="기본 정보" />
            <form className="data-form account-form" onSubmit={saveProfile}>
              <label>
                이메일 주소
                <input type="email" value={userEmail} readOnly disabled />
                <small className="account-field-help">
                  이메일 주소는 로그인 계정 식별 정보이며 이 화면에서는 읽기
                  전용입니다.
                </small>
              </label>
              <label>
                표시 이름
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  maxLength={80}
                  required
                />
              </label>
              <label>
                아이디
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  minLength={4}
                  maxLength={20}
                  pattern="[A-Za-z0-9_]{4,20}"
                  required
                />
                <small className="account-field-help">
                  영문·숫자·밑줄(_) 4~20자
                </small>
              </label>
              <div className="form-actions">
                <button className="primary-button" disabled={savingProfile}>
                  {savingProfile ? "저장 중…" : "기본 정보 저장"}
                </button>
              </div>
            </form>
          </section>
          <section className="panel">
            <Title ey="SAMPLE SECURITY" title="비밀번호 변경" />
            <p className="muted">새 비밀번호는 8자 이상으로 입력해 주세요.</p>
            <form className="data-form account-form" onSubmit={savePassword}>
              <label>
                새 비밀번호
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <label>
                새 비밀번호 확인
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <div className="form-actions">
                <button className="primary-button" disabled={savingPassword}>
                  {savingPassword ? "변경 중…" : "비밀번호 변경"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {message && (
        <p
          className={
            message.includes("실패")
              ? "form-error account-message"
              : "form-success account-message"
          }
          role="status"
          aria-live="polite"
        >
          {displayText(message)}
        </p>
      )}
      {isAdmin && <AdminWorkspace userId={userId} />}
      {!isAdmin && canManageAdmin && <AdminWorkspace userId={userId} />}
      <section className="panel account-danger-zone">
        <Title ey="SAMPLE SESSION" title="세션 관리" />
        <p className="muted">
          현재 브라우저의 Dashboard2 로그인 세션을 종료합니다.
        </p>
        <button
          className="outline-button account-signout-button"
          onClick={() => void onSignOut()}
        >
          로그아웃
        </button>
      </section>
    </section>
  );
}

type AllowlistEntry = {
  id: string;
  email: string;
  active: boolean;
  created_at: string;
};

type ManagedAccount = {
  id: string;
  email: string;
  email_confirmed_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  username: string;
  display_name: string;
  role: string;
  banned: boolean;
  hospital_domain_id?: string | null;
  hospital_name?: string | null;
  staff_role?: string | null;
};

async function careFlowAdminFetch(path: string, init: RequestInit = {}) {
  const token = await identityAuth?.currentUser?.getIdToken();
  if (!token) throw new Error("관리자 인증 세션이 없습니다.");
  return fetch(`${CARE_FLOW_API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
}

function AdminWorkspace({ userId }: { userId: string }) {
  const [entries, setEntries] = useState<AllowlistEntry[]>([]);
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [accountMessage, setAccountMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await careFlowAdminFetch("/api/admin/signup-allowlist");
      const data = (await response.json()) as { entries?: AllowlistEntry[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "허용 목록을 조회하지 못했습니다.");
      setEntries(data.entries ?? []);
    } catch (error) {
      setMessage(`허용 목록 조회 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
    }
  }, []);
  const loadAccounts = useCallback(async () => {
    try {
      const response = await careFlowAdminFetch("/api/admin/accounts");
      const data = (await response.json()) as { accounts?: ManagedAccount[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "계정 현황을 조회하지 못했습니다.");
      setAccounts(data.accounts ?? []);
    } catch (error) {
      setAccountMessage(`계정 현황 조회 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadAccounts(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAccounts]);
  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const normalized = email.trim().toLowerCase();
    if (!emailPattern.test(normalized)) {
      setMessage("유효한 이메일 주소를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await careFlowAdminFetch("/api/admin/signup-allowlist", {
        method: "POST",
        body: JSON.stringify({ email: normalized }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "허용 목록을 변경하지 못했습니다.");
    } catch (error) {
      setMessage(`추가 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
      return;
    } finally {
      setBusy(false);
    }
    setEmail("");
    setMessage("회원가입 허용 이메일을 추가했습니다.");
    await load();
  };
  const toggle = async (entry: AllowlistEntry) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await careFlowAdminFetch(`/api/admin/signup-allowlist/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !entry.active }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "허용 목록을 변경하지 못했습니다.");
    } catch (error) {
      setMessage(`변경 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
      return;
    } finally {
      setBusy(false);
    }
    await load();
  };
  const edit = async (entry: AllowlistEntry) => {
    if (entry.email.toLowerCase() === ADMIN_EMAIL) return;
    const nextEmail = window.prompt(
      "변경할 이메일 주소를 입력해 주세요.",
      entry.email,
    )
      ?.trim()
      .toLowerCase();
    if (!nextEmail || nextEmail === entry.email.toLowerCase()) return;
    if (!emailPattern.test(nextEmail)) {
      setMessage("유효한 이메일 주소를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await careFlowAdminFetch(
        `/api/admin/signup-allowlist/${entry.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ email: nextEmail }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(data.error ?? "허용 이메일을 변경하지 못했습니다.");
      setMessage("회원가입 허용 이메일을 변경했습니다.");
      await load();
    } catch (error) {
      setMessage(
        `편집 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`,
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async (entry: AllowlistEntry) => {
    if (
      !window.confirm(`${entry.email}을(를) 가입 허용 목록에서 삭제할까요?`)
    )
      return;
    setBusy(true);
    setMessage("");
    try {
      const response = await careFlowAdminFetch(`/api/admin/signup-allowlist/${entry.id}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "허용 목록을 삭제하지 못했습니다.");
    } catch (error) {
      setMessage(`삭제 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
      return;
    } finally {
      setBusy(false);
    }
    setMessage("회원가입 허용 이메일을 삭제했습니다.");
    await load();
  };
  const accountAction = async (account: ManagedAccount, action: "set_ban" | "delete") => {
    if (account.id === userId || account.role === "admin") return;
    if (action === "delete" && !window.confirm(`${account.email} 계정을 삭제할까요?`)) return;
    setAccountBusy(true);
    setAccountMessage("");
    try {
      const response = await careFlowAdminFetch(`/api/admin/accounts/${account.id}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        ...(action === "set_ban" ? { body: JSON.stringify({ banned: !account.banned }) } : {}),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.message ?? data.error ?? "요청을 처리하지 못했습니다.");
      setAccountMessage(data.message ?? "계정 정보를 변경했습니다.");
    } catch (error) {
      setAccountMessage(`계정 작업 실패: ${error instanceof Error ? error.message : "요청을 처리하지 못했습니다."}`);
      return;
    } finally {
      setAccountBusy(false);
    }
    await loadAccounts();
  };
  return (
    <section className="admin-workspace">
      <HospitalAssignments accounts={accounts} request={careFlowAdminFetch} reload={loadAccounts} />
      <section className="panel">
        <Title ey="CAREFLOW ADMIN" title="관리자 모드" />
        <p className="muted">
          관리자 계정으로 로그인한 경우에만 이 화면이 표시됩니다. 승인 목록에
          등록된 이메일만 회원가입할 수 있습니다.
        </p>
      </section>
      <section className="panel">
        <Title ey="SIGNUP ALLOWLIST" title="회원가입 허용 이메일 관리" />
        <form className="data-form admin-allowlist-form" onSubmit={add}>
          <label>
            허용할 이메일 주소
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              required
            />
          </label>
          <div className="form-actions">
            <button className="primary-button" disabled={busy}>
              {busy ? "처리 중…" : "허용 목록에 추가"}
            </button>
          </div>
        </form>
        <p className="form-help">가입 전 이메일도 바로 추가할 수 있습니다. 추가한 이메일로 회원가입 후 이메일 인증을 진행해 주세요.</p>
        {message && (
          <p
            className={message.includes("실패") ? "form-error" : "form-success"}
            role="status"
          >
            {displayText(message)}
          </p>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>이메일</th>
                <th>상태</th>
                <th>관리</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.email}</td>
                  <td>
                    <span className={`state ${entry.active ? "good" : "warn"}`}>
                      {entry.active ? "가입 허용" : "일시 중지"}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="outline-button"
                        disabled={
                          busy || entry.email.toLowerCase() === ADMIN_EMAIL
                        }
                        onClick={() => void toggle(entry)}
                      >
                        {entry.active ? "중지" : "허용"}
                      </button>
                      <button
                        className="outline-button"
                        disabled={
                          busy || entry.email.toLowerCase() === ADMIN_EMAIL
                        }
                        onClick={() => void edit(entry)}
                      >
                        이메일 편집
                      </button>
                      <button
                        className="danger-button"
                        disabled={
                          busy ||
                          entry.email.toLowerCase() ===
                            "yangjeehoo0925@gmail.com"
                        }
                        onClick={() => void remove(entry)}
                      >
                        삭제
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={3}>등록된 허용 이메일이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <Title ey="REGISTERED ACCOUNTS" title="회원가입 계정 현황" />
        <p className="muted">
          인증 완료 여부, 아이디, 권한, 최근 로그인 상태를 확인하고 일반 계정을 정지하거나 삭제할 수 있습니다.
          관리자 계정은 이 화면에서 변경할 수 없습니다.
        </p>
        {accountMessage && (
          <p className={accountMessage.includes("실패") ? "form-error" : "form-success"} role="status">
            {displayText(accountMessage)}
          </p>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>이메일</th>
                <th>아이디</th>
                <th>상태</th>
                <th>최근 로그인</th>
                <th>관리</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => {
                const protectedAccount = account.id === userId || account.role === "admin";
                return (
                  <tr key={account.id}>
                    <td>{account.email}</td>
                    <td>{account.username || "-"}</td>
                    <td>
                      <div className="row-actions">
                        <span className={`state ${account.email_confirmed_at ? "good" : "warn"}`}>
                          {account.email_confirmed_at ? "인증 완료" : "인증 대기"}
                        </span>
                        {account.banned && <span className="state warn">로그인 정지</span>}
                      </div>
                    </td>
                    <td>{displayText(account.last_sign_in_at ? new Date(account.last_sign_in_at).toLocaleString("ko-KR") : "로그인 기록 없음")}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="outline-button"
                          disabled={accountBusy || protectedAccount}
                          onClick={() => void accountAction(account, "set_ban")}
                        >
                          {account.banned ? "정지 해제" : "로그인 정지"}
                        </button>
                        <button
                          className="danger-button"
                          disabled={accountBusy || protectedAccount}
                          onClick={() => void accountAction(account, "delete")}
                        >
                          삭제
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {accounts.length === 0 && (
                <tr><td colSpan={5}>등록된 계정이 없습니다.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

function AlertSettingsWorkspace() {
  const {sound, enableSound, connection, setMessage} = useJetsonSession();
  return <section className="panel" aria-label="알림 설정">
    <Title ey="ALERT SETTINGS" title="알림 설정" />
    <p className="muted">낙상 의심 사건이 확인되면 이 웹사이트를 열어 둔 기기에서 경고창과 사이렌을 재생합니다. 브라우저 보안상 아래 버튼을 한 번 눌러 소리를 허용해야 합니다.</p>
    <div className="form-actions">
      <button className="primary-button" type="button" onClick={()=>{enableSound();setMessage('알림음 허용을 요청했습니다. 젯슨 연결 후 낙상 의심 사건에서 사이렌이 재생됩니다.');}}>{sound?'알림음 허용됨':'알림음 허용하기'}</button>
    </div>
    <p role="status">현재 상태: {sound?'사이렌 사용 가능':'사용자 허용 필요'} · 젯슨 연결: {connection?'연결됨':'연결 대기'}</p>
    <p className="muted">알림 기록에서 사건별 확인 버튼을 눌러 조치 여부를 관리할 수 있습니다. 소리 허용은 브라우저별·기기별로 한 번씩 필요합니다.</p>
  </section>;
}

function Dashboard({
  tab,
  store,
  allStore,
  activeAlarms,
  onTab,
  onAck,
  onAction,
  onSaved,
  initialQrCode,
  fontScale,
  setFontScale,
  userEmail,
  userId,
  onSignOut,
  showKoreanAge,
  setShowKoreanAge,
  isAdmin = false,
}: {
  tab: Tab;
  store: Store;
  allStore: Store;
  activeAlarms: Alarm[];
  onTab: (tab: Tab) => void;
  onAck: (id: string) => void;
  onAction: (id: string, outcome: string, note: string) => Promise<boolean>;
  onSaved: () => Promise<void>;
  initialQrCode?: string;
  fontScale: number;
  setFontScale: (value: number) => void;
  userEmail: string;
  userId: string;
  onSignOut: () => Promise<void>;
  showKoreanAge: boolean;
  setShowKoreanAge: (value: boolean) => void;
  isAdmin?: boolean;
}) {
  const [inputKind, setInputKind] = useState<InputKind>("patient");
  const [dataKind, setDataKind] = useState<DataKind>("patients");
  const [selectedWardMap, setSelectedWardMap] = useState("1병동");
  const latest = <T extends { patient_id: string }>(
    rows: T[],
    patientId: string,
  ) => rows.find((row) => row.patient_id === patientId);
  const rooms = roomDefinitions.map((definition) => ({
    ...definition,
    count: allStore.patients.filter(
      (patient) => patient.room === definition.room,
    ).length,
    risk: activeAlarms.some(
      (alarm) =>
        allStore.patients.find((patient) => patient.id === alarm.patient_id)
          ?.room === definition.room,
    )
      ? "danger"
      : "good",
  }));
  const activeWardMap = wardMapDefinitions.find((ward) => ward.id === selectedWardMap) ?? wardMapDefinitions[0];
  const roomCards = (
    <div className="zone-grid">
      {rooms.map((room) => (
        <button
          type="button"
          className="zone-card"
          key={room.room}
          onClick={() => onTab("records")}
        >
          <span className={`zone-icon ${room.risk}`}>
            <I n="home" />
          </span>
          <div>
            <b>{displayText(room.label)}</b>
            <small className="zone-card-detail">
              <span>환자 {room.count}/{room.beds}명</span>
              <span>센서</span>
            </small>
          </div>
          <span className={`state ${room.risk}`}>
            {displayText(room.risk === "danger" ? "SAMPLE 주의" : "SAMPLE 정상")}
          </span>
        </button>
      ))}
    </div>
  );
  const floorMap = (
    <section className="panel floor-map">
      <Title ey="SAMPLE FLOOR MAP" title="2D 병동 지도" />
      <p className="muted">
        병동을 선택하면 해당 병동의 2D 배치와 병실 상태를 확인할 수 있습니다.
      </p>
      <p className="ward-map-summary">4인실 3개 · 6인실 2개 · 총 24병상</p>
      <div className="ward-map-tabs" role="tablist" aria-label="병동 지도 선택">
        {wardMapDefinitions.map((ward) => (
          <button
            key={ward.id}
            type="button"
            role="tab"
            aria-selected={activeWardMap.id === ward.id}
            className={activeWardMap.id === ward.id ? "active" : ""}
            onClick={() => setSelectedWardMap(ward.id)}
          >
            {displayText(ward.label)}
          </button>
        ))}
      </div>
      <div className="map-legend">
        <span>
          <i className="legend-dot good" />
          정상
        </span>
        <span>
          <i className="legend-dot warn" />
          주의
        </span>
        <span>
          <i className="legend-dot danger" />
          낙상위험
        </span>
      </div>
      <div className="ward-map-canvas" aria-label={displayText(`${activeWardMap.label} SAMPLE 2D 지도`)}>
        <div className="ward-map-corridor" aria-hidden="true" />
        <div className="ward-map-room-grid">
          {activeWardMap.rooms.map((room) => {
            const roomInfo = rooms.find((item) => item.room.endsWith(room.replace("호", "")));
            const roomPatients = allStore.patients
              .filter((patient) => patient.room.endsWith(room.replace("호", "")))
              .sort((a, b) => a.bed.localeCompare(b.bed, undefined, { numeric: true }));
            return (
              <button
                key={room}
                type="button"
                className={`ward-map-room ${roomInfo?.risk === "danger" ? "danger" : ""}`}
                onClick={() => onTab("records")}
                aria-label={displayText(`${activeWardMap.label} ${room} SAMPLE 병실 보기`)}
              >
                <b>{displayText(room)}</b>
                <small>{displayText(roomInfo ? `SAMPLE ${roomInfo.count}/${roomInfo.beds}명` : "SAMPLE 상태 확인")}</small>
                <span className="ward-map-patients" aria-label={displayText(`${room} SAMPLE 환자 ${roomPatients.length}명`)}>
                  {roomPatients.map((patient) => (
                    <span className="ward-map-patient" key={patient.id} title={displayText(`${patient.display_name} · ${patient.bed}번`)}>
                      <I n="user" />
                      <span>{displayText(patient.bed.replace(/\D/g, ""))}번</span>
                    </span>
                  ))}
                  {!roomPatients.length && <span className="ward-map-empty">빈 침상</span>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="ward-map-service nurse-station">{displayText(activeWardMap.nurseStation)}</div>
        <div className="ward-map-service">공용 휴게실</div>
        <div className="ward-map-entrance">입구 · 엘리베이터</div>
      </div>
      <p className="map-footnote">실제 도면·위치 기반 인터랙션은 발표 범위에서 제외됩니다.</p>
    </section>
  );
  if (tab === "qr")
    return (
      <QrWorkspace
        patients={allStore.patients}
        tokens={allStore.qrTokens}
        vitals={allStore.vitals}
        infusions={allStore.infusions}
        medications={allStore.medications}
        handoffs={allStore.handoffs}
        alarms={allStore.alarms}
        onSaved={onSaved}
        initialCode={initialQrCode}
        showKoreanAge={showKoreanAge}
      />
    );
  if (tab === "account")
    return (
      <AccountWorkspace
        userId={userId}
        userEmail={userEmail}
        isAdmin={isAdmin}
        onSignOut={onSignOut}
      />
    );
  if (
    tab === "admin" &&
    isAdmin
  )
    return <AdminWorkspace userId={userId} />;
  if (tab === "camera")
    return <FallAlertWorkspace activeAlarms={activeAlarms} onAlerts={() => onTab("alarms")} />;
  if (tab === "main")
    return (
      <CareFlowDesignDashboard
        store={allStore}
        activeAlarms={activeAlarms}
        onTab={onTab}
        showKoreanAge={showKoreanAge}
      />
    );
  if (tab === "main")
    return (
      <>
        <div className="kpi-grid">
          <Metric
            icon="alert"
            label="활성 안전 알림"
            value={String(activeAlarms.length)}
            tone="red"
          />
          <Metric
            icon="patient"
            label="모니터링 환자"
            value={`SAMPLE ${allStore.patients.length}`}
            tone="blue"
          />
          <Metric
            icon="wifi"
            label="연결 데이터"
            value={`SAMPLE ${allStore.patients.length}/SAMPLE`}
            tone="mint"
          />
          <Metric
            icon="check"
            label="조치 완료"
            value={`SAMPLE ${Math.max(0, 100 - activeAlarms.length * 10)}%`}
            tone="amber"
          />
        </div>
        <div className="main-grid">
          <section className="panel">
            <Title
              ey="SAMPLE 실시간 감지"
              title={
                <>
                  알림 센터{" "}
                  <b className="count-badge">{activeAlarms.length}</b>
                </>
              }
              action={
                <button
                  className="text-button"
                  onClick={() => onTab("patients")}
                >
                  환자별 이력 보기 <I n="arrow" />
                </button>
              }
            />
            <NoticeList
              alarms={allStore.alarms.slice(0, 8)}
              patients={allStore.patients}
              onAck={onAck}
              onAction={onAction}
              userEmail={userEmail}
            />
          </section>
          <section className="panel">
            <Title ey="SAMPLE 현재 근무자" title="간호 스테이션" />
            <div className="staff-mini">
              {allStore.staff.map((person) => (
                <div className="staff-row" key={person.id}>
                  <span className="avatar">
                    {displayText(person.display_name.slice(-1))}
                  </span>
                  <div>
                    <b>{displayText(person.display_name)}</b>
                    <small>{displayText(person.role)} · 병동</small>
                  </div>
                  <span className={`duty ${person.active ? "on" : "break"}`}>
                    {displayText(person.active ? "SAMPLE 근무중" : "SAMPLE 휴게")}
                  </span>
                </div>
              ))}
            </div>
            <button className="wide-soft-button" onClick={() => onTab("input")}>
              정보 입력 <I n="arrow" />
            </button>
          </section>
        </div>
        <section className="panel">
          <Title
            ey="SAMPLE 병동 현황"
            title="구역별 안전 상태"
            action={
              <button
                className="outline-button"
                onClick={() => onTab("patients")}
              >
                병동 지도
              </button>
            }
          />
          {displayText(roomCards)}
        </section>
        <section className="panel">
          <Title
            ey="SAMPLE 환자 정보"
            title="환자별 핵심 정보"
            action={
              <button
                className="outline-button"
                onClick={() => onTab("patients")}
              >
                환자 작업공간 <I n="arrow" />
              </button>
            }
          />
          <div className="patient-grid">
            {allStore.patients.map((patient) => (
              <PatientCard
                key={patient.id}
                patient={patient}
                vital={latest(allStore.vitals, patient.id)}
                infusion={latest(allStore.infusions, patient.id)}
                medication={latest(allStore.medications, patient.id)}
                handoff={latest(allStore.handoffs, patient.id)}
                alarms={allStore.alarms.filter(
                  (alarm) => alarm.patient_id === patient.id,
                )}
                qrToken={allStore.qrTokens.find(
                  (token) => token.patient_id === patient.id,
                )}
                showKoreanAge={showKoreanAge}
              />
            ))}
          </div>
        </section>
      </>
    );
  if (tab === "overview")
    return (
      <>
        <div className="overview-cards">
          <section className="panel summary-card">
            <span className="section-kicker">병동 전체 종합 현황</span>
            <b className="summary-number">{allStore.patients.length}명</b>
            <small>총 환자 수 / 24병상</small>
            <div className="summary-lines">
              <span>
                재원율{" "}
                <b>{displayText(Math.round((allStore.patients.length / 24) * 100))}%</b>
              </span>
              <span>
                주의 환자 <b>{activeAlarms.length}명</b>
              </span>
            </div>
          </section>
          <section className="panel summary-card">
            <span className="section-kicker">실시간 안전 상태</span>
            <b className="summary-number">{activeAlarms.length}건</b>
            <small>미조치 알림</small>
            <div className="summary-lines">
              <span>
                수액 기록 <b>{allStore.infusions.length}건</b>
              </span>
              <span>
                복약 기록 <b>{allStore.medications.length}건</b>
              </span>
            </div>
          </section>
          <section className="panel summary-card">
            <span className="section-kicker">구역별 가동률</span>
            <b className="summary-number">
              {allStore.staff.filter((person) => person.active).length}명
            </b>
            <small>현재 근무 인력</small>
            <div className="summary-lines">
              {rooms.map((room) => (
                <span key={room.room}>
                  {displayText(room.label)}{" "}
                  <b>{displayText(Math.round((room.count / room.beds) * 100))}%</b>
                </span>
              ))}
            </div>
          </section>
          <section className="panel summary-card">
            <span className="section-kicker">긴급 상황 링크</span>
            <b className="summary-number">{activeAlarms.length}건</b>
            <small>확인 필요 알림</small>
            <button
              className="wide-soft-button"
              onClick={() => onTab("patients")}
            >
              병동 지도 열기 <I n="arrow" />
            </button>
          </section>
        </div>
        <section className="panel">
          <Title
            ey="SAMPLE 구역별 현황 요약"
            title="5개 병실 가동 현황"
          />
          {displayText(roomCards)}
        </section>
      </>
    );
  if (tab === "floor-map")
    return (
      <div className="floor-layout">
        <div>{displayText(floorMap)}</div>
        <section className="panel">
          <Title
            ey="SAMPLE 실시간 알림"
            title={
              <>
                미조치 알림{" "}
                <b className="count-badge">{activeAlarms.length}</b>
              </>
            }
          />
          <NoticeList
            alarms={activeAlarms}
            patients={allStore.patients}
            onAck={onAck}
            onAction={onAction}
            userEmail={userEmail}
          />
        </section>
      </div>
    );
  if (tab === "handoff-board") return <ShiftHandoffBoard store={allStore} />;
  if (tab === "patients")
    return (
      <div className="patients-with-floor-map">
        {displayText(floorMap)}
        <PatientWorkspace
          patients={store.patients}
          allStore={allStore}
          onTab={onTab}
          onSaved={onSaved}
          showKoreanAge={showKoreanAge}
          setShowKoreanAge={setShowKoreanAge}
        />
      </div>
    );
  if (tab === "nurses")
    return (
      <div className="floor-layout">
        <section className="panel">
          <Title
            ey="SAMPLE STAFF"
            title={displayText(`가상 근무 인력 ${allStore.staff.length}명 · 간호사 ${allStore.staff.filter(p=>p.role==='간호사').length}명 · 의사 ${allStore.staff.filter(p=>p.role==='의사').length}명`)}
          />
          <div className="staff-list">
            {allStore.staff.map((person) => (
              <div className="staff-row large" key={person.id}>
                <span className="avatar">{displayText(person.display_name.slice(-1))}</span>
                <div>
                  <b>{displayText(person.display_name)}</b>
                  <small>{displayText(person.hospital_name)} · {displayText(person.role)} · </small>
                </div>
                <span className={`duty ${person.active ? "on" : "break"}`}>
                  {displayText(person.active ? "SAMPLE 근무중" : "SAMPLE 휴게")}
                </span>
              </div>
            ))}
          </div>
        </section>
        <div>
          <section className="panel">
            <Title ey="SAMPLE INFO DESK" title="층별 인포데스크" />
            {[
              ["SAMPLE 1층", "SAMPLE 101·102·103호"],
              ["SAMPLE 2층", "SAMPLE 201·202호"],
            ].map(([floor, ward]) => (
              <div className="contact info-desk-contact" key={floor}>
                <div>
                  <b>
                    <span>{displayText(floor)}</span>
                    <span>{displayText(ward)}</span>
                  </b>
                  <small>담당 간호사</small>
                </div>
                <strong>내선</strong>
              </div>
            ))}
          </section>
          <section className="panel">
            <Title ey="SAMPLE EMERGENCY" title="비상 연락망" />
            {sampleContacts.map(([department, name, phone]) => (
              <div className="contact emergency-contact" key={department}>
                <div className="emergency-contact-details">
                  <b>
                    <span>{displayText(department)}</span>
                    <span>{displayText(name)}</span>
                  </b>
                  <small>발표용 연락 정보</small>
                </div>
                <strong className="emergency-contact-phone">
                  <span></span>
                  <span>{displayText(phone.replace(/^SAMPLE\s+/, ""))}</span>
                </strong>
              </div>
            ))}
          </section>
        </div>
      </div>
    );
  if (tab === "input")
    return (
      <>
        <InputPanel
          patients={allStore.patients}
          staff={allStore.staff}
          kind={inputKind}
          setKind={setInputKind}
          onSaved={onSaved}
        />
        <StaffManagement staff={allStore.staff} onSaved={onSaved} />
        <PatientManagement patients={allStore.patients} onSaved={onSaved} />
      </>
    );
  if (tab === "alarms")
    return <><JetsonEvents /><FallEventList /><DataPanel store={allStore} kind={dataKind} setKind={setDataKind} /></>;
  if (tab === "settings")
    return <AlertSettingsWorkspace />;
  if (tab === "records")
    return <DataPanel store={allStore} kind="patients" setKind={setDataKind} />;
  if (tab === "audit")
    return (
      <section className="panel">
        <Title ey="SAMPLE AUDIT LOG" title="감사로그" />
        <p className="muted">
          작업 이력은 이 화면에서 확인합니다.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>시각</th>
                <th>작업</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{displayText(when(new Date().toISOString()))}</td>
                <td>Dashboard2 메뉴 라우팅</td>
                <td>정상</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    );
  if (tab === "excel")
    return <ExcelWorkspace store={allStore} onSaved={onSaved} />;
  return (
    <ManagementWorkspace
      onTab={onTab}
      fontScale={fontScale}
      setFontScale={setFontScale}
    />
  );
}

const shiftInfo = {
  Day: { label: "Day", icon: "☀️", time: "07:00–15:00", className: "day" },
  Evening: {
    label: "Evening",
    icon: "⛅",
    time: "15:00–23:00",
    className: "evening",
  },
  Night: {
    label: "Night",
    icon: "🌙",
    time: "23:00–07:00",
    className: "night",
  },
} as const;
type ShiftName = keyof typeof shiftInfo;

function autoShift(): ShiftName {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hour12: false,
      timeZone: "Asia/Seoul",
    }).format(new Date()),
  );
  return hour >= 7 && hour < 15
    ? "Day"
    : hour >= 15 && hour < 23
      ? "Evening"
      : "Night";
}

function ShiftHandoffBoard({ store }: { store: Store }) {
  const [shift, setShift] = useState<ShiftName>(autoShift());
  const [quickFilter, setQuickFilter] = useState("전체");
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const fromDb = Object.fromEntries(
      store.handoffDrafts.map((draft) => [
        `${draft.shift_name.replace("SAMPLE ", "")}:${draft.patient_id}`,
        draft.content,
      ]),
    );
    if (typeof window === "undefined") return fromDb;
    try {
      return {
        ...fromDb,
        ...JSON.parse(
          window.localStorage.getItem("careflow-sample-handoff-drafts") ?? "{}",
        ),
      };
    } catch {
      return fromDb;
    }
  });
  const [locked, setLocked] = useState<Record<ShiftName, boolean>>(() => {
    const fromDb = Object.fromEntries(
      store.handoffStates
        .filter(
          (state) => state.shift_date === new Date().toISOString().slice(0, 10),
        )
        .map((state) => [
          state.shift_name.replace("SAMPLE ", ""),
          state.status === "SAMPLE 잠금",
        ]),
    );
    if (typeof window === "undefined")
      return { Day: false, Evening: false, Night: false, ...fromDb };
    try {
      return {
        Day: false,
        Evening: false,
        Night: false,
        ...fromDb,
        ...JSON.parse(
          window.localStorage.getItem("careflow-sample-handoff-locks") ?? "{}",
        ),
      };
    } catch {
      return { Day: false, Evening: false, Night: false, ...fromDb };
    }
  });
  const [message, setMessage] = useState("");
  const info = shiftInfo[shift];

  const setDraft = (patientId: string, content: string) => {
    const next = { ...drafts, [`${shift}:${patientId}`]: content };
    setDrafts(next);
    window.localStorage.setItem(
      "careflow-sample-handoff-drafts",
      JSON.stringify(next),
    );
  };
  const saveDraft = async (patient: Patient) => {
    if (locked[shift] || !supabase) return;
    const content = drafts[`${shift}:${patient.id}`]?.trim();
    if (!content) return;
    await supabase
      .from("sample_handoff_drafts")
      .upsert(
        {
          patient_id: patient.id,
          shift_name: `SAMPLE ${shift}`,
          content: sample(content),
          updated_at: new Date().toISOString(),
          data_origin: "SAMPLE",
        },
        { onConflict: "patient_id,shift_name" },
      );
  };
  const noteFor = (patientId: string, selectedShift: ShiftName) =>
    store.handoffs.find(
      (note) =>
        note.patient_id === patientId &&
        new RegExp(
          selectedShift === "Day"
            ? "Day|주간|오전"
            : selectedShift === "Evening"
              ? "Evening|오후"
              : "Night|야간",
          "i",
        ).test(note.shift_name),
    );
  const filteredPatients = store.patients.filter((patient) => {
    const text = `${patient.emergency_note ?? ""} ${store.medications.find((item) => item.patient_id === patient.id)?.status ?? ""}`;
    return (
      quickFilter === "전체" ||
      (quickFilter === "식사 미수행" && /식사|미수행/i.test(text)) ||
      (quickFilter === "배변 체크 필요" && /배변|체크 필요/i.test(text)) ||
      (quickFilter === "투약 예정" && /예정|복약/i.test(text))
    );
  });
  const saveNote = async (patient: Patient) => {
    if (locked[shift] || !supabase) return;
    const content = drafts[`${shift}:${patient.id}`]?.trim();
    if (!content) {
      setMessage("SAMPLE 인계 내용을 입력한 뒤 저장하세요.");
      return;
    }
    const { error } = await supabase
      .from("handoff_notes")
      .insert({
        patient_id: patient.id,
        shift_name: `SAMPLE ${shift}`,
        content: sample(content),
        priority: /낙상|응급|위험/i.test(content) ? "긴급" : "일반",
        data_origin: "SAMPLE",
      });
    setMessage(
      error
        ? `SAMPLE 저장 실패: ${formatDbError(error)}`
        : "SAMPLE 인계 내용이 기존 CareFlow DB에 저장되었습니다.",
    );
  };
  const signOff = async () => {
    if (!supabase) return;
    const next = { ...locked, [shift]: true };
    setLocked(next);
    window.localStorage.setItem(
      "careflow-sample-handoff-locks",
      JSON.stringify(next),
    );
    const { error } = await supabase
      .from("sample_handoff_shift_states")
      .upsert(
        {
          shift_date: new Date().toISOString().slice(0, 10),
          shift_name: `SAMPLE ${shift}`,
          status: "SAMPLE 잠금",
          approved_at: new Date().toISOString(),
          approved_by: "SAMPLE 간호사",
          approval_signature: "SAMPLE 디지털 승인",
          data_origin: "SAMPLE",
        },
        { onConflict: "shift_date,shift_name" },
      );
    setMessage(
      error
        ? `SAMPLE 잠금 저장 실패: ${formatDbError(error)}`
        : `SAMPLE ${shift} 근무 인수인계가 기존 DB에 잠금 저장되었습니다. 최종 승인 시각: ${new Date().toLocaleString("ko-KR")}`,
    );
  };
  const downloadXlsx = async () => {
    const blob = await createSampleWorkbook({
      exportType: "shift_handoff",
      createdAt: new Date().toISOString(),
      lastEditedAt: new Date().toISOString(),
      patients: store.patients,
      vitals: store.vitals,
      infusions: store.infusions,
      medications: store.medications,
      therapy: store.therapy,
      billing: store.billing,
      handoffs: store.handoffs,
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `CareFlow_${shift}_인수인계장.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("SAMPLE 교대 인수인계장 XLSX 다운로드를 시작했습니다.");
  };
  return (
    <div className="handoff-workspace">
      <section className={`panel shift-banner ${info.className}`}>
        <div>
          <span className="section-kicker">SHIFT HANDOFF BOARD</span>
          <h2>
            {displayText(info.icon)} {displayText(info.label)} 인수인계 보드
          </h2>
          <p>
            {displayText(info.time)} · 현재 시간에 맞춰 자동 선택됨 ·{" "}
            {locked[shift] ? "최종 승인 잠금" : "작성 가능"}
          </p>
        </div>
        <div className="font-handoff-actions">
          <button className="outline-button" onClick={() => window.print()}>
            🖨 인쇄
          </button>
          <button
            className="outline-button"
            onClick={() => void downloadXlsx()}
          >
            📊 XLSX 다운로드
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="shift-selector">
          {(Object.keys(shiftInfo) as ShiftName[]).map((item) => (
            <button
              key={item}
              className={
                shift === item ? `active ${shiftInfo[item].className}` : ""
              }
              onClick={() => setShift(item)}
            >
              {displayText(shiftInfo[item].icon)} {displayText(item)}
              <small>{displayText(shiftInfo[item].time)}</small>
            </button>
          ))}
        </div>
        <div className="handoff-controls">
          <div className="segmented">
            {["전체", "식사 미수행", "배변 체크 필요", "투약 예정"].map(
              (item) => (
                <button
                  key={item}
                  className={quickFilter === item ? "active" : ""}
                  onClick={() => setQuickFilter(item)}
                >
                  {displayText(item)}
                </button>
              ),
            )}
          </div>
          <button
            className="primary-button"
            disabled={locked[shift]}
            onClick={() => void signOff()}
          >
            {displayText(locked[shift]
              ? "🔒 인수인계 잠금 완료"
              : `✅ ${shift} 근무 인수인계 완료 승인`)}
          </button>
        </div>
        {message && (
          <p
            className={message.includes("실패") ? "form-error" : "form-success"}
          >
            {displayText(message)}
          </p>
        )}
        <div className="table-wrap handoff-table">
          <table>
            <thead>
              <tr>
                <th>병실</th>
                <th>환자명</th>
                <th>중증도</th>
                <th className="shift-col day">
                  ☀️ Day
                  <br />
                  <small>07:00–15:00</small>
                </th>
                <th className="shift-col evening">
                  ⛅ Evening
                  <br />
                  <small>15:00–23:00</small>
                </th>
                <th className="shift-col night">
                  🌙 Night
                  <br />
                  <small>23:00–07:00</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredPatients.map((patient) => {
                const key = `${shift}:${patient.id}`;
                return (
                  <tr key={patient.id}>
                    <td>
                      <b>{displayText(patient.room)}호</b>
                      <small>{displayText(patient.bed)}번</small>
                    </td>
                    <td>
                      <b>{displayText(patient.display_name)}</b>
                      <small>{displayText(patient.patient_code)}</small>
                    </td>
                    <td>
                      <span
                        className={`state ${patient.emergency_note && /낙상|위험|응급/i.test(patient.emergency_note) ? "danger" : "good"}`}
                      >
                        {patient.emergency_note &&
                        /낙상|위험|응급/i.test(patient.emergency_note)
                          ? "주의⚠️"
                          : "안정"}
                      </span>
                    </td>
                    {(["Day", "Evening", "Night"] as ShiftName[]).map(
                      (column) => {
                        const columnNote = noteFor(patient.id, column);
                        return (
                          <td
                            key={column}
                            className={`shift-cell ${column.toLowerCase()} ${column === shift ? "current" : ""}`}
                          >
                            {column === shift ? (
                              <>
                                <textarea
                                  value={drafts[key] ?? ""}
                                  onChange={(event) =>
                                    setDraft(patient.id, event.target.value)
                                  }
                                  onBlur={() => void saveDraft(patient)}
                                  placeholder={
                                    displayText(locked[shift]
                                      ? "잠금된 인계입니다"
                                      : "SAMPLE 특이사항을 입력하세요")
                                  }
                                  disabled={locked[shift]}
                                  aria-label={displayText(`${patient.display_name} ${column} 인계`)}
                                />
                                <button
                                  className="outline-button mini"
                                  onClick={() => void saveNote(patient)}
                                  disabled={locked[shift]}
                                >
                                  저장
                                </button>
                              </>
                            ) : (
                              <span>
                                {displayText(columnNote?.content ?? "SAMPLE 특이사항 없음")}
                              </span>
                            )}
                          </td>
                        );
                      },
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="handoff-summary">
          <span>
            금일 총원: <b>{store.patients.length}명</b>
          </span>
          <span>
            현재 필터: <b>{displayText(quickFilter)}</b>
          </span>
          <span>
            미입력 병실:{" "}
            <b>
              {
                filteredPatients.filter(
                  (patient) =>
                    !noteFor(patient.id, shift) &&
                    !drafts[`${shift}:${patient.id}`],
                ).length
              }
              개
            </b>
          </span>
        </div>
      </section>
    </div>
  );
}

const exportLabels: Record<SampleWorkbookType, string> = {
  physical_therapy: "SAMPLE 물리치료 시간표",
  billing: "SAMPLE 환자별 수납 현황",
  patient_status: "SAMPLE 환자 상태·활력징후",
  medication_infusion: "SAMPLE 복약·수액 시간표",
  shift_handoff: "SAMPLE 교대 인수인계장",
};
const therapyTimes = [
  "08:30",
  "09:20",
  "10:10",
  "11:00",
  "13:00",
  "13:50",
  "14:40",
  "15:30",
];
const koreaDate = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Seoul",
  }).format(new Date(value));
const localDate = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(
    new Date(),
  );

function ExcelWorkspace({
  store,
  onSaved,
}: {
  store: Store;
  onSaved: () => Promise<void>;
}) {
  const [kind, setKind] = useState<SampleWorkbookType>("physical_therapy");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [therapyDate, setTherapyDate] = useState(localDate());
  const [therapyTime, setTherapyTime] = useState(therapyTimes[0]);
  const [therapyBed, setTherapyBed] = useState("1");
  const [therapyPatient, setTherapyPatient] = useState("");
  const [billingDate, setBillingDate] = useState(localDate());
  const [billingPatient, setBillingPatient] = useState("");
  const occupied = store.therapy.filter(
    (entry) => entry.schedule_date === therapyDate,
  ).length;
  const saveTherapy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !therapyPatient) return;
    const bedNumber = Number(therapyBed);
    if (!/^\d{2}:\d{2}$/.test(therapyTime)) {
      setMessage("SAMPLE 치료 시간은 24시간 형식으로 직접 입력하세요.");
      return;
    }
    if (!Number.isInteger(bedNumber) || bedNumber < 1 || bedNumber > 6) {
      setMessage("SAMPLE 치료 베드는 1부터 6 사이의 숫자로 입력하세요.");
      return;
    }
    setSaving(true);
    setMessage("");
    const selected = store.therapy.some(
      (entry) =>
        entry.schedule_date === therapyDate &&
        entry.time_slot.slice(0, 5) === therapyTime &&
        entry.bed_number === bedNumber,
    );
    if (selected) {
      setSaving(false);
      setMessage("SAMPLE 같은 날짜·시간·치료베드는 이미 배정되어 있습니다.");
      return;
    }
    const weekday = new Date(`${therapyDate}T12:00:00`).getDay();
    if (weekday === 0 || weekday === 6) {
      setSaving(false);
      setMessage(
        "SAMPLE 치료 시간표는 월요일부터 금요일까지만 입력할 수 있습니다.",
      );
      return;
    }
    const { error } = await supabase
      .from("sample_therapy_schedule_entries")
      .insert({
        patient_id: therapyPatient,
        schedule_date: therapyDate,
        time_slot: therapyTime,
        bed_number: bedNumber,
        therapy_type: "SAMPLE 물리치료",
        status: "SAMPLE 예정",
        note: "SAMPLE MOCKUP 웹 치료 일정",
        data_origin: "SAMPLE",
      });
    setSaving(false);
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    setMessage("SAMPLE 치료 일정이 DB에 저장되었습니다.");
    await onSaved();
  };
  const saveBilling = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !billingPatient) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setMessage("");
    const { error } = await supabase
      .from("sample_billing_records")
      .insert({
        patient_id: billingPatient,
        billing_date: billingDate,
        item_name: sample(String(form.get("item_name") ?? "")),
        amount_won: Number(form.get("amount_won") ?? 0),
        payment_status: "SAMPLE 수납완료",
        note: sample(String(form.get("note") ?? "MOCKUP 수납 기록")),
        data_origin: "SAMPLE",
      });
    setSaving(false);
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    event.currentTarget.reset();
    setMessage("SAMPLE 수납 기록이 DB에 저장되었습니다.");
    await onSaved();
  };
  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const createAndStore = async () => {
    if (!supabase) return;
    setSaving(true);
    setMessage("");
    const now = new Date().toISOString();
    const fileName = sampleExportFileName(kind, now);
    try {
      const blob = await createSampleWorkbook({
        exportType: kind,
        createdAt: now,
        lastEditedAt: now,
        patients: store.patients,
        vitals: store.vitals,
        infusions: store.infusions,
        medications: store.medications,
        therapy: store.therapy,
        billing: store.billing,
      });
      downloadBlob(blob, fileName);
      const path = `SAMPLE/${kind}/${fileName}`;
      const file = new File([blob], fileName, {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const uploaded = await supabase.storage
        .from("sample-exports")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploaded.error) throw uploaded.error;
      const saved = await supabase
        .from("sample_export_files")
        .insert({
          data_origin: "SAMPLE",
          file_name: fileName,
          export_type: kind,
          storage_bucket: "sample-exports",
          storage_path: path,
          file_size_bytes: file.size,
          created_at: now,
          updated_at: now,
          created_by: "SAMPLE CareFlow 엑셀 작업공간",
          last_edited_by: "SAMPLE CareFlow 엑셀 작업공간",
          note: "SAMPLE MOCKUP 엑셀 파일",
          workbook_metadata: {
            data_origin: "SAMPLE",
            created_at: now,
            last_edited_at: now,
            template: exportLabels[kind],
          },
        });
      if (saved.error) throw saved.error;
      setMessage(
        "SAMPLE XLSX가 생성되어 기기 로컬과 Google Cloud SQL·Cloud Storage 보관함에 저장되었습니다.",
      );
      await onSaved();
    } catch (error) {
      setMessage(
        `생성 실패: ${error instanceof Error ? error.message : "SAMPLE XLSX 생성 오류"}`,
      );
    } finally {
      setSaving(false);
    }
  };
  const download = async (file: ExportFile) => {
    if (!supabase) return;
    const result = await supabase.storage
      .from(file.storage_bucket)
      .download(file.storage_path);
    if (result.error) {
      setMessage(`다운로드 실패: ${formatDbError(result.error)}`);
      return;
    }
    downloadBlob(result.data, file.file_name);
    setMessage("SAMPLE XLSX 다운로드를 시작했습니다.");
  };
  return (
    <div className="excel-workspace">
      <section className="panel">
        <Title ey="SAMPLE EXCEL WORKSPACE" title="엑셀 작업공간" />
        <p className="muted">
          실제 환자·수납 정보는 입력하지 않습니다. 생성하는 모든 XLSX에는 표시와 생성 일시·마지막 편집 일시가 포함됩니다.
        </p>
        <div className="export-type-grid">
          {(Object.keys(exportLabels) as SampleWorkbookType[]).map((type) => (
            <button
              key={type}
              className={kind === type ? "export-type active" : "export-type"}
              onClick={() => setKind(type)}
            >
              <b>{displayText(exportLabels[type])}</b>
              <small>
                {displayText(type === "physical_therapy"
                  ? "SAMPLE 월~금 · 6베드 · 8타임 · 중복 확인"
                  : type === "billing"
                    ? "SAMPLE 환자별 수납 항목·금액 표"
                    : type === "patient_status"
                      ? "SAMPLE 상태·활력징후 요약 표"
                      : "SAMPLE 복약·수액 일정 표")}
              </small>
            </button>
          ))}
        </div>
        <div className="excel-create-row">
          <div>
            <b>{displayText(exportLabels[kind])}</b>
            <small>
              생성일시 및 마지막 편집일시는 같은 시각으로 기록되며, 이후 새로
              만들면 새 파일 버전으로 보관됩니다.
            </small>
          </div>
          <button
            className="primary-button"
            disabled={saving}
            onClick={() => void createAndStore()}
          >
            {displayText(saving ? "SAMPLE 생성·저장 중…" : "SAMPLE XLSX 생성·저장")}
          </button>
        </div>
        {message && (
          <p
            className={message.includes("실패") ? "form-error" : "form-success"}
          >
            {displayText(message)}
          </p>
        )}
      </section>
      <div className="two-col">
        <section className="panel">
          <Title
            ey="SAMPLE THERAPY SCHEDULE"
            title="물리치료 일정 입력"
          />
          <p className="muted">
            치료 시간과 치료 베드 번호는 키보드로 직접 입력합니다. 월~금,
            1~6베드 기준이며 같은 날짜·시간·치료베드는 중복 저장되지 않습니다.
          </p>
          <form className="data-form" onSubmit={saveTherapy}>
            <label>
              치료 날짜
              <input
                type="date"
                value={therapyDate}
                onChange={(event) => setTherapyDate(event.target.value)}
                required
              />
            </label>
            <label>
              치료 시간
              <input
                type="time"
                value={therapyTime}
                onChange={(event) => setTherapyTime(event.target.value)}
                required
              />
            </label>
            <label>
              치료 베드
              <input
                type="number"
                min="1"
                max="6"
                step="1"
                inputMode="numeric"
                value={therapyBed}
                onChange={(event) => setTherapyBed(event.target.value)}
                required
              />
            </label>
            <label>
              환자
              <select
                value={therapyPatient}
                onChange={(event) => setTherapyPatient(event.target.value)}
                required
              >
                <option value="">환자 선택</option>
                {store.patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {displayText(patient.display_name)} · {displayText(patient.room)}호
                  </option>
                ))}
              </select>
            </label>
            <div className="full form-actions">
              <button className="primary-button" disabled={saving}>
                {displayText(saving ? "SAMPLE 저장 중…" : "SAMPLE 치료 일정 저장")}
              </button>
              <span className="table-note">
                {displayText(therapyDate)} 배정 {displayText(occupied)}/48칸
              </span>
            </div>
          </form>
        </section>
        <section className="panel">
          <Title ey="SAMPLE BILLING INPUT" title="수납 기록 입력" />
          <p className="muted">
            발표용 수납 항목만 저장하며, 생성한 수납 현황 XLSX에
            반영됩니다.
          </p>
          <form className="data-form" onSubmit={saveBilling}>
            <label>
              수납 날짜
              <input
                type="date"
                value={billingDate}
                onChange={(event) => setBillingDate(event.target.value)}
                required
              />
            </label>
            <label>
              환자
              <select
                value={billingPatient}
                onChange={(event) => setBillingPatient(event.target.value)}
                required
              >
                <option value="">환자 선택</option>
                {store.patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {displayText(patient.display_name)} · {displayText(patient.room)}호
                  </option>
                ))}
              </select>
            </label>
            <label>
              수납 항목
              <input
                required
                name="item_name"
                placeholder="예: 물리치료"
              />
            </label>
            <label>
              금액(원)
              <input
                required
                name="amount_won"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="예: 30000"
              />
            </label>
            <label className="full">
              메모
              <input name="note" placeholder="예: 수납 완료" />
            </label>
            <div className="full form-actions">
              <button className="primary-button" disabled={saving}>
                {displayText(saving ? "SAMPLE 저장 중…" : "SAMPLE 수납 기록 저장")}
              </button>
            </div>
          </form>
        </section>
      </div>
      <section className="panel">
        <Title
          ey="SAMPLE EXCEL ARCHIVE"
          title={displayText(`SAMPLE 엑셀 보관함 (${store.exportFiles.length}개)`)}
        />
        <p className="muted">
          파일은 비공개 보관함에 저장되고, 이 화면에서만
          파일 목록과 다운로드를 제공합니다.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>파일명</th>
                <th>종류</th>
                <th>생성 일시</th>
                <th>마지막 편집 일시</th>
                <th>크기</th>
                <th>다운로드</th>
              </tr>
            </thead>
            <tbody>
              {store.exportFiles.length ? (
                store.exportFiles.map((file) => (
                  <tr key={file.id}>
                    <td>
                      <b>{displayText(file.file_name)}</b>
                      <small>{displayText(file.note)}</small>
                    </td>
                    <td>{displayText(exportLabels[file.export_type])}</td>
                    <td>
                      {displayText(koreaDate(file.created_at))}
                      <small>{displayText(file.created_by)}</small>
                    </td>
                    <td>
                      {displayText(koreaDate(file.updated_at))}
                      <small>{displayText(file.last_edited_by)}</small>
                    </td>
                    <td>
                      {displayText(Math.max(1, Math.ceil(file.file_size_bytes / 1024)))} KB
                    </td>
                    <td>
                      <button
                        className="outline-button"
                        onClick={() => void download(file)}
                      >
                        다운로드
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>생성 파일이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function InputPanel({
  patients,
  staff,
  kind,
  setKind,
  onSaved,
}: {
  patients: Patient[];
  staff: Staff[];
  kind: InputKind;
  setKind: (kind: InputKind) => void;
  onSaved: () => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const patientOptions = (
    <select name="patient_id" required>
      <option value="">환자 선택</option>
      {patients.map((patient) => (
        <option value={patient.id} key={patient.id}>
          {displayText(patient.display_name)} · {displayText(patient.room)}호
        </option>
      ))}
    </select>
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const number = (name: string) => {
      const raw = value(name);
      return raw ? Number(raw) : null;
    };
    setSaving(true);
    setMessage("");
    let error: Error | null = null;
    if (kind === "patient")
      ({ error } = await supabase
        .from("patients")
        .insert({
          patient_code: sample(value("patient_code")),
          display_name: sample(value("display_name")),
          birth_date: value("birth_date") || null,
          birth_year: value("birth_date")
            ? legacyBirthYear(value("birth_date"))
            : number("birth_year"),
          ward: sample(value("ward")),
          room: sample(value("room")),
          bed: sample(value("bed")),
          status: "입원",
          emergency_note: value("emergency_note")
            ? sample(value("emergency_note"))
            : null,
          data_origin: "SAMPLE",
        }));
    if (kind === "staff")
      ({ error } = await supabase.from("staff").insert({
        display_name: sample(value("display_name")),
        role: value("role") || "간호사",
        active: value("active") !== "false",
        data_origin: "SAMPLE",
      }));
    if (kind === "vital")
      ({ error } = await supabase
        .from("vital_signs")
        .insert({
          patient_id: value("patient_id"),
          temperature_c: number("temperature_c"),
          systolic_bp: number("systolic_bp"),
          diastolic_bp: number("diastolic_bp"),
          pulse: number("pulse"),
          oxygen_saturation: number("oxygen_saturation"),
          note: sample(value("note") || "활력징후 입력"),
          data_origin: "SAMPLE",
        }));
    if (kind === "infusion")
      ({ error } = await supabase
        .from("infusion_records")
        .insert({
          patient_id: value("patient_id"),
          fluid_name: sample(value("fluid_name")),
          total_volume_ml: number("total_volume_ml"),
          remaining_volume_ml: number("remaining_volume_ml"),
          rate_ml_per_hour: number("rate_ml_per_hour"),
          note: sample(value("note") || "수액 입력"),
          data_origin: "SAMPLE",
        }));
    if (kind === "medication")
      ({ error } = await supabase
        .from("medication_orders")
        .insert({
          patient_id: value("patient_id"),
          medication_name: sample(value("medication_name")),
          dose: sample(value("dose")),
          route: value("route") || "경구",
          schedule_text: sample(value("schedule_text")),
          note: sample(value("note") || "복약 입력"),
          data_origin: "SAMPLE",
        }));
    if (kind === "handoff")
      ({ error } = await supabase
        .from("handoff_notes")
        .insert({
          patient_id: value("patient_id"),
          shift_name: sample(value("shift_name")),
          content: sample(value("content")),
          priority: "일반",
          data_origin: "SAMPLE",
        }));
    if (kind === "alarm")
      ({ error } = await supabase
        .from("alarm_events")
        .insert({
          patient_id: value("patient_id"),
          alarm_type: sample(value("alarm_type")),
          message: sample(value("message")),
          severity: value("severity"),
          data_origin: "SAMPLE",
        }));
    setSaving(false);
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    event.currentTarget.reset();
    setMessage("SAMPLE MOCKUP 데이터가 Google Cloud SQL 데이터베이스에 저장되었습니다.");
    await onSaved();
  }
  const fields =
    kind === "patient" ? (
      <>
        <label>
          환자 코드
          <input required name="patient_code" placeholder="예: CF-P-004" />
        </label>
        <label>
          표시 이름
          <input
            required
            name="display_name"
            placeholder="예: 김O영"
          />
        </label>
        <label>
          생년월일
          <input name="birth_date" type="date" />
        </label>
        <label>
          병동
          <input required name="ward" defaultValue="요양병동" />
        </label>
        <label>
          병실
          <select required name="room">
            {roomDefinitions.map((room) => (
              <option key={room.room} value={room.room}>
                {displayText(room.label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          침상 번호
          <input
            required
            name="bed"
            type="number"
            min="1"
            max="6"
            step="1"
            inputMode="numeric"
            defaultValue="1"
          />
        </label>
        <label>
          특이사항
          <input name="emergency_note" placeholder="예: 특이사항 없음" />
        </label>
      </>
    ) : kind === "staff" ? (
      <>
        <label>
          의료진 이름
          <input required name="display_name" placeholder="예: 홍길동" />
        </label>
        <label>
          직무
          <select required name="role" defaultValue="간호사">
            <option value="간호사">간호사</option>
            <option value="의사">의사</option>
          </select>
        </label>
        <label>
          근무 상태
          <select required name="active" defaultValue="true">
            <option value="true">근무중</option>
            <option value="false">휴무</option>
          </select>
        </label>
        <p className="muted full sample-form-note">
          의사와 간호사 모두 의료진 목록으로 관리됩니다.
        </p>
      </>
    ) : kind === "vital" ? (
      <>
        <label>대상 환자{displayText(patientOptions)}</label>
        <label>
          체온(°C)
          <input
            name="temperature_c"
            type="number"
            step="0.1"
            inputMode="decimal"
            required
          />
        </label>
        <label>
          수축기 혈압
          <input
            name="systolic_bp"
            type="number"
            step="1"
            inputMode="numeric"
            required
          />
        </label>
        <label>
          이완기 혈압
          <input
            name="diastolic_bp"
            type="number"
            step="1"
            inputMode="numeric"
            required
          />
        </label>
        <label>
          맥박
          <input
            name="pulse"
            type="number"
            step="1"
            inputMode="numeric"
            required
          />
        </label>
        <label>
          산소포화도(%)
          <input
            name="oxygen_saturation"
            type="number"
            step="0.1"
            inputMode="decimal"
            required
          />
        </label>
        <label className="full">
          메모
          <input name="note" placeholder="예: 측정 기록" />
        </label>
      </>
    ) : kind === "infusion" ? (
      <>
        <label>대상 환자{displayText(patientOptions)}</label>
        <label>
          수액명
          <input
            required
            name="fluid_name"
            placeholder="예: 생리식염수"
          />
        </label>
        <label>
          총 용량(ml)
          <input
            required
            name="total_volume_ml"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
          />
        </label>
        <label>
          남은 용량(ml)
          <input
            required
            name="remaining_volume_ml"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
          />
        </label>
        <label>
          속도(ml/h)
          <input
            required
            name="rate_ml_per_hour"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
          />
        </label>
        <label>
          메모
          <input name="note" placeholder="예: 수액 시작" />
        </label>
      </>
    ) : kind === "medication" ? (
      <>
        <label>대상 환자{displayText(patientOptions)}</label>
        <label>
          약품명
          <input
            required
            name="medication_name"
            placeholder="예: 발표용 약품"
          />
        </label>
        <label>
          용량
          <input required name="dose" placeholder="예: 1정" />
        </label>
        <label>
          투여 경로
          <input name="route" placeholder="예: 경구" />
        </label>
        <label>
          일정
          <input required name="schedule_text" placeholder="예: 09:00" />
        </label>
        <label>
          메모
          <input name="note" placeholder="예: 복약 예정" />
        </label>
      </>
    ) : kind === "handoff" ? (
      <>
        <label>대상 환자{displayText(patientOptions)}</label>
        <label>
          근무 교대
          <input
            required
            name="shift_name"
            placeholder="예: 오전 인수인계"
          />
        </label>
        <label className="full">
          인수인계 내용
          <textarea
            required
            name="content"
            placeholder="예: 활력징후 확인 필요"
          />
        </label>
      </>
    ) : (
      <>
        <label>대상 환자{displayText(patientOptions)}</label>
        <label>
          알림 종류
          <input
            required
            name="alarm_type"
            placeholder="예: 체온 주의"
          />
        </label>
        <label>
          심각도
          <select name="severity">
            <option>정보</option>
            <option>주의</option>
            <option>긴급</option>
          </select>
        </label>
        <label className="full">
          알림 내용
          <textarea
            required
            name="message"
            placeholder="예: 체온 상태를 확인하세요."
          />
        </label>
      </>
    );
  return (
    <section className="panel">
      <Title ey="SAMPLE INPUT" title="데이터 입력" />
      <p className="muted">
        환자와 의사·간호사 정보를 포함한 전용 데이터가 저장되고,
        모든 화면의 표와 카드에 반영됩니다.
      </p>
      <div className="segmented">
        {(
          [
            "patient",
            "staff",
            "vital",
            "infusion",
            "medication",
            "handoff",
            "alarm",
          ] as InputKind[]
        ).map((item) => (
          <button
            key={item}
            className={kind === item ? "active" : ""}
            onClick={() => setKind(item)}
          >
            {
              displayText((
                {
                  patient: "환자",
                  staff: "의사·간호사",
                  vital: "활력징후",
                  infusion: "수액",
                  medication: "복약",
                  handoff: "인수인계",
                  alarm: "알림",
                } as Record<InputKind, string>
              )[item])
            }
          </button>
        ))}
      </div>
      <form className="data-form" onSubmit={submit}>
        {displayText(fields)}
        <div className="full form-actions">
          <button className="primary-button" disabled={saving}>
            {displayText(saving ? "SAMPLE 저장 중…" : "SAMPLE DB에 저장")}
          </button>
          {message && (
            <span
              className={
                message.startsWith("저장 실패") ? "form-error" : "form-success"
              }
            >
              {displayText(message)}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function StaffManagement({
  staff,
  onSaved,
}: {
  staff: Staff[];
  onSaved: () => Promise<void>;
}) {
  const [editingId, setEditingId] = useState("");
  const [draftName, setDraftName] = useState("");
  const [draftRole, setDraftRole] = useState("간호사");
  const [draftActive, setDraftActive] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const displayedStaff = [...staff].sort((a, b) => a.display_name.localeCompare(b.display_name, "ko", { numeric: true }) || a.id.localeCompare(b.id));

  const startEditing = (person: Staff) => {
    setEditingId(person.id);
    setDraftName(person.display_name.replace(/^SAMPLE\s*/, ""));
    setDraftRole(person.role);
    setDraftActive(person.active);
    setMessage("");
  };
  const saveStaff = async (event: FormEvent<HTMLFormElement>, person: Staff) => {
    event.preventDefault();
    if (!supabase || !draftName.trim()) return;
    setBusyId(person.id);
    setMessage("");
    const { error } = await supabase
      .from("staff")
      .update({
        display_name: sample(draftName.trim()),
        role: draftRole,
        active: draftActive,
        updated_at: new Date().toISOString(),
      })
      .eq("id", person.id)
      .eq("data_origin", "SAMPLE");
    setBusyId("");
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    setEditingId("");
    setMessage("SAMPLE 의료진 정보가 DB에 저장되었습니다.");
    await onSaved();
  };
  return (
    <section className="panel staff-manager">
      <Title ey="SAMPLE STAFF MANAGER" title="의사·간호사 관리" />
      <p className="muted">
        의료진의 이름·직무·근무 상태를 수정할 수 있습니다. 목록은 이름순으로 표시합니다.
      </p>
      <div className="staff-manager-list">
        {displayedStaff.map((person, index) => (
          <article className="staff-manager-row" key={person.id}>
            <div className="staff-manager-summary">
              <span className="staff-manager-index">{displayText(index + 1)}</span>
              <div>
                <b>{displayText(person.display_name)}</b>
                <small>
                  {displayText(person.role)} · {person.active ? "근무중" : "휴무"}
                </small>
              </div>
            </div>
            <div className="row-actions staff-manager-actions">
              <button
                className="outline-button"
                aria-label={displayText(`${person.display_name} 수정`)}
                onClick={() => startEditing(person)}
              >
                수정
              </button>
            </div>
            {editingId === person.id && (
              <form className="staff-edit-form" onSubmit={(event) => void saveStaff(event, person)}>
                <label>
                  이름
                  <input value={draftName} onChange={(event) => setDraftName(event.target.value)} required />
                </label>
                <label>
                  직무
                  <select value={draftRole} onChange={(event) => setDraftRole(event.target.value)}>
                    <option value="간호사">간호사</option>
                    <option value="의사">의사</option>
                  </select>
                </label>
                <label>
                  상태
                  <select value={draftActive ? "true" : "false"} onChange={(event) => setDraftActive(event.target.value === "true")}>
                    <option value="true">근무중</option>
                    <option value="false">휴무</option>
                  </select>
                </label>
                <button className="primary-button" disabled={busyId === person.id}>
                  {busyId === person.id ? "저장 중…" : "수정 저장"}
                </button>
              </form>
            )}
          </article>
        ))}
      </div>
      <div className="form-actions staff-order-actions">
        {message && (
          <span className={message.includes("실패") ? "form-error" : "form-success"}>{displayText(message)}</span>
        )}
      </div>
    </section>
  );
}

function PatientManagement({
  patients,
  onSaved,
}: {
  patients: Patient[];
  onSaved: () => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");
  const ordered = useMemo(
    () =>
      [...patients].sort(
        (a, b) =>
          a.ward.localeCompare(b.ward, "ko", { numeric: true }) ||
          a.room.localeCompare(b.room, "ko", { numeric: true }) ||
          a.bed.localeCompare(b.bed, "ko", { numeric: true }) ||
          a.display_name.localeCompare(b.display_name, "ko") || a.id.localeCompare(b.id),
      ),
    [patients],
  );
  const roomBed = (roomValue: string, bedValue: string) => {
    const room = sample(roomValue);
    const roomDefinition = roomDefinitions.find((item) => item.room === room);
    const bedNumber = Number(bedValue);
    if (
      !roomDefinition ||
      !Number.isInteger(bedNumber) ||
      bedNumber < 1 ||
      bedNumber > roomDefinition.beds
    )
      return null;
    return { room, bed: sample(String(bedNumber)) };
  };
  const setResult = async (text: string) => {
    setMessage(text);
    await onSaved();
  };
  const addPatient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const placement = roomBed(value("room"), value("bed"));
    if (!placement) {
      setMessage(
        "SAMPLE 병실별 침상 수를 확인하세요. 101~103호는 1~4번, 201~202호는 1~6번입니다.",
      );
      return;
    }
    if (
      patients.some(
        (patient) =>
          patient.room === placement.room && patient.bed === placement.bed,
      )
    ) {
      setMessage("SAMPLE 해당 병실·침상에는 이미 환자가 있습니다.");
      return;
    }
    setBusyId("add");
    setMessage("");
    const { error } = await supabase
      .from("patients")
      .insert({
        patient_code: sample(value("patient_code")),
        display_name: sample(value("display_name")),
        birth_date: value("birth_date") || null,
        birth_year: value("birth_date")
          ? legacyBirthYear(value("birth_date"))
          : null,
        ward: sample(value("ward") || "요양병동"),
        room: placement.room,
        bed: placement.bed,
        status: "입원",
        emergency_note: value("emergency_note")
          ? sample(value("emergency_note"))
          : "SAMPLE MOCKUP 특이사항 없음",
        data_origin: "SAMPLE",
      });
    setBusyId("");
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    event.currentTarget.reset();
    await setResult("SAMPLE MOCKUP 환자가 DB에 추가되었습니다.");
  };
  const savePlacement = async (
    event: FormEvent<HTMLFormElement>,
    patient: Patient,
  ) => {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const placement = roomBed(
      String(form.get("room") ?? ""),
      String(form.get("bed") ?? ""),
    );
    if (!placement) {
      setMessage("SAMPLE 병실별 침상 수를 확인하세요.");
      return;
    }
    if (
      patients.some(
        (item) =>
          item.id !== patient.id &&
          item.room === placement.room &&
          item.bed === placement.bed,
      )
    ) {
      setMessage("SAMPLE 해당 병실·침상에는 이미 환자가 있습니다.");
      return;
    }
    setBusyId(patient.id);
    setMessage("");
    const { error } = await supabase
      .from("patients")
      .update({ ...placement, updated_at: new Date().toISOString() })
      .eq("id", patient.id)
      .eq("data_origin", "SAMPLE")
      .is("deleted_at", null);
    setBusyId("");
    if (error) {
      setMessage(`저장 실패: ${formatDbError(error)}`);
      return;
    }
    await setResult("SAMPLE 병실·침상 변경이 DB에 저장되었습니다.");
  };
  const removePatient = async (patient: Patient) => {
    if (
      !supabase ||
      !window.confirm(
        `${displayText(patient.display_name)} 환자를 목록에서 삭제할까요?\n기존 기록은 보존되고 목록에서만 숨겨집니다.`,
      )
    )
      return;
    setBusyId(patient.id);
    setMessage("");
    const { error } = await supabase
      .from("patients")
      .update({
        deleted_at: new Date().toISOString(),
        emergency_note: "SAMPLE MOCKUP 목록에서 삭제됨",
        updated_at: new Date().toISOString(),
      })
      .eq("id", patient.id)
      .eq("data_origin", "SAMPLE")
      .is("deleted_at", null);
    setBusyId("");
    if (error) {
      setMessage(`삭제 실패: ${formatDbError(error)}`);
      return;
    }
    await setResult(
      "SAMPLE 환자를 목록에서 삭제했습니다. 기존 SAMPLE 기록은 보존됩니다.",
    );
  };
  return (
    <section className="panel patient-manager">
      <Title ey="SAMPLE PATIENT MANAGER" title="환자·병실 관리" />
      <p className="muted">
        환자를 추가·이동할 수 있습니다. 목록은 병동·호실·침상·이름순으로 표시합니다. 삭제는 기록을
        지우지 않는 논리 삭제입니다.
      </p>
      <form className="data-form patient-add-form" onSubmit={addPatient}>
        <label>
          환자 코드
          <input required name="patient_code" placeholder="예: CF-P-005" />
        </label>
        <label>
          표시 이름
          <input
            required
            name="display_name"
            placeholder="예: 이O수"
          />
        </label>
        <label>
          생년월일
          <input name="birth_date" type="date" />
        </label>
        <label>
          병동
          <input name="ward" defaultValue="요양병동" />
        </label>
        <label>
          병실
          <select required name="room">
            {roomDefinitions.map((room) => (
              <option key={room.room} value={room.room}>
                {displayText(room.label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          침상 번호
          <input
            required
            name="bed"
            type="number"
            min="1"
            max="6"
            step="1"
            inputMode="numeric"
            defaultValue="1"
          />
        </label>
        <label>
          특이사항
          <input
            name="emergency_note"
            placeholder="예: 특이사항 없음"
          />
        </label>
        <div className="full form-actions">
          <button className="primary-button" disabled={busyId === "add"}>
            {displayText(busyId === "add" ? "SAMPLE 추가 중…" : "+ SAMPLE 환자 추가")}
          </button>
          {message && (
            <span
              className={
                message.includes("실패") ? "form-error" : "form-success"
              }
            >
              {displayText(message)}
            </span>
          )}
        </div>
      </form>
      <div className="table-wrap patient-manager-table">
        <table>
          <thead>
            <tr>
              <th>순서</th>
              <th>환자</th>
              <th>병실·침상</th>
              <th>병실 변경</th>
              <th>삭제</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((patient, index) => (
              <tr key={patient.id}>
                <td data-label="순서">
                  <b>{displayText(index + 1)}</b>
                </td>
                <td data-label="환자">
                  <b>{displayText(patient.display_name)}</b>
                  <small>
                    {displayText(patient.patient_code)} ·{" "}
                    {displayText(patientAgeLabel({
                      birth_date: patient.birth_date,
                      birth_year: patient.birth_year,
                    }))}
                  </small>
                </td>
                <td data-label="현재 병실">
                  {displayText(patient.room)}호 · {displayText(patient.bed)}번
                </td>
                <td data-label="병실 변경">
                  <form
                    className="placement-form"
                    onSubmit={(event) => void savePlacement(event, patient)}
                  >
                    <select
                      name="room"
                      defaultValue={patient.room}
                      aria-label={displayText(`${patient.display_name} 병실`)}
                    >
                      {roomDefinitions.map((room) => (
                        <option key={room.room} value={room.room}>
                          {displayText(room.label)}
                        </option>
                      ))}
                    </select>
                    <input
                      name="bed"
                      type="number"
                      min="1"
                      max="6"
                      step="1"
                      inputMode="numeric"
                      defaultValue={Number(patient.bed.replace(/\D/g, "")) || 1}
                      aria-label={displayText(`${patient.display_name} 침상`)}
                    />
                    <button
                      className="outline-button"
                      disabled={busyId === patient.id}
                    >
                      저장
                    </button>
                  </form>
                </td>
                <td data-label="삭제">
                  <button
                    className="danger-button"
                    disabled={busyId === patient.id}
                    onClick={() => void removePatient(patient)}
                  >
                    삭제
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DataPanel({
  store,
  kind,
  setKind,
}: {
  store: Store;
  kind: DataKind;
  setKind: (kind: DataKind) => void;
}) {
  const patient = (id: string) => patientLabel(id, store.patients);
  const tabs: [DataKind, string][] = [
    ["patients", "환자"],
    ["alarms", "알림"],
  ];
  const table =
    kind === "patients" ? (
      <table>
        <thead>
          <tr>
            <th>코드</th>
            <th>환자</th>
            <th>병실</th>
            <th>상태</th>
            <th>비고</th>
          </tr>
        </thead>
        <tbody>
          {store.patients.map((row) => (
            <tr key={row.id}>
              <td>{displayText(row.patient_code)}</td>
              <td>{displayText(row.display_name)}</td>
              <td>
                {displayText(row.ward)} · {displayText(row.room)}호 · {displayText(row.bed)}번
              </td>
              <td>{displayText(row.status)}</td>
              <td>{displayText(row.emergency_note ?? "SAMPLE 없음")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : kind === "vitals" ? (
      <table>
        <thead>
          <tr>
            <th>환자</th>
            <th>체온</th>
            <th>혈압</th>
            <th>맥박</th>
            <th>산소포화도</th>
            <th>메모</th>
          </tr>
        </thead>
        <tbody>
          {store.vitals.map((row) => (
            <tr key={row.id}>
              <td>{displayText(patient(row.patient_id))}</td>
              <td>{displayText(row.temperature_c ?? "-")}°C</td>
              <td>
                {displayText(row.systolic_bp ?? "-")}/{displayText(row.diastolic_bp ?? "-")}
              </td>
              <td>{displayText(row.pulse ?? "-")}</td>
              <td>{displayText(row.oxygen_saturation ?? "-")}%</td>
              <td>{displayText(row.note ?? "SAMPLE 없음")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : kind === "infusions" ? (
      <table>
        <thead>
          <tr>
            <th>환자</th>
            <th>수액</th>
            <th>총/남은 용량</th>
            <th>속도</th>
            <th>상태</th>
          </tr>
        </thead>
        <tbody>
          {store.infusions.map((row) => (
            <tr key={row.id}>
              <td>{displayText(patient(row.patient_id))}</td>
              <td>{displayText(row.fluid_name)}</td>
              <td>
                {displayText(row.total_volume_ml)}/{displayText(row.remaining_volume_ml ?? "-")}ml
              </td>
              <td>{displayText(row.rate_ml_per_hour ?? "-")}ml/h</td>
              <td>{displayText(row.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : kind === "medications" ? (
      <table>
        <thead>
          <tr>
            <th>환자</th>
            <th>약품</th>
            <th>용량</th>
            <th>경로</th>
            <th>일정</th>
            <th>상태</th>
          </tr>
        </thead>
        <tbody>
          {store.medications.map((row) => (
            <tr key={row.id}>
              <td>{displayText(patient(row.patient_id))}</td>
              <td>{displayText(row.medication_name)}</td>
              <td>{displayText(row.dose)}</td>
              <td>{displayText(row.route)}</td>
              <td>{displayText(row.schedule_text)}</td>
              <td>{displayText(row.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : kind === "handoffs" ? (
      <table>
        <thead>
          <tr>
            <th>환자</th>
            <th>교대</th>
            <th>인수인계</th>
            <th>우선순위</th>
            <th>기록 시각</th>
          </tr>
        </thead>
        <tbody>
          {store.handoffs.map((row) => (
            <tr key={row.id}>
              <td>{displayText(patient(row.patient_id))}</td>
              <td>{displayText(row.shift_name)}</td>
              <td>{displayText(row.content)}</td>
              <td>{displayText(row.priority)}</td>
              <td>{displayText(when(row.created_at))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <table>
        <thead>
          <tr>
            <th>환자</th>
            <th>알림</th>
            <th>내용</th>
            <th>심각도</th>
            <th>확인 상태</th>
          </tr>
        </thead>
        <tbody>
          {store.alarms.map((row) => (
            <tr key={row.id}>
              <td>{displayText(patient(row.patient_id))}</td>
              <td>{displayText(row.alarm_type)}</td>
              <td>{displayText(row.message)}</td>
              <td>{displayText(row.severity)}</td>
              <td>{displayText(row.acknowledged_at ? "SAMPLE 확인됨" : "SAMPLE 미확인")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <section className="panel">
      <Title ey="SAMPLE DATA TABLE" title="환자·낙상 알림 표" />
      <p className="muted">
        환자 정보와 낙상 알림 확인에 필요한 데이터만 표시합니다.
      </p>
      <div className="segmented">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            className={kind === value ? "active" : ""}
            onClick={() => setKind(value)}
          >
            {displayText(label)}
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <div className="table-note">데이터만 표시</div>
        {displayText(table)}
      </div>
    </section>
  );
}

type AuthMode = "login" | "signup" | "reset";
type ResetKind = "password" | "username" | "both";

const usernamePattern = /^[A-Za-z0-9_]{4,20}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_EMAIL = "yangjeehoo0925@gmail.com";
const ADMIN_USERNAME = "admin";
const referenceAccountEmailLength = 23;

function accountEmailFontSize(email: string) {
  const length = Array.from(email.trim()).length;
  if (length <= referenceAccountEmailLength) return 13;
  return Math.max(
    7,
    Math.round(((13 * referenceAccountEmailLength) / length) * 10) / 10,
  );
}

function formatAuthError(error: DbErrorLike | null | undefined) {
  const message = error?.message ?? "";
  if (error?.code === "auth/email-already-in-use")
    return "이 이메일은 Firebase Authentication에 이미 등록되어 있습니다. 로그인 탭에서 로그인해 주세요.";
  if (error?.code === "auth/network-request-failed")
    return "Firebase Authentication 서버에 연결하지 못했습니다. 젯슨의 인터넷 연결과 날짜·시간을 확인한 뒤 다시 시도해 주세요.";
  if (error?.code === "auth/unauthorized-domain")
    return "이 웹사이트 주소가 Google 로그인 허용 도메인에 등록되지 않았습니다. 관리자에게 Firebase authorized domain 설정을 요청해 주세요.";
  if (error?.code === "auth/popup-blocked")
    return "브라우저가 로그인 팝업을 차단했습니다. 리디렉션 방식으로 다시 시도해 주세요.";
  if (/invalid api key/i.test(message))
        return "Identity Platform 인증 설정 오류입니다. 관리자에게 설정 확인을 요청해 주세요.";
  if (/invalid login credentials/i.test(message))
    return "아이디 또는 비밀번호가 올바르지 않습니다.";
  if (/아이디 또는 비밀번호가 올바르지 않습니다/.test(message))
    return "아이디 또는 비밀번호가 올바르지 않습니다.";
  if (/user already registered|email-already-in-use/i.test(message))
    return "이미 가입된 이메일입니다. 로그인 탭을 이용해 주세요.";
  if (/password should be at least/i.test(message))
    return "비밀번호는 8자 이상 입력해 주세요.";
  if (/email rate limit exceeded|rate limit/i.test(message))
    return "무료 인증 메일 발송 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.";
  if (/token.*(expired|invalid)|otp.*(expired|invalid)/i.test(message))
    return "인증코드가 만료되었거나 올바르지 않습니다.";
  if (
    error?.code === "23505" ||
    /profiles_username_lower_unique/i.test(message)
  )
    return "이미 사용 중인 아이디입니다.";
  if (/database error saving new user/i.test(message))
    return "회원가입 정보를 저장하지 못했습니다. 아이디가 이미 사용 중이면 다른 아이디를 입력해 주세요. 계속되면 관리자에게 DB 설정 확인을 요청해 주세요.";
  if (/SIGNUP_EMAIL_NOT_ALLOWED|not allowed/i.test(message))
    return "관리자가 승인한 이메일 주소만 회원가입할 수 있습니다.";
  return formatDbError(error);
}

async function ensureProfile(
  user: { id: string; email?: string | null },
  displayName = "",
  username?: string,
) {
  if (!supabase) return;
  const fallbackName =
    displayName.trim() || user.email?.split("@")[0] || "CareFlow 사용자";
  const profile: { id: string; display_name: string; username?: string } = {
    id: user.id,
    display_name: fallbackName,
  };
  if (username?.trim()) profile.username = username.trim();
  const { error } = await supabase
    .from("profiles")
    .upsert(profile, { onConflict: "id" });
  if (error) throw error;
}

function AuthScreen({
  recoveryUser,
  recoveryKind,
  redirectError = "",
}: {
  recoveryUser?: { id: string; email?: string | null };
  recoveryKind?: ResetKind;
  redirectError?: string;
}) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationPending, setVerificationPending] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetKind, setResetKind] = useState<ResetKind>(
    recoveryKind ?? "password",
  );
  const [resetNewUsername, setResetNewUsername] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
  const [resetLinkSent, setResetLinkSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    () => {
      if (typeof window === "undefined") return "";
      const redirectMessage = sessionStorage.getItem("careflow_google_redirect_error");
      sessionStorage.removeItem("careflow_google_redirect_error");
      return redirectMessage ?? "";
    },
  );
  const [confirmationResendAvailable, setConfirmationResendAvailable] =
    useState(false);
  const displayedMessage = message || redirectError;

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setMessage("");
    setVerificationCode("");
    setVerificationPending(false);
    setResetLinkSent(false);
    setConfirmationResendAvailable(false);
  };

  const resetRequest = async (action: "send_link" | "complete_link_reset") => {
    if (!identityAuth) throw new Error("Identity Platform 연결 설정이 없습니다.");
    if (action === "send_link") {
      const identifier = resetIdentifier.trim();
      if (!emailPattern.test(identifier)) {
        throw new Error("비밀번호 재설정에는 가입 이메일을 입력해 주세요.");
      }
      await sendPasswordResetEmail(identityAuth, identifier);
      return "Firebase Identity Platform 비밀번호 재설정 링크를 이메일로 보냈습니다.";
    }
    const { data, error } = await supabase.functions.invoke<{
      ok?: boolean;
      message?: string;
    }>("password-reset", {
      body: {
        action,
        identifier: resetIdentifier.trim(),
        resetKind,
        newUsername: resetNewUsername.trim(),
        newPassword: resetNewPassword,
      },
    });
    if (error) throw error;
    if (!data?.ok)
      throw new Error(data?.message ?? "요청을 처리할 수 없습니다.");
    return data.message ?? "요청이 처리되었습니다.";
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!identityAuth) {
      setMessage(
        "Identity Platform 설정값이 없습니다. NEXT_PUBLIC_FIREBASE_* 환경변수를 확인해 주세요.",
      );
      return;
    }
    if (recovery) {
      setMessage("비밀번호 변경은 Identity Platform 이메일 링크에서 진행해 주세요.");
      return;
    }
    if (mode === "reset") {
      const identifier = resetIdentifier.trim();
      if (resetKind === "username") {
        if (!emailPattern.test(identifier)) {
          setMessage("아이디 찾기에는 가입 이메일을 입력해 주세요.");
          return;
        }
        setBusy(true);
        setMessage("");
        try {
          const response = await fetch(`${CARE_FLOW_API_URL}/api/auth/lookup-username`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: identifier }),
          });
          const result = (await response.json()) as { ok?: boolean; username?: string };
          if (!response.ok || !result.ok || !result.username) {
            throw new Error("아이디 또는 이메일이 올바르지 않습니다.");
          }
          setMessage(`가입된 아이디는 ${result.username}입니다.`);
        } catch (error) {
          setMessage(`아이디 찾기 실패: ${formatAuthError(error as DbErrorLike)}`);
        } finally {
          setBusy(false);
        }
        return;
      }
      if (!emailPattern.test(identifier)) {
        setMessage("비밀번호 재설정에는 가입 이메일을 입력해 주세요.");
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        await sendPasswordResetEmail(identityAuth, identifier);
        setResetLinkSent(true);
        setMessage("비밀번호 재설정 링크를 이메일로 보냈습니다.");
      } catch (error) {
        setMessage(`재설정 링크 발송 실패: ${formatAuthError(error as DbErrorLike)}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    const identityEmail = email.trim();
    const identityUsername = username.trim();
    if (mode === "login" && !usernamePattern.test(identityUsername)) {
      setMessage("로그인 아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
      return;
    }
    if (mode === "signup" && !emailPattern.test(identityEmail)) {
      setMessage("유효한 이메일 주소를 입력해 주세요.");
      return;
    }
    if (mode === "signup" && !usernamePattern.test(identityUsername)) {
      setMessage("아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
      return;
    }
    if (password.length < 8) {
      setMessage("비밀번호는 8자 이상 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const result = await createUserWithEmailAndPassword(
          identityAuth,
          identityEmail,
          password,
        );
        await updateProfile(result.user, {
          displayName: username.trim(),
        });
        const token = await result.user.getIdToken();
        const claimResponse = await fetch(`${CARE_FLOW_API_URL}/api/auth/claim-username`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ username: identityUsername, password }),
        });
        if (!claimResponse.ok) {
          const failure = await claimResponse.json().catch(() => ({})) as { error?: string };
          await deleteUser(result.user);
          throw new Error(failure.error ?? "회원가입 허용 여부를 확인하지 못했습니다.");
        }
        await sendEmailVerification(result.user);
        await identitySignOut(identityAuth);
        setMessage("가입되었습니다. 이메일의 인증 링크를 누른 뒤 로그인해 주세요.");
      } else {
        const lookupResponse = await fetch(`${CARE_FLOW_API_URL}/api/auth/resolve-username`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: identityUsername, password }),
        });
        const lookup = (await lookupResponse.json()) as { ok?: boolean; email?: string };
        if (!lookupResponse.ok || !lookup.ok || !lookup.email) {
          throw new Error("아이디 또는 비밀번호가 올바르지 않습니다.");
        }
        const result = await signInWithEmailAndPassword(
          identityAuth,
          lookup.email,
          password,
        );
        if (
          identityUsername.toLowerCase() === ADMIN_USERNAME &&
          result.user.email?.trim().toLowerCase() === ADMIN_EMAIL &&
          result.user.displayName?.trim().toLowerCase() !== ADMIN_USERNAME
        ) {
          await updateProfile(result.user, { displayName: ADMIN_USERNAME });
          await result.user.getIdToken(true);
        }
        if (
          typeof window !== "undefined" &&
          identityUsername.toLowerCase() === ADMIN_USERNAME &&
          result.user.email?.trim().toLowerCase() === ADMIN_EMAIL
        ) {
          window.sessionStorage.setItem("careflow_admin_login", ADMIN_USERNAME);
        }
        if (!result.user.emailVerified) {
          await sendEmailVerification(result.user);
          await identitySignOut(identityAuth);
          setMessage("먼저 이메일 인증 링크를 확인해 주세요. 새 인증 메일을 보냈습니다.");
        }
      }
    } catch (error) {
      setMessage(`인증 실패: ${formatAuthError(error as DbErrorLike)}`);
    } finally {
      setBusy(false);
    }
    return;
    /* Legacy Supabase flow is retained below only for rollback reference. */
    /* istanbul ignore next */
    if (!supabase) {
      setMessage("Supabase 연결 설정이 없습니다.");
      return;
    }
    if (recoveryUser) {
      if (
        (resetKind === "username" || resetKind === "both") &&
        !usernamePattern.test(resetNewUsername.trim())
      ) {
        setMessage("새 아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
        return;
      }
      if (
        (resetKind === "password" || resetKind === "both") &&
        resetNewPassword.length < 8
      ) {
        setMessage("새 비밀번호는 8자 이상 입력해 주세요.");
        return;
      }
      if (
        (resetKind === "password" || resetKind === "both") &&
        resetNewPassword !== resetPasswordConfirm
      ) {
        setMessage("새 비밀번호가 서로 일치하지 않습니다.");
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        const result = await resetRequest("complete_link_reset");
        setResetNewPassword("");
        setResetPasswordConfirm("");
        setMessage(result);
        await supabase.auth.signOut();
      } catch (error) {
        setMessage(`재설정 실패: ${formatAuthError(error as DbErrorLike)}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "reset") {
      if (
        !emailPattern.test(resetIdentifier.trim()) &&
        !usernamePattern.test(resetIdentifier.trim())
      ) {
        setMessage("가입 시 사용한 이메일 또는 아이디를 입력해 주세요.");
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        const result = await resetRequest("send_link");
        setResetLinkSent(true);
        setMessage(result);
      } catch (error) {
        setMessage(
          `재설정 링크 발송 실패: ${formatAuthError(error as DbErrorLike)}`,
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    const normalizedEmail = email.trim();
    const normalizedUsername = username.trim();
    if (mode === "login" && !usernamePattern.test(normalizedUsername)) {
      setMessage("아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
      return;
    }
    if (mode === "login" && password.length < 8) {
      setMessage("비밀번호는 8자 이상 입력해 주세요.");
      return;
    }
    if (mode === "signup" && !verificationPending) {
      if (!emailPattern.test(normalizedEmail)) {
        setMessage("유효한 이메일 주소를 입력해 주세요.");
        return;
      }
      if (!usernamePattern.test(username.trim())) {
        setMessage("아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
        return;
      }
      if (password.length < 8) {
        setMessage("비밀번호는 8자 이상 입력해 주세요.");
        return;
      }
    }
    if (verificationPending) {
      const token = verificationCode.trim();
      if (!/^\d{8}$/.test(token)) {
        setMessage("이메일로 받은 8자리 숫자 인증코드를 입력해 주세요.");
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        const result = await supabase.auth.verifyOtp({
          email: normalizedEmail,
          token,
          type: "email",
        });
        if (result.error) throw result.error;
        if (result.data.user)
          await ensureProfile(result.data.user, username, username);
        setVerificationPending(false);
        setMessage(
          result.data.session
            ? "이메일 인증이 완료되었습니다. 대시보드를 불러오는 중입니다."
            : "이메일 인증이 완료되었습니다. 로그인해 주세요.",
        );
      } catch (error) {
        setMessage(`인증 실패: ${formatAuthError(error as DbErrorLike)}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.functions.invoke<{
          ok?: boolean;
          message?: string;
          user?: { id: string; email?: string | null };
          session?: Session | null;
        }>("signup-start", {
          body: {
            email: normalizedEmail,
            username: normalizedUsername,
            password,
          },
        });
        if (error) throw error;
        if (!data?.ok || !data.user) {
          throw new Error(data?.message ?? "회원가입에 실패했습니다.");
        }
        if (data.session) {
          await ensureProfile(data.user, normalizedUsername, normalizedUsername);
          setMessage("회원가입 및 로그인이 완료되었습니다.");
        } else {
          setVerificationPending(true);
          setMessage(
            "입력한 이메일로 8자리 숫자 인증코드를 보냈습니다. 이메일 입력란 아래에 코드를 입력해 주세요.",
          );
        }
        return;
      }
      if (mode === "login") {
        const { data, error } = await supabase.functions.invoke<{
          ok?: boolean;
          code?: string;
          message?: string;
          session?: { access_token: string; refresh_token: string };
        }>("username-login", {
          body: { username: normalizedUsername, password },
        });
        if (error) throw error;
        if (!data?.ok || !data.session) {
          const authError = new Error(data?.message ?? "아이디 또는 비밀번호가 올바르지 않습니다.") as DbErrorLike;
          authError.code = data?.code;
          throw authError;
        }
        const { error: sessionError } = await supabase.auth.setSession(data.session);
        if (sessionError) throw sessionError;
        setMessage("로그인되었습니다. 대시보드를 불러오는 중입니다.");
        return;
      }
    } catch (error) {
      const authError = error as DbErrorLike;
      const emailNotConfirmed = /email_not_confirmed/i.test(
        authError.message ?? "",
      );
      setConfirmationResendAvailable(emailNotConfirmed && mode !== "login");
      setVerificationPending(emailNotConfirmed && mode !== "login");
      setMessage(`인증 실패: ${formatAuthError(authError)}`);
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (identityAuth) {
      setMessage("인증코드는 사용하지 않습니다. 이메일의 인증 링크를 확인해 주세요.");
      return;
    }
    if (mode === "reset") {
      if (!resetIdentifier.trim()) {
        setMessage("먼저 이메일 또는 아이디를 입력해 주세요.");
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        setResetLinkSent(true);
        setMessage(await resetRequest("send_link"));
      } catch (error) {
        setMessage(
          `재설정 링크 재전송 실패: ${formatAuthError(error as DbErrorLike)}`,
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!supabase || !emailPattern.test(email.trim())) {
      setMessage("먼저 유효한 이메일 주소를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
      });
      if (error) throw error;
      setMessage(
        "새 8자리 숫자 인증코드를 요청했습니다. 이메일을 확인해 주세요.",
      );
    } catch (error) {
      setMessage(
        `인증코드 재전송 실패: ${formatAuthError(error as DbErrorLike)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (identityAuth) {
      setMessage("인증코드는 사용하지 않습니다. 이메일의 인증 링크를 확인해 주세요.");
      return;
    }
    if (!supabase || !emailPattern.test(email.trim())) {
      setMessage("먼저 가입한 이메일 주소를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
      });
      if (error) throw error;
      setConfirmationResendAvailable(false);
      setVerificationPending(true);
      setMessage(
        "새 8자리 숫자 인증코드를 보냈습니다. 이메일의 숫자를 입력해 주세요.",
      );
    } catch (error) {
      setMessage(
        `인증 메일 재발송 실패: ${formatAuthError(error as DbErrorLike)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const googleLogin = async () => {
    if (!identityAuth || !identityConfigured) {
      setMessage("Identity Platform 설정값이 없습니다.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
      // Jetson's Chromium frequently blocks the auxiliary popup. Starting
      // with redirect preserves the click gesture and avoids a blank popup.
      if (/(?:Chromium|Chrome)\//i.test(userAgent) && !/Edg\//i.test(userAgent)) {
        setMessage("Google 로그인 화면으로 이동합니다…");
        await signInWithRedirect(identityAuth, googleProvider);
        return;
      }
      await signInWithPopup(identityAuth, googleProvider);
    } catch (error) {
      const code = (error as DbErrorLike).code;
      // Chromium on the Jetson can block the auxiliary Google popup even
      // though the same OAuth flow is valid. Redirect keeps the user gesture
      // and does not weaken TLS or authentication checks.
      if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
        try {
          await signInWithRedirect(identityAuth, googleProvider);
          return;
        } catch (redirectError) {
          setMessage(`Google 로그인 실패: ${formatAuthError(redirectError as DbErrorLike)}`);
          setBusy(false);
          return;
        }
      }
      setMessage(`Google 로그인 실패: ${formatAuthError(error as DbErrorLike)}`);
      setBusy(false);
    }
  };

  const recovery = Boolean(recoveryUser);
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <Logo />
          <span className="auth-badge">GOOGLE IDENTITY PLATFORM</span>
        </div>
        <p className="auth-kicker">CAREFLOW DASHBOARD 2</p>
        <h1 id="auth-title">
          {displayText(recovery
            ? "계정 재설정"
            : mode === "reset"
              ? "계정 재설정"
              : `CareFlow에 ${mode === "login" ? "로그인" : "가입"}`)}
        </h1>
              <p className="auth-description">
          {displayText(recovery
            ? "이메일 링크로 본인 확인이 완료되었습니다. 변경할 정보를 입력해 주세요."
            : mode === "reset"
              ? "아이디 찾기와 비밀번호 재설정은 가입 이메일로 진행합니다."
              : "Google Identity Platform으로 안전하게 로그인하는 낙상 감지 대시보드입니다.")}
        </p>
        {recovery ? (
          <p className="auth-field-help auth-recovery-note">
            {displayText(recoveryUser?.email ?? "등록 이메일")}의 재설정 링크를 통해 안전하게
            접근했습니다.
          </p>
        ) : mode === "reset" ? (
          <button
            type="button"
            className="auth-link auth-reset-back"
            onClick={() => changeMode("login")}
          >
            ← 로그인으로 돌아가기
          </button>
        ) : (
          <div className="auth-tabs" role="tablist" aria-label="인증 방식">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => changeMode("login")}
              role="tab"
              aria-selected={mode === "login"}
            >
              로그인
            </button>
            <button
              type="button"
              className={mode === "signup" ? "active" : ""}
              onClick={() => changeMode("signup")}
              role="tab"
              aria-selected={mode === "signup"}
            >
              회원가입
            </button>
          </div>
        )}
        <form id="auth-form" className="auth-form" onSubmit={submit}>
          {recovery ? (
            <>
              <label>
                재설정 대상
                <select
                  value={resetKind}
                  onChange={(event) =>
                    setResetKind(event.target.value as ResetKind)
                  }
                >
                  <option value="password">비밀번호 재설정</option>
                  <option value="username">아이디 찾기</option>
                  <option value="both">아이디와 비밀번호 모두 재설정</option>
                </select>
              </label>
              {(resetKind === "username" || resetKind === "both") && (
                <label>
                  새 아이디
                  <input
                    required
                    minLength={4}
                    maxLength={20}
                    pattern="[A-Za-z0-9_]{4,20}"
                    autoComplete="username"
                    value={resetNewUsername}
                    onChange={(event) =>
                      setResetNewUsername(event.target.value)
                    }
                    placeholder="영문·숫자·밑줄 4~20자"
                  />
                </label>
              )}
              {(resetKind === "password" || resetKind === "both") && (
                <>
                  <label>
                    새 비밀번호
                    <input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      value={resetNewPassword}
                      onChange={(event) =>
                        setResetNewPassword(event.target.value)
                      }
                      placeholder="8자 이상"
                    />
                  </label>
                  <label>
                    새 비밀번호 확인
                    <input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      value={resetPasswordConfirm}
                      onChange={(event) =>
                        setResetPasswordConfirm(event.target.value)
                      }
                      placeholder="새 비밀번호를 한 번 더 입력"
                    />
                  </label>
                </>
              )}
            </>
          ) : mode === "reset" ? (
            <>
              <label>
                  {resetKind === "username" ? "가입 이메일" : "아이디 또는 이메일"}
                <input
                  required
                  value={resetIdentifier}
                  onChange={(event) => setResetIdentifier(event.target.value)}
                  placeholder={resetKind === "username" ? "가입 시 사용한 이메일" : "가입 시 사용한 이메일 또는 아이디"}
                  disabled={resetLinkSent}
                />
                <small className="auth-field-help">
                  재설정 링크는 등록된 이메일 주소로 발송됩니다.
                </small>
              </label>
              <label>
                  확인할 기능
                <select
                  value={resetKind}
                  onChange={(event) =>
                    setResetKind(event.target.value as ResetKind)
                  }
                  disabled={resetLinkSent}
                >
                  <option value="password">비밀번호 재설정</option>
                  <option value="username">아이디 재설정</option>
                </select>
              </label>
              {resetLinkSent && (
                <p className="auth-field-help">
                  메일의 “재설정 링크”를 열어 새 정보를 입력해 주세요.
                </p>
              )}
            </>
          ) : (
            <>
              {mode === "login" && !verificationPending ? (
                <label>
                  아이디
                  <input
                    required
                    minLength={4}
                    maxLength={20}
                    pattern="[A-Za-z0-9_]{4,20}"
                    autoComplete="username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="영문·숫자·밑줄 4~20자"
                  />
                </label>
              ) : (
                <label>
                  이메일
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@example.com"
                    disabled={verificationPending}
                  />
                  {verificationPending && (
                    <small className="auth-field-help">
                      승인 이메일이면 인증 절차를 진행할 수 있습니다.
                    </small>
                  )}
                </label>
              )}
              {verificationPending && (
                <label>
                  이메일 인증코드
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{8}"
                    maxLength={8}
                    value={verificationCode}
                    onChange={(event) =>
                      setVerificationCode(
                        event.target.value.replace(/\D/g, "").slice(0, 8),
                      )
                    }
                    placeholder="이메일로 받은 8자리 숫자"
                  />
                  <small className="auth-field-help">
                    이메일로 받은 8자리 숫자를 입력해 주세요.
                  </small>
                </label>
              )}
              {mode === "signup" && !verificationPending && (
                <label>
                  아이디
                  <input
                    required
                    minLength={4}
                    maxLength={20}
                    pattern="[A-Za-z0-9_]{4,20}"
                    autoComplete="username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="영문·숫자·밑줄 4~20자"
                  />
                  <small className="auth-field-help">
                    관리자가 승인한 이메일만 가입할 수 있습니다.
                  </small>
                </label>
              )}
              {mode === "signup" && !verificationPending && (
                <label>
                  비밀번호
                  <input
                    required
                    minLength={8}
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="8자 이상"
                  />
                </label>
              )}
              {mode === "login" && !verificationPending && (
                <label>
                  비밀번호
                  <input
                    required
                    minLength={6}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="6자 이상"
                  />
                </label>
              )}
            </>
          )}
          <button className="auth-submit" disabled={busy}>
            {displayText(busy
              ? "처리 중…"
              : recovery
                ? "변경사항 저장"
                : mode === "reset"
                  ? resetLinkSent
                    ? "재설정 링크 다시 보내기"
                    : "재설정 링크 받기"
                    : verificationPending
                      ? "이메일 인증"
                      : mode === "login"
                        ? "로그인"
                        : "회원가입")}
          </button>
        </form>
        {verificationPending && (
          <button
            type="button"
            className="auth-resend"
            onClick={() => void resendCode()}
            disabled={busy}
          >
            인증코드 다시 보내기
          </button>
        )}
        {confirmationResendAvailable && (
          <button
            type="button"
            className="auth-resend"
            onClick={() => void resendConfirmation()}
            disabled={busy}
          >
            인증 메일 다시 보내기
          </button>
        )}
        {!recovery && mode === "login" && (
          <button
            type="button"
            className="auth-link auth-forgot"
            onClick={() => changeMode("reset")}
          >
            아이디·비밀번호 재설정
          </button>
        )}
        {!recovery && mode !== "reset" && (
          <>
            <div className="auth-divider">
              <span>또는</span>
            </div>
            <button
              type="button"
              className="google-button"
              onClick={() => void googleLogin()}
              disabled={busy || verificationPending}
            >
              G&nbsp;&nbsp; Google로 계속하기
            </button>
          </>
        )}
        {displayedMessage && (
          <p
            className={`auth-message ${displayedMessage.includes("실패") ? "error" : "success"}`}
            role="status"
            aria-live="polite"
          >
            {displayText(displayedMessage)}
          </p>
        )}
        <p className="auth-note">
          데이터만 사용하며, 승인된 이메일만 가입 가능합니다.
          <br />
          현재 사이트 주소로 인증 메일을 받아야 로그인할 수 있습니다.
        </p>
      </section>
    </main>
  );
}

export default function Home() {
  const [session, setSession] = useState<IdentityUser | null>(null);
  const [redirectError, setRedirectError] = useState("");
  const [recoveryUser] = useState<{
    id: string;
    email?: string | null;
  } | null>(null);
  const [recoveryKind] = useState<ResetKind>(() => {
    if (typeof window === "undefined") return "password";
    const queryKind = new URLSearchParams(window.location.search).get(
      "reset_kind",
    );
    return queryKind === "password" ||
      queryKind === "username" ||
      queryKind === "both"
      ? queryKind
      : "password";
  });
  const [checking, setChecking] = useState(() => Boolean(identityAuth));

  useEffect(() => {
    if (!identityAuth) return;
    let mounted = true;
    void getRedirectResult(identityAuth)
      .then((result) => {
        if (!mounted || !result?.user) return;
        setSession(result.user);
        setRedirectError("");
        setChecking(false);
      })
      .catch((error) => {
        if (!mounted) return;
        setRedirectError(`Google 로그인 실패: ${formatAuthError(error as DbErrorLike)}`);
        setChecking(false);
      });
    const unsubscribe = onAuthStateChanged(identityAuth, (nextUser) => {
      if (!mounted) return;
      setSession(nextUser?.emailVerified || nextUser?.providerData.some((provider) => provider.providerId === "google.com") ? nextUser : null);
      setChecking(false);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  if (checking)
    return (
      <main className="auth-shell">
        <section className="auth-card auth-loading">
          <Logo />
          <p>Google Identity Platform 인증 상태를 확인하는 중입니다…</p>
        </section>
      </main>
    );
  if (!identityConfigured || !identityAuth)
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <Logo />
          <p className="auth-message error">
            Google Identity Platform 설정값을 확인해 주세요.
          </p>
        </section>
      </main>
    );
  if (recoveryUser)
    return (
      <AuthScreen recoveryUser={recoveryUser} recoveryKind={recoveryKind} />
    );
  if (!session) return <AuthScreen redirectError={redirectError} />;
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("camera") === "send") return <SmartphoneCapturePage />;
  return (
    <DashboardPage
      key={session.uid}
      userId={session.uid}
      userEmail={session.email ?? "CareFlow 사용자"}
      userUsername={session.displayName ?? ""}
      onSignOut={async () => {
        if (identityAuth) await identitySignOut(identityAuth);
      }}
    />
  );
}
