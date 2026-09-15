import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../app/page.tsx", import.meta.url);
const clientPath = new URL("../app/identity-client.ts", import.meta.url);
const privilegeMigrationPath = new URL(
  "../supabase/migrations/20260901130000_restrict_public_security_definer_functions.sql",
  import.meta.url,
);
const proxyPath = new URL("../app/api/[...path]/route.ts", import.meta.url);

test("dashboard is rendered only after Identity Platform returns a verified session", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /if \(!session\) return <AuthScreen/);
  assert.match(page, /<DashboardPage[\s\S]*userId=\{session\.uid\}/);
  assert.match(page, /userUsername=\{session\.displayName \?\? ""\}/);
});

test("browser bundle contains no Identity Platform secret", async () => {
  const client = await readFile(clientPath, "utf8");
  assert.match(client, /NEXT_PUBLIC_FIREBASE_API_KEY/);
  assert.doesNotMatch(
    client,
    /(?:CLIENT_SECRET|WEB_SECRET|SERVICE_ACCOUNT|PRIVATE_KEY)/i,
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

test("admin visibility is gated by the exact verified email and server UID", async () => {
  const page=await readFile(pagePath,'utf8');
  const backend=await readFile(new URL('../careflow-backend/src/global-admin.js',import.meta.url),'utf8');
  assert.match(page,/const ADMIN_USERNAME = "admin";/);
  assert.match(page,/api\/admin\/access/);
  assert.match(backend,/user\.uid === uid/);
  assert.match(backend,/user\.emailVerified/);
  assert.match(backend,/toLowerCase\(\) === email/);
  assert.doesNotMatch(backend,/displayName|profile.role/);
});

test("same-origin admin requests use the current server-side backend proxy", async () => {
  const proxy = await readFile(proxyPath, "utf8");
  assert.match(proxy, /process\.env\.CARE_FLOW_API_ORIGIN/);
  assert.match(proxy, /careflow-backend-test-482750088123\.asia-northeast3\.run\.app/);
  assert.doesNotMatch(proxy, /careflow-backend-test-f6maldwbfa-du/);
});

test("admin controls are embedded in account management instead of sidebar navigation", async () => {
  const page=await readFile(pagePath,'utf8');
  const accounts=await readFile(new URL('../careflow-backend/src/staff-accounts.js',import.meta.url),'utf8');
  const hospitals=await readFile(new URL('../careflow-backend/src/hospital-admin.js',import.meta.url),'utf8');
  assert.match(page,/\{isAdmin && <AdminWorkspace userId=\{userId\} \/>\}/);
  assert.match(page,/<HospitalAssignments accounts=\{accounts\}/);
  assert.ok(accounts.includes("router.get('/admin/accounts',requireAdminIdentity"));
  assert.ok(accounts.includes("router.delete('/admin/accounts/:uid',requireAdminIdentity"));
  assert.ok(hospitals.includes('r.use(requireAdminIdentity)'));
});

test("registered accounts render each Firebase email with its server-managed username claim", async () => {
  const page=await readFile(pagePath,'utf8');
  const accounts=await readFile(new URL('../careflow-backend/src/staff-accounts.js',import.meta.url),'utf8');
  assert.match(page,/<td>\{account.email\}<\/td>/);
  assert.match(page,/account.username \|\| "-"/);
  assert.match(accounts,/customClaims\?\.careflowUsername/);
  assert.match(accounts,/hospital_domain_id:claims\.careflowHospitalId/);
  assert.match(accounts,/SELECT auth_subject,hospital_domain_id/);
  assert.match(accounts,/member\?\.hospital_domain_id/);
});

test("password reset renders one resend action", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.equal(page.match(/재설정 링크 다시 보내기/g)?.length, 1);
});

test("Firebase username claims are checked for uniqueness without PostgreSQL", async () => {
  const schema=await readFile(new URL('../db/six-table-consolidation.sql',import.meta.url),'utf8');
  const accounts=await readFile(new URL('../careflow-backend/src/staff-accounts.js',import.meta.url),'utf8');
  assert.match(schema,/GENERATED ALWAYS AS \(lower\(btrim\(username\)\)\) STORED/);
  assert.match(schema,/UNIQUE\(username_normalized\)/);
  assert.match(schema,/jsonb_build_object\('profile',to_jsonb\(p\)/);
  assert.match(accounts,/usernameAvailable\(auth/);
  assert.match(accounts,/careflowUsername:req\.body\.username/);
  assert.doesNotMatch(accounts,/public\.(profiles|auth_usernames|signup_allowlist)/);
});
