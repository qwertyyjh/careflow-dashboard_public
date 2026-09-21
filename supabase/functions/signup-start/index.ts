import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const siteOrigin = "https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[A-Za-z0-9_]{4,20}$/;

const corsHeaders = (request: Request) => ({
  "Access-Control-Allow-Origin": request.headers.get("origin") === siteOrigin ? siteOrigin : siteOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
});

function response(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });
}

function clients() {
  return {
    admin: createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    auth: createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}

async function findAuthUser(email: string) {
  const { admin } = clients();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((item) => item.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (data.users.length < 1000) break;
  }
  return null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST" || !supabaseUrl || !anonKey || !serviceRoleKey) {
    return response(request, { ok: false, message: "요청을 처리할 수 없습니다." }, 400);
  }

  try {
    const body = await request.json() as { email?: string; username?: string; password?: string };
    const email = body.email?.trim() ?? "";
    const username = body.username?.trim() ?? "";
    const password = body.password ?? "";
    if (!emailPattern.test(email) || !usernamePattern.test(username) || password.length < 8) {
      return response(request, { ok: false, message: "회원가입 입력값을 확인해 주세요." });
    }

    const { admin, auth } = clients();
    const { data: allowed, error: allowError } = await admin.rpc("is_email_allowed", { candidate_email: email });
    if (allowError) throw allowError;
    if (allowed !== true) return response(request, { ok: false, message: "관리자가 승인한 이메일 주소만 회원가입할 수 있습니다." });

    const existingUser = await findAuthUser(email);
    if (existingUser) {
      if (existingUser.email_confirmed_at) {
        return response(request, { ok: false, message: "이미 가입된 이메일입니다. 로그인 탭을 이용해 주세요." });
      }
      const { error } = await admin.auth.admin.deleteUser(existingUser.id);
      if (error) throw error;
    }

    const { data: existingProfiles, error: profileError } = await admin
      .from("profiles")
      .select("id,username")
      .not("username", "is", null)
      .limit(1000);
    if (profileError) throw profileError;
    const duplicate = existingProfiles?.some((item) => item.username?.toLowerCase() === username.toLowerCase());
    if (duplicate) return response(request, { ok: false, message: "이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요." });

    const { data, error } = await auth.auth.signUp({
      email,
      password,
      options: { data: { display_name: username, username } },
    });
    if (error) throw error;
    return response(request, { ok: true, user: data.user, session: data.session });
  } catch (error) {
    const message = error instanceof Error ? error.message : "회원가입에 실패했습니다.";
    if (/already registered|이미 가입된 이메일/i.test(message)) return response(request, { ok: false, message: "이미 가입된 이메일입니다. 로그인 탭을 이용해 주세요." });
    if (/rate limit/i.test(message)) return response(request, { ok: false, message: "무료 인증 메일 발송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요." }, 429);
    return response(request, { ok: false, message: "회원가입에 실패했습니다. 잠시 후 다시 시도해 주세요." }, 400);
  }
});
