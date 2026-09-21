import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const siteOrigin = "https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app";
const usernamePattern = /^[A-Za-z0-9_]{4,20}$/;
const genericMessage = "아이디 또는 비밀번호가 올바르지 않습니다.";

const corsHeaders = (request: Request) => ({
  "Access-Control-Allow-Origin": request.headers.get("origin") === siteOrigin ? siteOrigin : siteOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
});

function response(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST" || !supabaseUrl || !anonKey || !serviceRoleKey) {
    return response(request, { ok: false, message: "요청을 처리할 수 없습니다." }, 400);
  }

  try {
    const body = await request.json() as { username?: string; password?: string };
    const username = body.username?.trim() ?? "";
    const password = body.password ?? "";
    if (!usernamePattern.test(username) || password.length < 8) {
      return response(request, { ok: false, message: genericMessage });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const auth = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: profiles, error: profileError } = await admin
      .from("profiles")
      .select("id,username")
      .ilike("username", escapeLike(username))
      .limit(2);
    if (profileError) throw profileError;
    const profile = profiles?.find((item) => item.username?.toLowerCase() === username.toLowerCase());
    if (!profile) return response(request, { ok: false, message: genericMessage });

    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
    if (authUserError || !authUser.user?.email) return response(request, { ok: false, message: genericMessage });

    const { data, error } = await auth.auth.signInWithPassword({
      email: authUser.user.email,
      password,
    });
    if (error || !data.session) {
      if (/email_not_confirmed/i.test(error?.message ?? "")) {
        return response(request, {
          ok: false,
          code: "email_not_confirmed",
          message: "이메일 인증을 먼저 완료해 주세요. 회원가입 때 사용한 이메일로 인증할 수 있습니다.",
        });
      }
      return response(request, { ok: false, message: genericMessage });
    }

    return response(request, {
      ok: true,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
    });
  } catch {
    return response(request, { ok: false, message: genericMessage });
  }
});
