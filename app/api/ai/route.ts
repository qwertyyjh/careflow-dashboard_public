import { blobAsBase64, createAiPdf, createAiXlsx } from "../../sample-ai-files";

const MAX_QUESTION_LENGTH = 600;

type Provider = "groq" | "gemini" | "openrouter";

const allowedModels: Record<Provider, Set<string>> = {
  groq: new Set(["llama-3.1-8b-instant", "openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.6-27b"]),
  gemini: new Set(["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"]),
  openrouter: new Set(["openrouter/free", "meta-llama/llama-3.2-3b-instruct:free", "deepseek/deepseek-r1-0528", "nvidia/nemotron-3.5-lightning:free", "liquid/lfm-2.5-2.6b:free", "dots-studio/dots-3-note-preview:free"]),
};

const providerNames: Record<Provider, string> = { groq: "Groq", gemini: "Gemini", openrouter: "OpenRouter" };

function blockedQuestion(value: string) {
  return /(주민등록번호|주민번호|전화번호|휴대폰|주소|진료기록|처방|진단|실제 환자|환자 이름|010[-\s]?\d{3,4}[-\s]?\d{4}|\d{6}[-\s]?\d{7})/i.test(value);
}

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function systemPrompt() {
  return "너는 CareFlow SAMPLE/MOCKUP 안내 도우미다. 실제 환자정보나 의료적 판단을 다루지 않는다. CareFlow 화면 사용법과 가상 SAMPLE 기록 설명만 한국어로 짧고 명확하게 답한다. 진단, 처방, 투약 결정, DB 수정·삭제 요청은 거부하고 담당자 확인을 안내한다.";
}

function messages(question: string) {
  return [{ role: "system", content: systemPrompt() }, { role: "user", content: `SAMPLE 질문: ${question}` }];
}

function requestedArtifact(question: string) {
  if (/pdf|피디에프/i.test(question)) return "pdf" as const;
  if (/xlsx|excel|엑셀|액셀|스프레드시트/i.test(question)) return "xlsx" as const;
  return null;
}

async function addArtifact(question: string, answer: string, provider: string, model: string) {
  const kind = requestedArtifact(question);
  if (!kind) return { provider, model, answer };
  const blob = kind === "pdf" ? createAiPdf(question, answer) : createAiXlsx(question, answer);
  const fileName = kind === "pdf" ? "SAMPLE_CareFlow_AI_결과.pdf" : "SAMPLE_CareFlow_AI_결과.xlsx";
  return { provider, model, answer: `${answer}\n\nSAMPLE ${kind.toUpperCase()} 파일을 생성했습니다. 아래 다운로드 버튼을 눌러 저장하세요.`, artifact: { kind, fileName, mimeType: blob.type, base64: await blobAsBase64(blob) } };
}

async function openAiCompatible(url: string, apiKey: string, model: string, question: string, referer?: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  if (referer) { headers["HTTP-Referer"] = referer; headers["X-Title"] = "CareFlow SAMPLE Cloud AI"; }
  const upstream = await fetch(url, { method: "POST", headers, body: JSON.stringify({ model, temperature: 0.2, max_tokens: 220, messages: messages(question) }) });
  if (!upstream.ok) return { upstream, result: null };
  return { upstream, result: await upstream.json() as { choices?: Array<{ message?: { content?: string } }> } };
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { provider?: string; model?: string; question?: string; mode?: string };
    const provider = (body.provider || "openrouter") as Provider;
    const model = body.model || "openrouter/free";
    const question = String(body.question || "").trim();
    if (body.mode !== "SAMPLE") return json({ error: "SAMPLE 모드에서만 AI를 사용할 수 있습니다." }, 400);
    if (!question) return json({ error: "SAMPLE 질문을 입력해 주세요." }, 400);
    if (question.length > MAX_QUESTION_LENGTH) return json({ error: "질문은 600자 이내로 입력해 주세요." }, 400);
    if (blockedQuestion(question)) return json({ error: "실제 개인정보·의료 판단 질문은 처리하지 않습니다. SAMPLE 사용법과 가상 기록만 질문해 주세요." }, 400);
    if (!(provider in allowedModels) || !allowedModels[provider].has(model)) return json({ error: "지원 목록에 없는 AI 모델입니다." }, 400);

    const env = typeof process !== "undefined" ? process.env : {};
    if (provider === "gemini") {
      const apiKey = env.GEMINI_API_KEY;
      if (!apiKey) return json({ error: "Gemini 서버 키가 아직 등록되지 않았습니다. 운영자가 Sites 환경변수 GEMINI_API_KEY를 등록해야 합니다." }, 503);
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents: [{ role: "user", parts: [{ text: `SAMPLE 질문: ${question}` }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 220 } }) });
      if (!upstream.ok) { if (upstream.status === 429) return json({ error: "Gemini 무료 사용 한도에 도달했습니다. 다른 모델을 선택해 주세요." }, 429); return json({ error: `Gemini 클라우드 AI 오류(${upstream.status})입니다.` }, 502); }
      const result = await upstream.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return json(await addArtifact(question, result.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim() || "SAMPLE 답변이 없습니다.", providerNames[provider], model));
    }

    const apiKey = provider === "groq" ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY;
    if (!apiKey) {
      const kind = requestedArtifact(question);
      if (kind) return json(await addArtifact(question, `SAMPLE ${kind.toUpperCase()} 파일 생성 요청을 확인했습니다.`, providerNames[provider], model));
      return json({ error: `${providerNames[provider]} 서버 키가 아직 등록되지 않았습니다. 운영자가 Sites 환경변수를 등록해야 합니다.` }, 503);
    }
    const url = provider === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
    const { upstream, result } = await openAiCompatible(url, apiKey, model, question, provider === "openrouter" ? "https://careflow-dashboard.abraham0925.chatgpt.site" : undefined);
    if (!upstream.ok) { if (upstream.status === 404) return json({ error: "선택한 OpenRouter 모델을 찾을 수 없습니다. 모델 목록에서 다른 모델을 선택해 주세요." }, 404); if (upstream.status === 429) return json({ error: `${providerNames[provider]} 무료 사용 한도에 도달했습니다. 다른 모델을 선택해 주세요.` }, 429); return json({ error: `${providerNames[provider]} 클라우드 AI 오류(${upstream.status})입니다.` }, 502); }
    return json(await addArtifact(question, result?.choices?.[0]?.message?.content?.trim() || "SAMPLE 답변이 없습니다.", providerNames[provider], model));
  } catch {
    return json({ error: "클라우드 AI 요청 형식을 확인할 수 없습니다." }, 400);
  }
}
