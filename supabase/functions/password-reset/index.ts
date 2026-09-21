import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const siteOrigin = "https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[A-Za-z0-9_]{4,20}$/;
const genericMessage = "입력한 정보가 맞다면 등록된 이메일로 재설정 링크를 보냈습니다. 이메일의 링크를 열어 주세요.";

const corsHeaders = (request: Request) => ({
  "Access-Control-Allow-Origin": request.headers.get("origin") === siteOrigin ? siteOrigin : siteOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
});

type ResetKind = "password" | "username" | "both";
type RequestBody = { action?: "send_link" | "complete_link_reset"; identifier?: string; resetKind?: ResetKind; newUsername?: string; newPassword?: string };

function response(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });
}

function clients() {
  return {
    admin: createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    auth: createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}

function recoveryClient(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  return createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
}

async function findUser(identifier: string) {
  const { admin } = clients();
  const normalized = identifier.trim();
  if (!normalized) return null;

  if (emailPattern.test(normalized)) {
    for (let page = 1; page <= 10; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      const user = data.users.find((item) => item.email?.toLowerCase() === normalized.toLowerCase());
      if (user) return user;
      if (data.users.length < 1000) break;
    }
    return null;
  }

  if (!usernamePattern.test(normalized)) return null;
  const { data: profiles, error: profileError } = await admin.from("profiles").select("id,username").not("username", "is", null).limit(1000);
  if (profileError) throw profileError;
  const profile = profiles?.find((item) => item.username?.toLowerCase() === normalized.toLowerCase());
  if (!profile) return null;
  const { data, error } = await admin.auth.admin.getUserById(profile.id);
  if (error) throw error;
  return data.user;
}

async function updateProfile(admin: ReturnType<typeof createClient>, userId: string, resetKind: ResetKind, newUsername: string | undefined) {
  if (resetKind === "password") return;
  if (!newUsername || !usernamePattern.test(newUsername)) throw new Error("아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요.");
  const { data: profiles, error: profileError } = await admin.from("profiles").select("id,username").not("username", "is", null).limit(1000);
  if (profileError) throw profileError;
  const duplicate = profiles?.some((item) => item.id !== userId && item.username?.toLowerCase() === newUsername.toLowerCase());
  if (duplicate) throw new Error("이미 사용 중인 아이디입니다.");
  const { error } = await admin.from("profiles").update({ username: newUsername, updated_at: new Date().toISOString() }).eq("id", userId);
  if (error) throw error;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST" || !supabaseUrl || !anonKey || !serviceRoleKey) return response(request, { ok: false, message: "요청을 처리할 수 없습니다." }, 400);

  try {
    const body = await request.json() as RequestBody;
    const resetKind = body.resetKind ?? "password";

    if (body.action === "send_link") {
      const user = await findUser(body.identifier?.trim() ?? "");
      if (!user?.email) return response(request, { ok: true, message: genericMessage });
      const { auth } = clients();
      const redirectTo = `${siteOrigin}/?reset_kind=${encodeURIComponent(resetKind)}`;
      const { error } = await auth.auth.resetPasswordForEmail(user.email, { redirectTo });
      if (error) throw error;
      return response(request, { ok: true, message: genericMessage });
    }

    if (body.action !== "complete_link_reset") return response(request, { ok: false, message: "재설정 링크를 확인해 주세요." }, 400);
    if (!["password", "username", "both"].includes(resetKind)) return response(request, { ok: false, message: "재설정 대상을 확인해 주세요." }, 400);
    if ((resetKind === "username" || resetKind === "both") && (!body.newUsername || !usernamePattern.test(body.newUsername))) return response(request, { ok: false, message: "아이디는 영문·숫자·밑줄(_) 4~20자로 입력해 주세요." }, 400);
    if ((resetKind === "password" || resetKind === "both") && (!body.newPassword || body.newPassword.length < 8)) return response(request, { ok: false, message: "비밀번호는 8자 이상 입력해 주세요." }, 400);

    const auth = recoveryClient(request);
    const { data: currentUser, error: currentUserError } = await auth.auth.getUser();
    if (currentUserError || !currentUser.user) return response(request, { ok: false, message: "재설정 링크가 만료되었거나 올바르지 않습니다." }, 400);
    const { admin } = clients();
    if (resetKind === "password" || resetKind === "both") {
      const { error } = await admin.auth.admin.updateUserById(currentUser.user.id, { password: body.newPassword });
      if (error) throw error;
    }
    await updateProfile(admin, currentUser.user.id, resetKind, body.newUsername);
    return response(request, { ok: true, message: "인증이 완료되었습니다. 입력한 정보로 재설정되었습니다." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "요청을 처리할 수 없습니다.";
    if (/rate limit|email rate limit/i.test(message)) return response(request, { ok: false, message: "무료 이메일 발송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요." }, 429);
    if (/이미 사용 중|아이디는|비밀번호는/i.test(message)) return response(request, { ok: false, message }, 400);
    return response(request, { ok: false, message: "인증 또는 재설정에 실패했습니다. 잠시 후 다시 시도해 주세요." }, 400);
  }
});
