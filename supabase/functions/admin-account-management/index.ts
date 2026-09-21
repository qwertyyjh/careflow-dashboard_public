import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const siteOrigin = "https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app";

const corsHeaders = (request: Request) => ({
  "Access-Control-Allow-Origin": request.headers.get("origin") === siteOrigin ? siteOrigin : siteOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
});

function response(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });
}

function unauthorized(request: Request) {
  return response(request, { ok: false, message: "관리자 권한이 필요합니다." }, 403);
}

function isFuture(value: string | null | undefined) {
  return Boolean(value && new Date(value).getTime() > Date.now());
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST" || !supabaseUrl || !anonKey || !serviceRoleKey) {
    return response(request, { ok: false, message: "요청을 처리할 수 없습니다." }, 400);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return unauthorized(request);

  try {
    const auth = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await auth.auth.getUser();
    if (userError || !userData.user) return unauthorized(request);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // The database helper is private.is_admin() with no arguments. Querying the
    // caller's profile here keeps the Edge Function aligned with the deployed
    // schema and still performs the authorization check server-side.
    const { data: adminProfile, error: adminCheckError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (adminCheckError || adminProfile?.role !== "admin") return unauthorized(request);

    const body = await request.json() as {
      action?: "list" | "set_ban" | "delete";
      userId?: string;
      banned?: boolean;
    };

    if (body.action === "list") {
      const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000, page: 1 });
      if (usersError) throw usersError;
      const users = usersData.users ?? [];
      const ids = users.map((item) => item.id);
      const { data: profiles, error: profilesError } = ids.length
        ? await admin.from("profiles").select("id,username,display_name,role").in("id", ids)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
      return response(request, {
        ok: true,
        accounts: users.map((user) => {
          const profile = profileById.get(user.id);
          return {
            id: user.id,
            email: user.email ?? "",
            email_confirmed_at: user.email_confirmed_at,
            created_at: user.created_at,
            last_sign_in_at: user.last_sign_in_at,
            banned_until: user.banned_until,
            username: profile?.username ?? "",
            display_name: profile?.display_name ?? "",
            role: profile?.role ?? "user",
            banned: isFuture(user.banned_until),
          };
        }),
      });
    }

    if (!body.userId || !/^[0-9a-f-]{36}$/i.test(body.userId)) {
      return response(request, { ok: false, message: "대상 계정이 올바르지 않습니다." }, 400);
    }
    if (body.userId === userData.user.id) {
      return response(request, { ok: false, message: "현재 관리자 계정은 이 화면에서 변경할 수 없습니다." }, 400);
    }

    const { data: targetProfile, error: targetProfileError } = await admin
      .from("profiles")
      .select("id,role")
      .eq("id", body.userId)
      .maybeSingle();
    if (targetProfileError) throw targetProfileError;
    if (!targetProfile) return response(request, { ok: false, message: "계정을 찾을 수 없습니다." }, 404);
    if (targetProfile.role === "admin") {
      return response(request, { ok: false, message: "관리자 계정은 이 화면에서 변경할 수 없습니다." }, 400);
    }

    if (body.action === "set_ban") {
      const { error } = await admin.auth.admin.updateUserById(body.userId, {
        ban_duration: body.banned ? "876000h" : "none",
      });
      if (error) throw error;
      return response(request, { ok: true, message: body.banned ? "계정을 정지했습니다." : "계정 정지를 해제했습니다." });
    }

    if (body.action === "delete") {
      const { error } = await admin.auth.admin.deleteUser(body.userId);
      if (error) throw error;
      return response(request, { ok: true, message: "계정을 삭제했습니다." });
    }

    return response(request, { ok: false, message: "지원하지 않는 작업입니다." }, 400);
  } catch {
    return response(request, { ok: false, message: "관리자 계정 작업을 처리하지 못했습니다." }, 500);
  }
});
