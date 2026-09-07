import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transition, updateState } from "../scripts/deployment-harness.mjs";

const target = { projectId: "site-a", versionId: "version-189", commitSha: "a".repeat(40), archiveSha256: "b".repeat(64) };
const begin = { type: "begin", target };
const response = (status = "pending") => ({ type: "response", result: { id: "deployment-a", project_id: target.projectId, version_id: target.versionId, status } });

test("serialization failure blocks another attempt, including a newly saved version", () => {
  const blocked = transition(transition(null, begin), { type: "tool-error", code: "serialization_error" });
  assert.throws(() => transition(blocked, begin), /배포 차단/);
  assert.throws(() => transition(blocked, { ...begin, target: { ...target, versionId: "version-190" } }), /배포 차단/);
});

test("pending deployment can be polled but cannot be submitted again", () => {
  const pending = transition(transition(null, begin), response());
  assert.throws(() => transition(pending, begin), /배포 차단/);
  const published = transition(pending, { ...response("succeeded"), type: "poll" });
  assert.equal(published.phase, "published");
  assert.throws(() => transition(published, { type: "verify-live", proof: { assetMatch: true } }));
});

test("explicit diagnostic exception is limited to the same target and consumed once", () => {
  const blocked = transition(transition(null, begin), { type: "tool-error", code: "serialization_error" });
  const diagnostic = { ...begin, proof: { kind: "user-authorized-diagnostic-retry", previousFailure: "serialization_error", approvalReference: "explicit user exception reply", evidencePath: "approval.md" } };
  assert.throws(() => transition(blocked, { ...diagnostic, target: { ...target, versionId: "different" } }));
  const starting = transition(blocked, diagnostic);
  assert.equal(starting.phase, "starting");
  assert.equal(starting.attempts, 2);
  assert.equal(starting.recovery, undefined);
  assert.throws(() => transition(starting, diagnostic));
  const failedAgain = transition(starting, { type: "tool-error", code: "serialization_error" });
  assert.throws(() => transition(failedAgain, diagnostic));
  assert.throws(() => transition(failedAgain, begin));
  const known = transition(transition(transition(null, begin), response()), { type: "tool-error", code: "transport_error" });
  assert.throws(() => transition(known, { ...diagnostic, proof: { ...diagnostic.proof, previousFailure: "transport_error" } }));
});

test("missing, wrong-site, and wrong-deployment responses fail closed", () => {
  for (const result of [undefined, {}, { ...response().result, project_id: "another-site" }]) {
    assert.equal(transition(transition(null, begin), { type: "response", result }).phase, "blocked");
  }
  const pending = transition(transition(null, begin), response());
  assert.equal(transition(pending, { type: "poll", result: { ...response().result, id: "another-deployment" } }).phase, "blocked");
});

test("saving or publishing alone never becomes verified", () => {
  assert.throws(() => transition(transition(null, begin), { type: "verify-live" }));
  const published = transition(transition(null, begin), response("succeeded"));
  const proof = { versionId: target.versionId, deploymentId: "deployment-a", assetMatch: true, desktopNavigation: true, mobileRegression: true, themeCheck: true, evidencePath: "browser-evidence.json" };
  assert.throws(() => transition(published, { type: "verify-live", proof: { ...proof, desktopNavigation: false } }));
  assert.equal(transition(published, { type: "verify-live", proof }).phase, "verified");
});

test("time, approval, and unrelated fixes cannot clear the blocked state", () => {
  const blocked = transition(transition(null, begin), { type: "tool-error", code: "serialization_error" });
  for (const kind of ["time-elapsed", "user-approved", "new-version"]) {
    assert.throws(() => transition(blocked, { type: "recover", proof: { previousFailure: "serialization_error", kind } }));
  }
  assert.throws(() => transition(blocked, { type: "recover", proof: { previousFailure: "another-error", kind: "provider-fix-confirmed" } }));
});

test("corrupt state cannot silently become a fresh deployment", () => {
  assert.throws(() => transition({ phase: "unknown", target, attempts: 1 }, begin), /손상/);
  assert.throws(() => transition({ phase: "ready", target, attempts: -1 }, begin), /손상/);
});

test("provider failure needs matching recovery evidence before another begin", () => {
  const blocked = transition(transition(null, begin), response("failed"));
  assert.equal(blocked.phase, "blocked");
  const ready = transition(blocked, { type: "recover", proof: { previousFailure: "provider_failed", kind: "diagnosed-input-fix", changeReference: "verified fix reference", evidencePath: "recovery.md" } });
  assert.equal(transition(ready, begin).attempts, 2);
});

test("a known deployment can recover through read-only polling without resubmission", () => {
  const pending = transition(transition(null, begin), response());
  const blocked = transition(pending, { type: "tool-error", code: "transport_error" });
  const published = transition(blocked, { ...response("succeeded"), type: "poll" });
  assert.equal(published.phase, "published");
  assert.equal(published.attempts, 1);
  assert.equal(published.failure, undefined);
});

test("persistent guard keeps the failure across process-style reloads and concurrent begins", async () => {
  const folder = await mkdtemp(join(tmpdir(), "careflow-deploy-guard-"));
  const file = join(folder, "state.json");
  try {
    const results = await Promise.allSettled([updateState(file, begin), updateState(file, begin)]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    await updateState(file, { type: "tool-error", code: "serialization_error" });
    await assert.rejects(updateState(file, begin));
    assert.equal(JSON.parse(await readFile(file, "utf8")).phase, "blocked");
    assert.equal(JSON.parse(await readFile(file, "utf8")).attempts, 1);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
