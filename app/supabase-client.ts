import { createClient } from "@supabase/supabase-js";

// Sites 환경 변수를 우선 사용하고, 로컬/정적 빌드에서는 같은 프로젝트의
// 브라우저 공개 publishable 키를 사용한다. service_role/secret 키는 사용하지 않는다.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://radwgghzhfumkxlsgpvu.supabase.co";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_q1VJnZDn21sWt9YZhokxOw_4_iUxuDK";

// 브라우저에는 공개 anon 키만 사용한다. service_role 키는 절대 넣지 않는다.
export const supabase =
  url && publishableKey
    ? createClient(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
    : null;
