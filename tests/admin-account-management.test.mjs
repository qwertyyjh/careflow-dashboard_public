import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const functionPath = new URL("../supabase/functions/admin-account-management/index.ts", import.meta.url);

test("admin account function authorizes against the caller profile role", async () => {
  const source = await readFile(functionPath, "utf8");
  assert.match(source, /\.from\("profiles"\)[\s\S]*\.select\("role"\)[\s\S]*\.eq\("id", userData\.user\.id\)/);
  assert.match(source, /adminProfile\?\.role !== "admin"/);
  assert.doesNotMatch(source, /rpc\("is_admin",\s*\{\s*user_id/);
});
