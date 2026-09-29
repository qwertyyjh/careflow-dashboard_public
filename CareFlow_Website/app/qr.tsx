"use client";


import {displayText} from './display-text.mjs';
import { FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import jsQR from "jsqr";
import { normalizeQrColor, renderQrRgba } from "./qr-design.mjs";
import { patientAgeLabel } from "./patient-age";
import { identityAuth } from './identity-client';

export type QrPatient = {
  hospital_domain_id?: string;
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
};

export type QrToken = {
  id: string;
  patient_id: string;
  token_code: string;
  token_hash: string;
  revoked_at: string | null;
  data_origin: string;
  expires_at?: string;
};

type QrVital = { patient_id: string; measured_at: string; temperature_c: number | null; systolic_bp: number | null; diastolic_bp: number | null; pulse: number | null; oxygen_saturation: number | null; note: string | null };
type QrInfusion = { patient_id: string; fluid_name: string; total_volume_ml: number; remaining_volume_ml: number | null; rate_ml_per_hour: number | null; status: string; note: string | null };
type QrMedication = { patient_id: string; medication_name: string; dose: string; route: string; schedule_text: string; status: string; note: string | null };
type QrHandoff = { patient_id: string; shift_name: string; content: string; priority: string };
type QrAlarm = { id:string; patient_id?:string|null; acknowledged_at?:string|null; occurred_at?:string };

type QrWorkspaceProps = {
  patients: QrPatient[];
  tokens: QrToken[];
  vitals: QrVital[];
  infusions: QrInfusion[];
  medications: QrMedication[];
  handoffs: QrHandoff[];
  alarms: QrAlarm[];
  onSaved: () => Promise<void>;
  initialCode?: string;
  showKoreanAge?: boolean;
  isAdmin?: boolean;
};

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> };

async function qrRequest(path:string,body?:unknown,method?:'GET'|'PATCH'){
  const token=await identityAuth?.currentUser?.getIdToken();
  if(!token)throw new Error('다시 로그인해 주세요.');
  const response=await fetch(`/api/qr/${path}`,{method:method||(body?'POST':'GET'),headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.error||'QR 요청을 처리하지 못했습니다.');
  return data;
}

type QrLookup = { token: string };

function extractLookup(value: string): QrLookup | null {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    const payload = url.searchParams.get("qr") ?? trimmed;
    const match = /^CF3\.([A-Za-z0-9_-]{43})$/.exec(payload);
    return match ? { token: match[1] } : null;
  } catch {
    const match = /^CF3\.([A-Za-z0-9_-]{43})$/.exec(trimmed);
    return match ? { token: match[1] } : null;
  }
}

export function formatQrCode(code: string) {
  return /^\d{8}$/.test(code)?code.replace(/^(\d{4})(\d{4})$/, "$1-$2"):"보안 QR";
}

export { patientAgeLabel };

export function createQrPayload(token: string) {
  return `https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app/?qr=${encodeURIComponent(`CF3.${token}`)}`;
}

export function QrCodePreview({ code, token, patientName, birthDate, birthYear, showKoreanAge = false, compact = false }: { code: string; token: string; patientName: string; birthDate?: string | null; birthYear: number | null; showKoreanAge?: boolean; compact?: boolean }) {
  return <div className={`qr-inline-preview${compact ? " compact" : ""}`}>
    <LocalQrCanvas payload={createQrPayload(token)} patientName={displayText(patientName)} compact={compact} />
    <div><strong>{displayText(formatQrCode(code))}</strong><span>{displayText(patientAgeLabel({ birth_date: birthDate, birth_year: birthYear }, showKoreanAge))}</span></div>
  </div>;
}

type PrintPaper = "a4" | "a5" | "b5" | "card";
type QrDisplayMode = "standard" | "color";
type QrPartitionCount = 1 | 2 | 3 | 4;
type QrPartitionAxis = "horizontal" | "vertical";
type QrMatrix = { size: number; get: (row: number, column: number) => boolean };

const qrPalette = ["#173b34", "#1e3a5f", "#4a235a", "#3b2f2f"];
const printPaperOptions: Array<{ value: PrintPaper; label: string; cssSize: string; className: string }> = [
  { value: "a4", label: "A4 (210 × 297mm)", cssSize: "A4 portrait", className: "paper-a4" },
  { value: "a5", label: "A5 (148 × 210mm)", cssSize: "A5 portrait", className: "paper-a5" },
  { value: "b5", label: "B5 (176 × 250mm)", cssSize: "B5 portrait", className: "paper-b5" },
  { value: "card", label: "환자 카드 (100 × 70mm)", cssSize: "100mm 70mm", className: "paper-card" },
];

function LocalQrCanvas({ payload, patientName, compact = false, className = "" }: { payload: string; patientName: string; compact?: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [matrix, setMatrix] = useState<QrMatrix | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("qr").then(({ default: encodeQR }) => {
      const bordered = encodeQR(payload, "raw", { ecc: "high", border: 1 });
      const raw = bordered.slice(1, -1).map((row) => row.slice(1, -1));
      if (!cancelled) setMatrix({ size: raw.length, get: (row, column) => Boolean(raw[row]?.[column]) });
    });
    return () => { cancelled = true; };
  }, [payload]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matrix) return;
    const rendered = renderQrRgba({ matrix, pixelSize: compact ? 144 : 440, colors: ["#173b34"], partitions: 1, axis: "horizontal", marginModules: 4 });
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    canvas.width = rendered.size;
    canvas.height = rendered.size;
    const image = context.createImageData(rendered.size, rendered.size);
    image.data.set(rendered.data);
    context.putImageData(image, 0, 0);
  }, [compact, matrix]);

  return matrix ? <canvas ref={canvasRef} className={`qr-visual qr-local-canvas ${className}`} role="img" aria-label={displayText(`${patientName} 환자 QR코드`)} data-qr-renderer="local" data-qr-ready="true" /> : <div className={`qr-visual qr-color-loading ${className}`} role="status">QR코드 생성 중…</div>;
}

function ColorQrCanvas({ payload, patientName, colors, partitions, axis, onReady }: { payload: string; patientName: string; colors: string[]; partitions: QrPartitionCount; axis: QrPartitionAxis; onReady: (payload: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [matrixState, setMatrixState] = useState<{ code: string; matrix: QrMatrix } | null>(null);
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(null);
  const matrix = matrixState?.code === payload ? matrixState.matrix : null;
  const error = errorState?.code === payload ? errorState.message : "";

  useEffect(() => {
    let cancelled = false;
    void import("qr")
      .then(({ default: encodeQR }) => {
        const bordered = encodeQR(payload, "raw", { ecc: "high", border: 1 });
        const raw = bordered.slice(1, -1).map((row) => row.slice(1, -1));
        if (!cancelled) {
          setErrorState(null);
          setMatrixState({ code: payload, matrix: { size: raw.length, get: (row, column) => Boolean(raw[row]?.[column]) } });
        }
      })
      .catch(() => {
        if (!cancelled) setErrorState({ code: payload, message: "색상 QR을 만들 수 없습니다." });
      });
    return () => { cancelled = true; };
  }, [payload]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matrix) return;
    const rendered = renderQrRgba({ matrix, pixelSize: 440, colors, partitions, axis, marginModules: 4 });
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    canvas.width = rendered.size;
    canvas.height = rendered.size;
    const image = context.createImageData(rendered.size, rendered.size);
    image.data.set(rendered.data);
    context.putImageData(image, 0, 0);
    onReady(payload);
  }, [axis, colors, matrix, onReady, partitions, payload]);

  if (error) return <div className="qr-color-fallback"><p>{displayText(error)}</p><LocalQrCanvas payload={payload} patientName={displayText(patientName)} className="qr-color-fallback-canvas" /></div>;
  if (!matrix) return <div className="qr-visual qr-color-loading" role="status" aria-live="polite">색상 QR 생성 중…</div>;
  return <canvas ref={canvasRef} className="qr-visual qr-color-canvas" role="img" aria-label={displayText(`${patientName} 환자 ${partitions}색 ${axis === "horizontal" ? "가로" : "세로"} 분할 QR코드`)} data-qr-renderer="local-color" data-qr-ready="true" data-qr-partitions={partitions} data-qr-axis={axis} />;
}

function QrImage({ code, token, patientName, birthDate, birthYear, showKoreanAge = false }: { code: string; token: string; patientName: string; birthDate?: string | null; birthYear: number | null; showKoreanAge?: boolean }) {
  const controlId=useId();
  const [printPaper, setPrintPaper] = useState<PrintPaper>("a4");
  const [displayMode, setDisplayMode] = useState<QrDisplayMode>("standard");
  const [partitions, setPartitions] = useState<QrPartitionCount>(1);
  const [axis, setAxis] = useState<QrPartitionAxis>("horizontal");
  const [colors, setColors] = useState(qrPalette);
  const [colorReadyFor, setColorReadyFor] = useState<string | null>(null);
  const payload = createQrPayload(token);
  const selectedPaper = printPaperOptions.find((option) => option.value === printPaper) ?? printPaperOptions[0];
  const markColorReady = useCallback((readyCode: string) => setColorReadyFor(readyCode), []);
  const updateColor = (index: number, value: string) => {
    const safeColor = normalizeQrColor(value);
    setColorReadyFor(null);
    setColors((current) => current.map((color, colorIndex) => colorIndex === index ? safeColor : color));
  };
  const print = () => {
    if (displayMode === "color" && colorReadyFor !== code) return;
    const style = document.createElement("style");
    style.dataset.careflowPrintStyle = "true";
    style.textContent = `@media print { @page { size: ${selectedPaper.cssSize}; margin: 0; } }`;
    document.head.appendChild(style);
    const cleanup = () => { style.remove(); window.removeEventListener("afterprint", cleanup); };
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  };
  return <div className={`qr-print-sheet ${selectedPaper.className}`}>
    <div className="qr-print-title">CareFlow 환자 식별표</div>
    <h3>{displayText(patientName)}</h3>
    <p>{displayText(patientAgeLabel({ birth_date: birthDate, birth_year: birthYear }, showKoreanAge))}</p>
    {displayMode === "standard" ? <LocalQrCanvas payload={payload} patientName={displayText(patientName)} /> : <ColorQrCanvas key={payload} payload={payload} patientName={displayText(patientName)} colors={colors.slice(0, partitions)} partitions={partitions} axis={axis} onReady={markColorReady} />}
    <strong>보안 QR</strong>
    <small>QR 안에는 환자정보가 없습니다. 로그인 후 병원 권한으로만 조회할 수 있습니다.</small>
    <fieldset className="qr-style-controls">
      <legend>QR 표시 방식</legend>
      <div className="qr-mode-switch">
        <label aria-label="기본 QR" htmlFor={`qr-standard-${controlId}`} className={displayMode === "standard" ? "active" : ""}><input id={`qr-standard-${controlId}`} aria-label="기본 QR" type="radio" name={`qr-display-${controlId}`} value="standard" checked={displayMode === "standard"} onChange={() => setDisplayMode("standard")} /><span><b>기본 QR</b><small>이 기기 안에서 생성</small></span></label>
        <label aria-label="색상 QR" htmlFor={`qr-color-${controlId}`} className={displayMode === "color" ? "active" : ""}><input id={`qr-color-${controlId}`} aria-label="색상 QR" type="radio" name={`qr-display-${controlId}`} value="color" checked={displayMode === "color"} onChange={() => { setColorReadyFor(null); setDisplayMode("color"); }} /><span><b>색상 QR</b><small>기기 안에서 빠르게 생성</small></span></label>
      </div>
      {displayMode === "color" && <div className="qr-color-options">
        <label>색상 수<select value={partitions} onChange={(event) => { setColorReadyFor(null); setPartitions(Number(event.target.value) as QrPartitionCount); }}><option value={1}>1색</option><option value={2}>2분할 · 2색</option><option value={3}>3분할 · 3색</option><option value={4}>4분할 · 4색</option></select></label>
        {partitions > 1 && <div className="qr-axis-options" role="group" aria-label="QR 색상 분할 방향"><button type="button" className={axis === "horizontal" ? "active" : ""} aria-pressed={axis === "horizontal"} onClick={() => { setColorReadyFor(null); setAxis("horizontal"); }}>가로 · 좌→우</button><button type="button" className={axis === "vertical" ? "active" : ""} aria-pressed={axis === "vertical"} onClick={() => { setColorReadyFor(null); setAxis("vertical"); }}>세로 · 위→아래</button></div>}
        <div className="qr-color-grid">{colors.slice(0, partitions).map((color, index) => <label key={index}><span>색상 {displayText(index + 1)}</span><input type="color" value={color} onChange={(event) => updateColor(index, event.target.value)} aria-label={displayText(`QR 색상 ${index + 1}`)} /><code>{displayText(color.toUpperCase())}</code></label>)}</div>
        <small className="qr-color-help">세 모서리의 위치 표시는 첫 번째 색상으로 고정합니다. 너무 밝은 색은 스캔 안정성을 위해 자동으로 진하게 조정됩니다.</small>
      </div>}
    </fieldset>
    <label className="qr-paper-select">인쇄 용지<select value={printPaper} onChange={(event) => setPrintPaper(event.target.value as PrintPaper)}>{printPaperOptions.map((option) => <option value={option.value} key={option.value}>{displayText(option.label)}</option>)}</select></label>
    <small className="qr-print-help">선택한 용지 크기에 맞춰 여백을 포함해 한 장으로 출력됩니다.</small>
    <button className="outline-button qr-print-button" type="button" onClick={print} disabled={displayMode === "color" && colorReadyFor !== code}>{displayMode === "color" && colorReadyFor !== code ? "색상 QR 생성 중…" : "환자 식별표 인쇄"}</button>
  </div>;
}

function CameraScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const onCodeRef = useRef(onCode);
  const [status, setStatus] = useState("카메라 권한을 확인하는 중입니다.");
  const [detectedCodes, setDetectedCodes] = useState<string[]>([]);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  const stopCamera = useCallback(() => {
    cancelledRef.current = true;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    const requestCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("카메라 API를 사용할 수 없습니다.", "NotSupportedError");
      try {
        return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (error) {
        if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) throw error;
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
    };
    const explainCameraError = (error: unknown) => {
      const name = error instanceof DOMException ? error.name : "";
      if (!window.isSecureContext || name === "SecurityError") return "보안을 위해 HTTPS에서만 카메라를 사용할 수 있습니다. 주소가 https://인지 확인해 주세요.";
      if (name === "NotAllowedError") return "카메라 권한이 거부되었습니다. Safari 설정에서 이 웹사이트의 카메라를 허용한 후 다시 시도해 주세요.";
      if (name === "NotFoundError") return "사용 가능한 카메라를 찾지 못했습니다. 카메라가 연결되어 있는지 확인해 주세요.";
      if (name === "NotReadableError") return "카메라가 다른 앱에서 사용 중입니다. 다른 앱을 닫고 다시 시도해 주세요.";
      return "카메라를 열 수 없습니다. 브라우저 권한을 허용하거나 아래 8자리 숫자 코드를 사용해 주세요.";
    };
    const start = async () => {
      const detectorType = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      try {
        const stream = await requestCamera();
        if (cancelledRef.current || !videoRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (cancelledRef.current) return;
        setDetectedCodes([]);
        setStatus(detectorType ? "QR코드를 화면 안에 맞춰 주세요." : "QR코드를 화면 안에 맞춰 주세요. 자동 호환 판독 중입니다.");
        const detector = detectorType ? new detectorType({ formats: ["qr_code"] }) : null;
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d", { willReadFrequently: true });
        const scan = async () => {
          if (cancelledRef.current || !videoRef.current) return;
          let codes: string[] = [];
          try {
            if (detector) {
              const results = await detector.detect(videoRef.current);
              codes = results.map((result) => result.rawValue ?? "").filter((value) => Boolean(extractLookup(value)));
            }
          } catch { /* 카메라 프레임이 준비되지 않은 동안은 다음 프레임에서 재시도 */ }
          if (!codes.length && canvas && context && videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
            const maxWidth = 720;
            const width = Math.min(videoRef.current.videoWidth, maxWidth);
            const height = Math.round(width * videoRef.current.videoHeight / videoRef.current.videoWidth);
            canvas.width = width;
            canvas.height = height;
            context.drawImage(videoRef.current, 0, 0, width, height);
            const result = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "attemptBoth" });
            const value = result?.data ?? "";
            if (extractLookup(value)) codes = [value];
          }
          codes = Array.from(new Set(codes));
          if (codes.length > 1) {
            stopCamera();
            setDetectedCodes(codes);
            setStatus("QR코드가 여러 개 감지되었습니다. 조회할 코드를 하나 선택해 주세요.");
            return;
          }
          if (codes.length === 1) { stopCamera(); onCodeRef.current(codes[0]); return; }
          timerRef.current = window.setTimeout(() => void scan(), 450);
        };
        void scan();
      } catch (error) {
        if (!cancelledRef.current) setStatus(explainCameraError(error));
      }
    };
    void start();
    return stopCamera;
  }, [stopCamera]);

  const closeCamera = () => { stopCamera(); onClose(); };
  const chooseDetectedCode = (code: string) => { onCodeRef.current(code); onClose(); };
  return <div className="qr-camera"><div className="qr-camera-head"><b>QR코드 스캔</b><div className="qr-camera-actions"><button className="outline-button mini" type="button" onClick={closeCamera}>카메라 끄기</button><button className="modal-close qr-camera-close" type="button" onClick={closeCamera} aria-label="QR 스캔 닫기">×</button></div></div>{detectedCodes.length > 1 ? <div className="qr-detected-list"><p className="muted">여러 코드가 감지되었습니다. 조회할 환자 코드를 선택하세요.</p>{detectedCodes.map((code, index) => <button className="outline-button" type="button" key={code} onClick={() => chooseDetectedCode(code)}>QR코드 {displayText(index + 1)} · {displayText(formatQrCode(code))}</button>)}</div> : <video ref={videoRef} playsInline muted aria-label="QR코드 카메라 미리보기" />}<canvas ref={canvasRef} className="qr-scanner-canvas" aria-hidden="true" /><p className="muted">{displayText(status)}</p></div>;
}

function latest<T extends { patient_id: string }>(rows: T[], patientId: string) { return rows.find((row) => row.patient_id === patientId); }

export default function QrWorkspace({ patients, tokens, vitals, infusions, medications, handoffs, alarms, onSaved, initialCode = "", showKoreanAge = false, isAdmin = false }: QrWorkspaceProps) {
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [resolvedPatientId, setResolvedPatientId] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [message, setMessage] = useState("");
  const lastAutoLookup = useRef("");
  const summaryRef = useRef<HTMLElement>(null);
  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId);
  const resolvedPatient = patients.find((patient) => patient.id === resolvedPatientId);
  const selectedToken = tokens.find((token) => token.patient_id === selectedPatientId && !token.revoked_at);
  const resolvedToken = tokens.find((token) => token.patient_id === resolvedPatientId && !token.revoked_at);
  const resolvedVital = resolvedPatient ? latest(vitals, resolvedPatient.id) : undefined;
  const resolvedInfusion = resolvedPatient ? latest(infusions, resolvedPatient.id) : undefined;
  const resolvedMedication = resolvedPatient ? latest(medications, resolvedPatient.id) : undefined;
  const resolvedHandoff = resolvedPatient ? latest(handoffs, resolvedPatient.id) : undefined;
  const selectedCode = selectedToken?.token_code ?? "";

  const lookup = useCallback(async (rawCode: string) => {
    setMessage("");
    const lookupValue = extractLookup(rawCode);
    if (!lookupValue) { setMessage("유효하지 않는 QR코드입니다."); return; }
    try {
      const result=await qrRequest('lookup',{token:lookupValue.token,...(isAdmin?{hospitalId:patients[0]?.hospital_domain_id||''}:{})});
      const patientId=String(result?.patientId||'');
      if(!patients.some(patient=>patient.id===patientId))throw new Error('병원 내 환자를 찾을 수 없습니다.');
      setResolvedPatientId(patientId);setSelectedPatientId(patientId);setMessage("환자 요약 카드를 불러왔습니다.");setCameraOpen(false);
    } catch(error) { setMessage(error instanceof Error?error.message:"QR코드를 조회하지 못했습니다."); }
  }, [isAdmin, patients]);

  useEffect(() => {
    if (!initialCode || !patients.length) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (lastAutoLookup.current === initialCode || url.searchParams.get("qr") !== initialCode) return;
      lastAutoLookup.current = initialCode;
      url.searchParams.delete("qr");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      void lookup(initialCode);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialCode, lookup, patients.length]);

  useEffect(() => {
    if (!resolvedPatientId) return;
    summaryRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    summaryRef.current?.focus({ preventScroll: true });
  }, [resolvedPatientId]);

  const currentSummary = resolvedPatient ? [
    ["수액 진행", resolvedInfusion ? `${resolvedInfusion.fluid_name} · ${resolvedInfusion.remaining_volume_ml ?? "-"}/${resolvedInfusion.total_volume_ml}ml` : "SAMPLE 기록 없음"],
    ["투약 확인", resolvedMedication ? `${resolvedMedication.medication_name} · ${resolvedMedication.status}` : "SAMPLE 기록 없음"],
    ["최근 활력징후", resolvedVital ? `${resolvedVital.temperature_c ?? "-"}°C · ${resolvedVital.systolic_bp ?? "-"}/${resolvedVital.diastolic_bp ?? "-"} · 맥박 ${resolvedVital.pulse ?? "-"}` : "SAMPLE 기록 없음"],
    ["인수인계", resolvedHandoff?.content ?? "SAMPLE 기록 없음"],
  ] : [];

  return <div className="qr-workspace"><section className="panel qr-intro"><TitleQr title="QR 스캔 · 환자 요약 카드" /><p className="muted">QR에는 환자 이름·생년월일·병실 등 환자정보가 포함되지 않습니다. 로그인한 병원 담당자가 Cloud SQL에서 토큰을 확인한 뒤 조회합니다.</p><div className="qr-actions"><button className="primary-button" type="button" onClick={() => { setMessage(""); setCameraOpen(true); }}>카메라로 QR 스캔</button></div>{cameraOpen && <CameraScanner onCode={(code) => void lookup(code)} onClose={() => setCameraOpen(false)} />}{message && <p className={message.includes("유효하지") || message.includes("실패") || message.includes("찾지") || message.includes("확인") ? "form-error" : "form-success"}>{displayText(message)}</p>}</section><QrAdminSettings hospitalId={patients[0]?.hospital_domain_id||""} onSaved={onSaved} /><section className="panel"><TitleQr title="환자별 QR코드" /><p className="muted">QR 토큰은 Cloud SQL에 암호화해 저장하며 설정된 주기가 지나면 자동 교체됩니다.</p><div className="qr-patient-selector"><label>환자 선택<select value={selectedPatientId} onChange={(event) => setSelectedPatientId(event.target.value)}><option value="">환자를 선택하세요</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{displayText(patient.display_name)} · {displayText(patient.room)}호 · {displayText(patient.bed)}번 · {displayText(patientAgeLabel({ birth_date: patient.birth_date, birth_year: patient.birth_year }, showKoreanAge))}</option>)}</select></label>{selectedPatient && selectedCode && selectedToken ? <QrImage code={selectedCode} token={selectedToken.token_code} patientName={displayText(selectedPatient.display_name)} birthDate={selectedPatient.birth_date} birthYear={selectedPatient.birth_year} showKoreanAge={showKoreanAge} /> : <div className="qr-empty">환자를 선택하면 QR 식별표가 표시됩니다.</div>}</div></section>{resolvedPatient && <section ref={summaryRef} tabIndex={-1} className="panel qr-summary-panel"><TitleQr title={displayText(`${resolvedPatient.display_name} 환자 요약 카드`)} /><div className="qr-patient-heading"><div><b>{displayText(resolvedPatient.patient_code)}</b><span>{displayText(resolvedPatient.ward)} · {displayText(resolvedPatient.room)}호 · {displayText(resolvedPatient.bed)}번 · {displayText(patientAgeLabel({ birth_date: resolvedPatient.birth_date, birth_year: resolvedPatient.birth_year }, showKoreanAge))}</span></div><span className="state good">{displayText(resolvedPatient.status)}</span></div><div className="qr-summary-grid">{currentSummary.map(([label, value]) => <div key={label}><span>{displayText(label)}</span><b>{displayText(value)}</b></div>)}</div><QrFallFollowup patientId={resolvedPatient.id} alarms={alarms} onSaved={onSaved} /></section>}{resolvedPatient && resolvedToken && <p className="qr-token-note">현재 조회 코드: {displayText(formatQrCode(resolvedToken.token_code))} · 보안 QR 원문에는 환자정보가 포함되지 않습니다.</p>}</div>;
}

function QrFallFollowup({patientId,alarms,onSaved}:{patientId:string;alarms:QrAlarm[];onSaved:()=>Promise<void>}){
  const [eventId,setEventId]=useState(''),[outcome,setOutcome]=useState('CONFIRMED'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const pending=alarms.filter(row=>!row.acknowledged_at&&(!row.patient_id||row.patient_id===patientId));
  if(!pending.length)return <section className="qr-followup"><h3>낙상 후속처리</h3><p className="muted">현재 이 병원에서 조치할 미확인 알림이 없습니다.</p></section>;
  const save=async(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();if(!eventId||note.trim().length<2)return;setBusy(true);setMessage('');try{const token=await identityAuth?.currentUser?.getIdToken();if(!token)throw new Error('다시 로그인해 주세요.');const response=await fetch(`/api/alarms/${encodeURIComponent(eventId)}/action`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({outcome,note:note.trim(),patientId})});const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.error||'조치 내용을 저장하지 못했습니다.');setMessage('환자와 연결한 후속처리를 Cloud SQL에 저장했습니다.');setNote('');await onSaved();}catch(error){setMessage(error instanceof Error?error.message:'후속처리 저장 실패');}finally{setBusy(false);}};
  return <form className="qr-followup" onSubmit={save}><h3>낙상 후속처리 기록</h3><p className="muted">스캔한 QR의 환자와 선택한 미확인 알림을 연결해 조치 결과와 내용을 기록합니다.</p><label>미확인 알림<select required value={eventId} onChange={event=>setEventId(event.target.value)}><option value="">알림 선택</option>{pending.map(item=><option key={item.id} value={item.id}>{displayText(item.occurred_at||item.id)}</option>)}</select></label><label>확인 결과<select value={outcome} onChange={event=>setOutcome(event.target.value)}><option value="CONFIRMED">낙상 확인</option><option value="FALSE_ALARM">오탐 확인</option><option value="RESOLVED">조치 완료</option></select></label><label>후속 조치<textarea required minLength={2} maxLength={1000} value={note} onChange={event=>setNote(event.target.value)} placeholder="현장에서 확인한 내용과 후속 조치를 기록하세요." /></label><button className="primary-button" type="submit" disabled={busy||!eventId||note.trim().length<2}>{busy?'저장 중…':'후속처리 저장'}</button>{message&&<p className={message.includes('저장했습니다')?'form-success':'form-error'}>{displayText(message)}</p>}</form>;
}

function QrAdminSettings({hospitalId,onSaved}:{hospitalId:string;onSaved:()=>Promise<void>}){
  const [hours,setHours]=useState(''),[minutes,setMinutes]=useState(''),[canManage,setCanManage]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{let live=true;if(!hospitalId)return;void qrRequest(`settings?hospitalId=${encodeURIComponent(hospitalId)}`).then(data=>{if(live){const total=Number(data.rotationMinutes??Number(data.rotationHours)*60)||43200;setHours(total>=60?String(Math.floor(total/60)):'');setMinutes(total%60?String(total%60):'');setCanManage(data.canManage===true);}}).catch(()=>{if(live)setMessage('QR 설정을 불러올 수 없습니다. 서버 연결과 DB 구조를 확인해 주세요.');});return()=>{live=false;};},[hospitalId]);
  if(!canManage&&!message)return null;
  const rotationMinutes=Number(hours||0)*60+Number(minutes||0);
  const valid=/^\d*$/.test(hours)&&/^\d*$/.test(minutes)&&Number(hours||0)<=8760&&Number(minutes||0)<=59&&rotationMinutes>=1&&rotationMinutes<=525600;
  const duration=[hours&&Number(hours)>0?`${Number(hours)}시간`:'',minutes&&Number(minutes)>0?`${Number(minutes)}분`:''].filter(Boolean).join(' ');
  const save=async()=>{if(!valid||busy)return;setBusy(true);setMessage('');try{await qrRequest('settings',{rotationMinutes,hospitalId},'PATCH');setMessage(`QR 변경 주기를 ${duration}으로 저장했습니다. 기존 QR은 즉시 만료되었습니다.`);try{await onSaved();}catch{setMessage('변경 주기는 저장됐지만 QR 목록을 새로고침하지 못했습니다. 페이지를 다시 열어 주세요.');}}catch(error){setMessage(error instanceof Error?error.message:'QR 설정 저장 실패');}finally{setBusy(false);}};
  return <section className="panel"><TitleQr title="QR 보안 설정"/>{canManage?<><p className="muted">시간과 분을 함께 입력하거나 하나만 입력하세요. 1분부터 최대 8760시간까지 설정할 수 있습니다. 저장하면 기존 QR은 즉시 만료됩니다.</p><div className="qr-rotation-fields"><label>시간<input type="number" min="0" max="8760" step="1" inputMode="numeric" value={hours} placeholder="0" disabled={busy} onChange={event=>setHours(event.target.value)}/></label><label>분<input type="number" min="0" max="59" step="1" inputMode="numeric" value={minutes} placeholder="0" disabled={busy} onChange={event=>setMinutes(event.target.value)}/></label></div><button className="primary-button" type="button" onClick={()=>void save()} disabled={busy||!valid}>{busy?'저장 중…':'변경 주기 저장'}</button>{!valid&&(hours||minutes)&&<p className="form-error">시간은 0~8760, 분은 0~59 사이로 입력하고 합계가 1분 이상이어야 합니다.</p>}</>:null}{message&&<p role="status" className={message.includes('저장했습니다')?'form-success':'form-error'}>{displayText(message)}</p>}</section>;
}

function TitleQr({ title }: { title: string }) { return <div className="panel-head"><div><span className="section-kicker">QR PATIENT WORKSPACE</span><h2>{displayText(title)}</h2></div></div>; }
