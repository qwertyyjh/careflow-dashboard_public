import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migrationPath = new URL(
  "../careflow-backend/scripts/import-supabase-auth-export.mjs",
  import.meta.url,
);

test("one-time account migration preserves bcrypt passwords without logging identities", async () => {
  const migration = await readFile(migrationPath, "utf8");
  assert.match(migration, /hashAlgorithm: 'BCRYPT'/);
  assert.match(migration, /passwordHash: Buffer\.from\(user\.passwordHash, 'utf8'\)\.toString\('base64'\)/);
  assert.match(migration, /const apply = process\.argv\.includes\('--apply'\)/);
  assert.match(migration, /inputStat\.mode & 0o077/);
  assert.match(migration, /identityByEmail/);
  assert.match(migration, /allowOverwrite: true/);
  assert.match(migration, /providerUserInfo: user\.providerUserInfo/);
  assert.match(migration, /user\.email === ADMIN_EMAIL && user\.username\.toLowerCase\(\) === ADMIN_USERNAME/);
  assert.match(migration, /BEGIN[\s\S]*COMMIT[\s\S]*ROLLBACK/);
  assert.doesNotMatch(migration, /console\.log\([^\n]*(email|username|passwordHash)/);
});
