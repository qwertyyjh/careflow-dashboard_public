"use client";


import {displayText} from './display-text.mjs';
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { normalizeQrColor, renderQrRgba } from "./qr-design.mjs";
import { supabase } from "./supabase-client";
import { patientAgeLabel } from "./patient-age";

export type QrPatient = {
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
};

type QrVital = { patient_id: string; measured_at: string; temperature_c: number | null; systolic_bp: number | null; diastolic_bp: number | null; pulse: number | null; oxygen_saturation: number | null; note: string | null };
type QrInfusion = { patient_id: string; fluid_name: string; total_volume_ml: number; remaining_volume_ml: number | null; rate_ml_per_hour: number | null; status: string; note: string | null };
type QrMedication = { patient_id: string; medication_name: string; dose: string; route: string; schedule_text: string; status: string; note: string | null };
type QrHandoff = { patient_id: string; shift_name: string; content: string; priority: string };

type QrWorkspaceProps = {
  patients: QrPatient[];
  tokens: QrToken[];
  vitals: QrVital[];
  infusions: QrInfusion[];
  medications: QrMedication[];
  handoffs: QrHandoff[];
  onSaved: () => Promise<void>;
  initialCode?: string;
  showKoreanAge?: boolean;
};

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> };

function sample(value: string) { return value.startsWith("SAMPLE") ? value : `SAMPLE ${value}`; }

type QrLookup =
  | { kind: "code"; value: string }
  | { kind: "hash"; value: string };

const opaqueTokenLength = 20;

function extractLookup(value: string): QrLookup | null {
  const trimmed = value.trim();
  const normalized = trimmed.replace(/[\s-]/g, "");
  if (/^\d{8}$/.test(normalized)) return { kind: "code", value: normalized };
  try {
    const url = new URL(trimmed);
    const payload = url.searchParams.get("qr") ?? "";
    const match = new RegExp(`^CF2\\.([a-f0-9]{${opaqueTokenLength}})$`, "i").exec(payload);
    return match ? { kind: "hash", value: match[1].toLowerCase() } : null;
  } catch {
    return null;
  }
}

export function formatQrCode(code: string) {
  return code.replace(/^(\d{4})(\d{4})$/, "$1-$2");
}

async function hashCode(code: string) {
  const bytes = new TextEncoder().encode(code);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export { patientAgeLabel };

export function createQrPayload(tokenHash: string) {
  const origin =
    typeof window === "undefined"
      ? "https://careflow-dashboard2.abraham0925.chatgpt.site"
      : window.location.origin;
  return `${origin}/?qr=${encodeURIComponent(`CF2.${tokenHash.slice(0, opaqueTokenLength)}`)}`;
}

export function QrCodePreview({ code, tokenHash, patientName, birthDate, birthYear, showKoreanAge = false, compact = false }: { code: string; tokenHash: string; patientName: string; birthDate?: string | null; birthYear: number | null; showKoreanAge?: boolean; compact?: boolean }) {
  return <div className={`qr-inline-preview${compact ? " compact" : ""}`}>
    <LocalQrCanvas payload={createQrPayload(tokenHash)} patientName={displayText(patientName)} compact={compact} />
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
  return <canvas ref={canvasRef} className="qr-visual qr-color-canvas" role="img" aria-label={displayText(`${patientName} 환자 ${partitions}색 ${axis === "horizontal" ? "가로" : "세로"} 분할 QR코드`)} data-qr-renderer="local-color" data-qr-ready="true" data-qr-code={payload} data-qr-partitions={partitions} data-qr-axis={axis} />;
}

function QrImage({ code, tokenHash, patientName, birthDate, birthYear, showKoreanAge = false }: { code: string; tokenHash: string; patientName: string; birthDate?: string | null; birthYear: number | null; showKoreanAge?: boolean }) {
  const [printPaper, setPrintPaper] = useState<PrintPaper>("a4");
  const [displayMode, setDisplayMode] = useState<QrDisplayMode>("standard");
  const [partitions, setPartitions] = useState<QrPartitionCount>(1);
  const [axis, setAxis] = useState<QrPartitionAxis>("horizontal");
  const [colors, setColors] = useState(qrPalette);
  const [colorReadyFor, setColorReadyFor] = useState<string | null>(null);
  const payload = createQrPayload(tokenHash);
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
    <strong>{displayText(formatQrCode(code))}</strong>
    <small>QR에는 환자정보와 8자리 코드가 포함되지 않습니다. CareFlow 로그인 후에만 조회할 수 있습니다.</small>
    <fieldset className="qr-style-controls">
      <legend>QR 표시 방식</legend>
      <div className="qr-mode-switch">
        <label aria-label="기본 QR" htmlFor={`qr-standard-${code}`} className={displayMode === "standard" ? "active" : ""}><input id={`qr-standard-${code}`} aria-label="기본 QR" type="radio" name={`qr-display-${code}`} value="standard" checked={displayMode === "standard"} onChange={() => setDisplayMode("standard")} /><span><b>기본 QR</b><small>이 기기 안에서 생성</small></span></label>
        <label aria-label="색상 QR" htmlFor={`qr-color-${code}`} className={displayMode === "color" ? "active" : ""}><input id={`qr-color-${code}`} aria-label="색상 QR" type="radio" name={`qr-display-${code}`} value="color" checked={displayMode === "color"} onChange={() => { setColorReadyFor(null); setDisplayMode("color"); }} /><span><b>색상 QR</b><small>기기 안에서 빠르게 생성</small></span></label>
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

export default function QrWorkspace({ patients, tokens, vitals, infusions, medications, handoffs, onSaved, initialCode = "", showKoreanAge = false }: QrWorkspaceProps) {
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [lookupCode, setLookupCode] = useState("");
  const [resolvedPatientId, setResolvedPatientId] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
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
    const lookupValue = extractLookup(rawCode);
    setLookupCode(rawCode);
    if (!lookupValue) { setMessage("유효하지 않는 QR코드입니다."); return; }
    const token = tokens.find((item) => (lookupValue.kind === "code" ? item.token_code === lookupValue.value : item.token_hash.startsWith(lookupValue.value)) && !item.revoked_at);
    if (!token) { setMessage("유효하지 않는 QR코드입니다."); return; }
    setResolvedPatientId(token.patient_id);
    setSelectedPatientId(token.patient_id);
    setMessage("환자 요약 카드를 불러왔습니다.");
    if (supabase) await supabase.from("qr_tokens").update({ last_scanned_at: new Date().toISOString() }).eq("id", token.id).eq("data_origin", "SAMPLE");
    setCameraOpen(false);
  }, [tokens]);

  useEffect(() => {
    if (!initialCode) return;
    const timer = window.setTimeout(() => void lookup(initialCode), 0);
    return () => window.clearTimeout(timer);
  }, [initialCode, lookup]);

  const saveUpdates = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !resolvedPatient) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const number = (name: string) => { const raw = value(name); return raw ? Number(raw) : null; };
    setSaving(true); setMessage("");
    const jobs: Array<PromiseLike<{ error: { message: string } | null }>> = [supabase.from("patients").update({ status: value("status"), emergency_note: value("emergency_note") ? sample(value("emergency_note")) : "SAMPLE MOCKUP 특이사항 없음", updated_at: new Date().toISOString() }).eq("id", resolvedPatient.id).eq("data_origin", "SAMPLE")];
    if (number("temperature_c") !== null || number("systolic_bp") !== null || number("diastolic_bp") !== null || number("pulse") !== null || number("oxygen_saturation") !== null) jobs.push(supabase.from("vital_signs").insert({ patient_id: resolvedPatient.id, temperature_c: number("temperature_c"), systolic_bp: number("systolic_bp"), diastolic_bp: number("diastolic_bp"), pulse: number("pulse"), oxygen_saturation: number("oxygen_saturation"), note: sample(value("vital_note") || "QR 환자 요약 카드 입력"), data_origin: "SAMPLE" }));
    if (value("infusion_name") || number("infusion_remaining") !== null) jobs.push(supabase.from("infusion_records").insert({ patient_id: resolvedPatient.id, fluid_name: sample(value("infusion_name") || resolvedInfusion?.fluid_name || "QR 수액"), total_volume_ml: number("infusion_total") || resolvedInfusion?.total_volume_ml || 500, remaining_volume_ml: number("infusion_remaining") ?? resolvedInfusion?.remaining_volume_ml ?? 0, rate_ml_per_hour: number("infusion_rate") || resolvedInfusion?.rate_ml_per_hour || 0.1, status: value("infusion_status") || resolvedInfusion?.status || "진행중", note: "SAMPLE QR 환자 요약 카드 입력", data_origin: "SAMPLE" }));
    if (value("medication_name") || value("medication_status")) jobs.push(supabase.from("medication_orders").insert({ patient_id: resolvedPatient.id, medication_name: sample(value("medication_name") || resolvedMedication?.medication_name || "QR 복약"), dose: sample(value("medication_dose") || resolvedMedication?.dose || "확인 필요"), route: value("medication_route") || resolvedMedication?.route || "경구", schedule_text: sample(value("medication_schedule") || resolvedMedication?.schedule_text || "SAMPLE 일정 확인"), status: value("medication_status") || resolvedMedication?.status || "복용예정", note: "SAMPLE QR 환자 요약 카드 입력", data_origin: "SAMPLE" }));
    if (value("handoff_content")) jobs.push(supabase.from("handoff_notes").insert({ patient_id: resolvedPatient.id, shift_name: sample(value("handoff_shift") || "QR 인수인계"), content: sample(value("handoff_content")), priority: value("handoff_priority") || "일반", data_origin: "SAMPLE" }));
    const results = await Promise.all(jobs);
    const error = results.find((result) => result.error)?.error;
    setSaving(false);
    if (error) { setMessage(`저장 실패: ${error.message}`); return; }
    setMessage("환자 관련 정보가 SAMPLE Google Cloud SQL 데이터베이스에 저장되었습니다.");
    await onSaved();
  };

  const currentSummary = resolvedPatient ? [
    ["수액 진행", resolvedInfusion ? `${resolvedInfusion.fluid_name} · ${resolvedInfusion.remaining_volume_ml ?? "-"}/${resolvedInfusion.total_volume_ml}ml` : "SAMPLE 기록 없음"],
    ["투약 확인", resolvedMedication ? `${resolvedMedication.medication_name} · ${resolvedMedication.status}` : "SAMPLE 기록 없음"],
    ["최근 활력징후", resolvedVital ? `${resolvedVital.temperature_c ?? "-"}°C · ${resolvedVital.systolic_bp ?? "-"}/${resolvedVital.diastolic_bp ?? "-"} · 맥박 ${resolvedVital.pulse ?? "-"}` : "SAMPLE 기록 없음"],
    ["인수인계", resolvedHandoff?.content ?? "SAMPLE 기록 없음"],
  ] : [];

  return <div className="qr-workspace"><section className="panel qr-intro"><TitleQr title="QR 스캔 · 환자 요약 카드" /><p className="muted">QR에는 환자정보와 8자리 코드가 포함되지 않습니다. CareFlow에 로그인한 뒤에만 QR 또는 8자리 숫자로 정보를 조회할 수 있습니다.</p><div className="qr-actions"><button className="primary-button" type="button" onClick={() => setCameraOpen(true)}>카메라로 QR 스캔</button><form className="qr-code-form" onSubmit={(event) => { event.preventDefault(); void lookup(lookupCode); }}><input value={lookupCode} onChange={(event) => setLookupCode(event.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" pattern="[0-9]{8}" placeholder="예: 0000-0000" aria-label="환자 QR 8자리 숫자 코드" /><button className="outline-button" type="submit">코드 조회</button></form></div>{cameraOpen && <CameraScanner onCode={(code) => void lookup(code)} onClose={() => setCameraOpen(false)} />}{message && <p className={message.includes("유효하지") || message.includes("실패") || message.includes("찾지") || message.includes("확인") ? "form-error" : "form-success"}>{displayText(message)}</p>}</section><section className="panel"><TitleQr title="환자별 QR코드" /><p className="muted">기존 환자와 새로 추가한 환자는 모두 이 목록에서 같은 방식으로 QR코드를 확인할 수 있습니다.</p><div className="qr-patient-selector"><label>환자 선택<select value={selectedPatientId} onChange={(event) => setSelectedPatientId(event.target.value)}><option value="">환자를 선택하세요</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{displayText(patient.display_name)} · {displayText(patient.room)}호 · {displayText(patient.bed)}번 · {displayText(patientAgeLabel({ birth_date: patient.birth_date, birth_year: patient.birth_year }, showKoreanAge))}</option>)}</select></label>{selectedPatient && selectedCode && selectedToken ? <QrImage code={selectedCode} tokenHash={selectedToken.token_hash} patientName={displayText(selectedPatient.display_name)} birthDate={selectedPatient.birth_date} birthYear={selectedPatient.birth_year} showKoreanAge={showKoreanAge} /> : <div className="qr-empty">환자를 선택하면 QR코드·8자리 코드·환자 식별 정보가 표시됩니다.</div>}</div></section>{resolvedPatient && <section className="panel qr-summary-panel"><TitleQr title={displayText(`${resolvedPatient.display_name} 환자 요약 카드`)} /><div className="qr-patient-heading"><div><b>{displayText(resolvedPatient.patient_code)}</b><span>{displayText(resolvedPatient.ward)} · {displayText(resolvedPatient.room)}호 · {displayText(resolvedPatient.bed)}번 · {displayText(patientAgeLabel({ birth_date: resolvedPatient.birth_date, birth_year: resolvedPatient.birth_year }, showKoreanAge))}</span></div><span className="state good">{displayText(resolvedPatient.status)}</span></div><div className="qr-summary-grid">{currentSummary.map(([label, value]) => <div key={label}><span>{displayText(label)}</span><b>{displayText(value)}</b></div>)}</div><form className="data-form qr-update-form" onSubmit={saveUpdates}><h3>환자 관련 정보 업데이트</h3><label>환자 상태<select name="status" defaultValue={resolvedPatient.status}><option>입원</option><option>전원</option><option>퇴원</option></select></label><label>특이사항<input name="emergency_note" defaultValue={resolvedPatient.emergency_note?.replace(/^SAMPLE\s*/, "") ?? ""} placeholder="특이사항" /></label><label>체온<input name="temperature_c" type="number" min="25" max="45" step="0.1" placeholder="예: 36.5" /></label><label>수축기 혈압<input name="systolic_bp" type="number" min="40" max="300" placeholder="예: 120" /></label><label>이완기 혈압<input name="diastolic_bp" type="number" min="20" max="200" placeholder="예: 80" /></label><label>맥박<input name="pulse" type="number" min="20" max="250" placeholder="예: 72" /></label><label>산소포화도<input name="oxygen_saturation" type="number" min="50" max="100" step="0.1" placeholder="예: 98" /></label><label>활력징후 메모<input name="vital_note" placeholder="측정 메모" /></label><label>수액명<input name="infusion_name" placeholder={displayText(resolvedInfusion?.fluid_name ?? "수액명")} /></label><label>수액 총량(ml)<input name="infusion_total" type="number" min="1" placeholder={displayText(String(resolvedInfusion?.total_volume_ml ?? 500))} /></label><label>수액 잔량(ml)<input name="infusion_remaining" type="number" min="0" placeholder={displayText(String(resolvedInfusion?.remaining_volume_ml ?? 0))} /></label><label>수액 속도(ml/h)<input name="infusion_rate" type="number" min="0.1" step="0.1" placeholder={displayText(String(resolvedInfusion?.rate_ml_per_hour ?? 0.1))} /></label><label>수액 상태<select name="infusion_status" defaultValue={resolvedInfusion?.status ?? "진행중"}><option>예정</option><option>진행중</option><option>완료</option><option>중단</option></select></label><label>약품명<input name="medication_name" placeholder={displayText(resolvedMedication?.medication_name ?? "약품명")} /></label><label>투약 상태<select name="medication_status" defaultValue={resolvedMedication?.status ?? "복용예정"}><option>복용예정</option><option>복용완료</option><option>보류</option><option>중단</option></select></label><label>복약 일정<input name="medication_schedule" placeholder={displayText(resolvedMedication?.schedule_text ?? "예: SAMPLE 09:00")} /></label><label>인수인계 교대<input name="handoff_shift" placeholder="예: Day" /></label><label className="full">인수인계 내용<textarea name="handoff_content" placeholder="인수인계 내용을 입력하면 새 기록으로 저장됩니다." /></label><div className="full form-actions"><button className="primary-button" disabled={saving}>{saving ? "저장 중…" : "환자 정보 저장"}</button><span className="muted">입력한 항목만 새 기록으로 저장됩니다.</span></div></form></section>}{resolvedPatient && resolvedToken && <p className="qr-token-note">현재 조회 코드: {displayText(formatQrCode(resolvedToken.token_code))} · QR 원문에는 환자정보와 8자리 코드가 포함되지 않습니다.</p>}</div>;
}

function TitleQr({ title }: { title: string }) { return <div className="panel-head"><div><span className="section-kicker">QR PATIENT WORKSPACE</span><h2>{displayText(title)}</h2></div></div>; }

export async function createQrCode() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const code = String(10000000 + (bytes[0] % 90000000));
  return { code, hash: await hashCode(code) };
}
