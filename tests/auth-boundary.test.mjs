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

test("admin visibility is gated by the exact email and username pair", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const backend = await readFile(new URL("../careflow-backend/src/server.js", import.meta.url), "utf8");
  assert.match(page, /const ADMIN_USERNAME = "admin";/);
  assert.match(page, /userEmail\.trim\(\)\.toLowerCase\(\) !== ADMIN_EMAIL/);
  assert.match(page, /fetch\(`\$\{CARE_FLOW_API_URL\}\/api\/admin\/access`/);
  assert.match(page, /if \(mounted\) setIsAdmin\(response\.ok\)/);
  assert.match(page, /signInWithPopup\(identityAuth, googleProvider\)/);
  assert.match(page, /api\/auth\/lookup-username/);
  assert.match(page, /sendPasswordResetEmail\(identityAuth, identifier\)/);
  assert.match(backend, /SELECT username FROM public\.auth_usernames/);
  assert.match(backend, /app\.post\('\/api\/auth\/lookup-username'/);
  assert.match(backend, /accounts:signInWithPassword/);
  assert.match(backend, /JSON\.stringify\(\{ email, password, returnSecureToken: true \}\)/);
  assert.match(page, /api\/auth\/resolve-username[\s\S]{0,500}JSON\.stringify\(\{ username: identityUsername, password \}\)/);
  assert.doesNotMatch(page, /sendPasswordResetEmail\(identityAuth, lookup\.email\)/);
  assert.match(backend, /lower\(email\) = \$3/);
  assert.match(backend, /email !== ADMIN_EMAIL/);
  assert.match(backend, /username !== ADMIN_USERNAME/);
  assert.doesNotMatch(backend, /profiles\.role = 'admin'/);
});

test("same-origin admin requests use the current server-side backend proxy", async () => {
  const proxy = await readFile(proxyPath, "utf8");
  assert.match(proxy, /process\.env\.CARE_FLOW_API_ORIGIN/);
  assert.match(proxy, /careflow-backend-test-482750088123\.asia-northeast3\.run\.app/);
  assert.doesNotMatch(proxy, /careflow-backend-test-f6maldwbfa-du/);
});

test("admin controls are embedded in account management instead of sidebar navigation", async () => {
  const page = await readFile(pagePath, "utf8");
  const backend = await readFile(new URL("../careflow-backend/src/server.js", import.meta.url), "utf8");
  assert.match(page, /function AccountWorkspace\([\s\S]*?isAdmin: boolean/);
  assert.match(page, /\{isAdmin && <AdminWorkspace userId=\{userId\} \/>\}/);
  assert.match(page, /<AccountWorkspace[\s\S]*isAdmin=\{isAdmin\}/);
  assert.match(backend, /app\.get\('\/api\/admin\/accounts', requireAdminIdentity/);
  assert.match(backend, /app\.post\('\/api\/admin\/signup-allowlist', requireAdminIdentity/);
  assert.match(backend, /app\.patch\('\/api\/admin\/accounts\/:id', requireAdminIdentity/);
  assert.match(backend, /SET email = COALESCE\(\$2, email\), active = COALESCE\(\$3, active\)/);
  assert.match(page, />\s*이메일 편집\s*</);
  assert.match(backend, /DELETE FROM public\.profiles WHERE id = \$1/);
});

test("registered accounts render each Identity Platform email with its PostgreSQL username", async () => {
  const page = await readFile(pagePath, "utf8");
  const backend = await readFile(new URL("../careflow-backend/src/server.js", import.meta.url), "utf8");
  assert.equal(page.match(/title="회원가입 계정 현황"/g)?.length, 1);
  assert.match(page, /<th>이메일<\/th>[\s\S]{0,120}<th>아이디<\/th>/);
  assert.match(page, /<td>\{account\.email\}<\/td>[\s\S]{0,120}<td>\{account\.username \|\| "-"\}<\/td>/);
  assert.match(backend, /SELECT user_id, username FROM public\.auth_usernames WHERE user_id = ANY\(\$1::text\[\]\)/);
  assert.match(backend, /username: mapping\?\.username \|\| ''/);
});

test("password reset renders one resend action", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.equal(page.match(/재설정 링크 다시 보내기/g)?.length, 1);
});

test("PostgreSQL username mappings are normalized and profiles bootstrap without Supabase", async () => {
  const backend = await readFile(new URL("../careflow-backend/src/server.js", import.meta.url), "utf8");
  const schema = await readFile(new URL("../db/google-cloud-postgres-auth.sql", import.meta.url), "utf8");
  assert.match(backend, /INSERT INTO public\.auth_usernames \(username, user_id, email\)/);
  assert.match(backend, /VALUES \(\$1, \$2, \$3\)/);
  assert.doesNotMatch(backend, /INSERT INTO public\.auth_usernames \(username, username_normalized/);
  assert.match(backend, /if \(!result\.rowCount\) \{[\s\S]*auth\.getUser\(req\.identity\.uid\)/);
  assert.match(schema, /create table if not exists public\.profiles/);
  assert.match(schema, /profiles_username_lower_unique/);
  assert.match(schema, /alter column username_normalized set not null/);
});
