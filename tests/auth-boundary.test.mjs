import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const clientPath = new URL("../app/supabase-client.ts", import.meta.url);
const privilegeMigrationPath = new URL(
  "../supabase/migrations/20260901130000_restrict_public_security_definer_functions.sql",
  import.meta.url,
);

test("dashboard is rendered only after Supabase returns an authenticated session", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /if \(!session\) return <AuthScreen/);
  assert.match(page, /<DashboardPage[\s\S]*userId=\{session\.user\.id\}/);
});

test("browser bundle contains no Supabase service-role credential", async () => {
  const client = await readFile(clientPath, "utf8");
  assert.match(client, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(
    client,
    /process\.env\.(?:NEXT_PUBLIC_)?SUPABASE_(?:SERVICE_ROLE|SECRET)/,
  );
});

test("allow-list and username helper functions are not executable by public roles", async () => {
  const migration = await readFile(privilegeMigrationPath, "utf8");
  for (const fn of ["is_email_allowed(text)", "is_username_available(text)"]) {
    assert.match(migration, new RegExp(`revoke execute on function public\\.${fn.replace(/[()]/g, "\\$&")} from public;`));
    assert.match(migration, new RegExp(`revoke execute on function public\\.${fn.replace(/[()]/g, "\\$&")} from anon;`));
    assert.match(migration, new RegExp(`revoke execute on function public\\.${fn.replace(/[()]/g, "\\$&")} from authenticated;`));
    assert.match(migration, new RegExp(`grant execute on function public\\.${fn.replace(/[()]/g, "\\$&")} to service_role;`));
  }
});
