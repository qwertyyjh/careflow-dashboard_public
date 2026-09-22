"use client";


import {displayText} from './display-text.mjs';
import { FormEvent, useState } from "react";

type Provider = "groq" | "gemini" | "openrouter";
type Usage = { used: number; limit: number | null; status: string };
type ModelOption = { id: string; label: string; provider: Provider };
type Artifact = { kind: "xlsx" | "pdf"; fileName: string; mimeType: string; base64: string };

const modelOptions: ModelOption[] = [
  { id: "openrouter/free", label: "OpenRouter 무료 모델 자동 선택", provider: "openrouter" },
  { id: "llama-3.1-8b-instant", label: "Groq · Llama 3.1 8B", provider: "groq" },
  { id: "openai/gpt-oss-20b", label: "Groq · GPT-OSS 20B", provider: "groq" },
  { id: "openai/gpt-oss-120b", label: "Groq · GPT-OSS 120B", provider: "groq" },
  { id: "qwen/qwen3.6-27b", label: "Groq · Qwen 3.6 27B", provider: "groq" },
  { id: "gemini-2.5-flash", label: "Gemini · 2.5 Flash", provider: "gemini" },
  { id: "gemini-2.5-flash-lite", label: "Gemini · 2.5 Flash-Lite", provider: "gemini" },
  { id: "gemini-2.0-flash", label: "Gemini · 2.0 Flash", provider: "gemini" },
  { id: "meta-llama/llama-3.2-3b-instruct:free", label: "OpenRouter · Llama 3.2 3B (무료)", provider: "openrouter" },
  { id: "deepseek/deepseek-r1-0528", label: "OpenRouter · DeepSeek R1 0528", provider: "openrouter" },
  { id: "nvidia/nemotron-3.5-lightning:free", label: "OpenRouter · Nemotron 3.5 Lightning (무료)", provider: "openrouter" },
  { id: "liquid/lfm-2.5-2.6b:free", label: "OpenRouter · LFM 2.5 2.6B (무료)", provider: "openrouter" },
  { id: "dots-studio/dots-3-note-preview:free", label: "OpenRouter · Dots3 Note (무료)", provider: "openrouter" },
];

const DEFAULT_MODEL_ID = "openrouter/free";
const capabilityNotice = "SAMPLE AI가 할 수 있는 작업: CareFlow 화면 사용법 안내, SAMPLE 기록 요약·정리, SAMPLE 엑셀(XLSX)·PDF 파일 생성 및 다운로드, 입력한 SAMPLE 문장의 형식 정리. 실제 환자정보·진단·처방·투약 판단·DB 수정은 처리하지 않습니다.";

const providerLabels: Record<Provider, string> = { groq: "Groq", gemini: "Gemini", openrouter: "OpenRouter" };
const initialUsage: Record<Provider, Usage> = {
  groq: { used: 0, limit: null, status: "서버 키 등록 필요" },
  gemini: { used: 0, limit: null, status: "서버 키 등록 필요" },
  openrouter: { used: 0, limit: null, status: "서버 키 등록 필요" },
};

export default function SampleAiPanel({ maximized, onClose, onToggleMaximize }: { maximized?: boolean; onClose?: () => void; onToggleMaximize?: () => void }) {
  const [model, setModel] = useState(DEFAULT_MODEL_ID);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("클라우드 AI 대기 중");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState(initialUsage);
  const selectedModel = modelOptions.find((option) => option.id === model) || modelOptions[0];
  const usageRows = Object.values(usage);
  const knownUsage = usageRows.filter((row) => row.limit !== null);
  const totalUsed = knownUsage.reduce((sum, row) => sum + row.used, 0);
  const totalLimit = knownUsage.reduce((sum, row) => sum + (row.limit || 0), 0);
  const overallPercent = totalLimit > 0 ? Math.min(100, Math.round((totalUsed / totalLimit) * 100)) : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanQuestion = question.trim();
    setError("");
    setAnswer("");
    if (!cleanQuestion) { setError("SAMPLE 질문을 입력해 주세요."); return; }
    if (cleanQuestion.length > 600) { setError("질문은 600자 이내로 입력해 주세요."); return; }
    setBusy(true);
    setStatus(`${selectedModel.label}에 요청 중…`);
    try {
      const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: selectedModel.provider, model: selectedModel.id, question: cleanQuestion, mode: "SAMPLE" }) });
      const result = await response.json() as { answer?: string; provider?: string; model?: string; error?: string; usage?: Usage; artifact?: Artifact };
      if (!response.ok) throw new Error(result.error || "클라우드 AI 요청에 실패했습니다.");
      if (result.artifact) {
        const bytes = Uint8Array.from(atob(result.artifact.base64), (character) => character.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: result.artifact.mimeType }));
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = result.artifact.fileName; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      setAnswer(`${capabilityNotice}\n\n${result.answer || "SAMPLE 답변이 없습니다."}`);
      setStatus(`${result.provider || providerLabels[selectedModel.provider]} · ${result.model || selectedModel.id} 처리 완료`);
      setUsage((current) => ({ ...current, [selectedModel.provider]: result.usage || { ...current[selectedModel.provider], used: current[selectedModel.provider].used + 1, status: "요청 확인됨" } }));
    } catch (caught) {
      setStatus("클라우드 AI 요청 실패");
      setError(caught instanceof Error ? caught.message : "클라우드 AI에 연결하지 못했습니다.");
    } finally { setBusy(false); }
  }

  return <section className="panel sample-ai-panel">
    <div className="panel-head"><div><span className="section-kicker">CLOUD AI</span><h2>로그인 없는 클라우드 AI</h2></div><div className="ai-window-actions"><button type="button" className="circle-btn" onClick={onClose} aria-label="AI 창 닫기">×</button><button type="button" className="circle-btn" onClick={onToggleMaximize} aria-label={maximized ? "AI 창 원래 크기로 복원" : "AI 창 최대화"}>{maximized ? "↙" : "□"}</button><span className="state good">다운로드 없음</span></div></div>
    <p className="muted">사용자는 로그인하거나 모델을 설치하지 않고 원하는 제공자·모델을 선택할 수 있습니다. 실제 환자정보는 입력하지 마세요.</p>
    <div className="ai-provider-row"><label>사용할 AI 모델<select aria-label="사용할 AI 모델" value={model} onChange={(event) => setModel(event.target.value)} disabled={busy}>{(["groq", "gemini", "openrouter"] as Provider[]).map((provider) => <optgroup label={displayText(providerLabels[provider])} key={provider}>{modelOptions.filter((option) => option.provider === provider).map((option) => <option value={option.id} key={option.id}>{displayText(option.label)}</option>)}</optgroup>)}</select></label><span className="ai-status">{displayText(status)}</span></div>
    <div className="ai-usage-box"><div className="ai-usage-head"><b>무료 사용량·한도</b><small>무료 모델의 한도와 가용성은 제공자 정책에 따라 달라집니다.</small></div><div className="ai-usage-summary"><div><b>전체 확인 가능 한도 기준</b><strong>{displayText(overallPercent === null ? "—" : `${overallPercent}%`)}</strong></div><small>{displayText(overallPercent === null ? "제공자 한도를 아직 확인할 수 없어 전체 퍼센트를 계산하지 않습니다." : `${totalUsed}회 사용 / ${totalLimit}회 한도`)}</small></div>{(["groq", "gemini", "openrouter"] as Provider[]).map((provider) => { const row = usage[provider]; const percent = row.limit ? Math.min(100, Math.round((row.used / row.limit) * 100)) : 0; return <div className="ai-usage-row" key={provider}><div className="ai-usage-label"><b>{displayText(providerLabels[provider])}</b><span>{displayText(row.used)}회 / {displayText(row.limit === null ? "한도 확인 필요" : `${row.limit}회`)}</span></div><div className={`ai-usage-track ${row.limit === null ? "unknown" : ""}`}><i style={{ width: `${percent}%` }} /></div><small>{displayText(row.status)}{displayText(row.limit !== null ? ` · ${percent}% 사용` : "")}</small></div>; })}</div>
    <form className="sample-ai-form" onSubmit={submit}><label htmlFor="sample-ai-question">질문</label><textarea id="sample-ai-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={600} placeholder="예: 수액 기록은 화면에서 어디에서 확인하나요?" disabled={busy} /><div className="ai-form-footer"><span>{question.length}/600자 · 전용</span><button className="primary-button" disabled={busy}>{displayText(busy ? "클라우드 AI 처리 중…" : "SAMPLE AI에게 묻기")}</button></div></form>
    {error && <p className="form-error" role="alert">{displayText(error)}</p>}
    {answer && <div className="ai-answer" aria-live="polite"><div><b>AI 답변</b><small>사용 모델: {displayText(selectedModel.label)}</small></div><p>{displayText(answer)}</p></div>}
    <div className="guardian-box"><b>안전 안내</b><p>이 기능은 CareFlow 사용법과 기록 설명용입니다. 진단·처방·투약 결정을 대신하지 않으며, 질문과 답변은 CareFlow DB에 저장하지 않습니다. 사이트 운영자가 등록한 서버 키만 사용하고, 사용자의 키는 입력받지 않습니다.</p></div>
  </section>;
}
