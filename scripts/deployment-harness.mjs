import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const activePhases = new Set(["starting", "pending", "blocked", "published"]);
const statuses = new Set(["pending", "building", "publishing", "succeeded", "failed"]);

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function targetOf(target) {
  requireValue(target?.projectId && target?.versionId, "사이트와 저장된 버전이 필요합니다.");
  requireValue(/^[a-f0-9]{40}$/.test(target.commitSha ?? ""), "전체 소스 SHA가 필요합니다.");
  requireValue(/^[a-f0-9]{64}$/.test(target.archiveSha256 ?? ""), "배포 파일 SHA256이 필요합니다.");
  return Object.fromEntries(["projectId", "versionId", "commitSha", "archiveSha256"].map(key => [key, target[key]]));
}

// Pure state transitions: a new version or elapsed time never clears a failure.
export function transition(previous, event) {
  if (previous) {
    requireValue([...activePhases, "ready", "verified"].includes(previous.phase), "상태 기록이 손상되었습니다. 초기화하지 말고 원인을 확인하세요.");
    targetOf(previous.target);
    requireValue(Number.isInteger(previous.attempts) && previous.attempts > 0, "배포 횟수 기록이 손상되었습니다.");
  }
  if (event.type === "begin-fix") {
    requireValue(previous?.phase === "published", "게시 후 실제 검증 실패를 수정할 때만 사용할 수 있습니다.");
    const target = targetOf(event.target);
    requireValue(target.projectId === previous.target.projectId && target.versionId !== previous.target.versionId, "같은 사이트의 수정 버전이 필요합니다.");
    requireValue(event.proof?.failure?.length >= 12 && event.proof?.evidencePath && event.proof?.regressionPassed === true, "재현된 운영 오류와 수정 회귀 검증 근거가 필요합니다.");
    return {phase:"starting",target,attempts:previous.attempts+1,fix:{from:previous.target,failure:event.proof.failure,evidencePath:event.proof.evidencePath}};
  }
  if (event.type === "begin-rollback") {
    requireValue(previous?.phase === "published" || previous?.phase === "verified", "완료된 배포만 이전 운영본으로 복구할 수 있습니다. 실행 중 또는 차단된 요청을 우회할 수 없습니다.");
    const target = targetOf(event.target);
    requireValue(target.projectId === previous.target.projectId && target.versionId !== previous.target.versionId, "동일 사이트의 다른 이전 운영본이어야 합니다.");
    requireValue(event.proof?.approvalReference?.trim().length >= 8 && event.proof?.reason?.trim().length >= 8 && event.proof?.backupPath, "사용자 복구 승인, 사유와 검증된 백업 정보가 필요합니다.");
    return {phase:"starting",target,attempts:previous.attempts+1,rollback:{from:previous.target,approvalReference:event.proof.approvalReference,reason:event.proof.reason,backupPath:event.proof.backupPath}};
  }
  if (event.type === "begin") {
    if (event.proof?.kind === "user-authorized-diagnostic-retry") {
      requireValue(previous?.phase === "blocked" && !previous.deploymentId && !previous.diagnosticRetry, "진단 재시도는 배포 ID 없는 차단 상태에서 한 번만 가능합니다.");
      const target = targetOf(event.target);
      requireValue(Object.keys(target).every(key => target[key] === previous.target[key]), "승인된 기존 배포 대상만 진단할 수 있습니다.");
      requireValue(event.proof.previousFailure === previous.failure, "진단 대상 오류가 일치하지 않습니다.");
      requireValue(typeof event.proof.approvalReference === "string" && event.proof.approvalReference.trim().length >= 8, "명시적인 진단 재시도 승인 참조가 필요합니다.");
      requireValue(typeof event.proof.evidencePath === "string" && event.proof.evidencePath.length > 0, "승인과 백업 확인 기록이 필요합니다.");
      return { phase: "starting", target, attempts: previous.attempts + 1, diagnosticRetry: { approvalReference: event.proof.approvalReference, evidencePath: event.proof.evidencePath, previousFailure: previous.failure } };
    }
    requireValue(!activePhases.has(previous?.phase), "배포 차단: 이전 요청을 먼저 확인해야 합니다. 새 버전도 재시도 근거가 아닙니다.");
    const target = targetOf(event.target);
    requireValue(!previous || previous.target.projectId === target.projectId, "다른 사이트의 기록을 덮어쓸 수 없습니다.");
    return { phase: "starting", target, attempts: (previous?.attempts ?? 0) + 1 };
  }
  requireValue(previous?.target, "배포 시작 기록이 없습니다.");
  const state = structuredClone(previous);
  if (event.type === "tool-error") {
    requireValue(["starting", "pending"].includes(state.phase), "실행 중인 배포 요청이 없습니다.");
    requireValue(["serialization_error", "transport_error"].includes(event.code), "허용된 오류 분류가 아닙니다.");
    return { ...state, phase: "blocked", failure: event.code };
  }
  if (event.type === "response" || event.type === "poll") {
    requireValue(event.type === "response" ? state.phase === "starting" : state.phase === "pending" || (state.phase === "blocked" && state.deploymentId), "현재 상태에서는 이 응답을 처리할 수 없습니다.");
    const r = event.result;
    if (!r?.id || !statuses.has(r.status) || r.project_id !== state.target.projectId || r.version_id !== state.target.versionId || (state.deploymentId && state.deploymentId !== r.id)) {
      return { ...state, phase: "blocked", failure: "invalid_deployment_response" };
    }
    delete state.failure;
    return { ...state, deploymentId: r.id, phase: r.status === "succeeded" ? "published" : r.status === "failed" ? "blocked" : "pending", ...(r.status === "failed" ? { failure: "provider_failed" } : {}) };
  }
  if (event.type === "verify-live") {
    requireValue(state.phase === "published", "배포 성공 응답 전에는 완료로 처리할 수 없습니다.");
    const proof = event.proof;
    requireValue(proof?.versionId === state.target.versionId && proof?.deploymentId === state.deploymentId, "실제 배포 버전과 검증 대상이 다릅니다.");
    requireValue(proof.assetMatch === true && proof.desktopNavigation === true && proof.mobileRegression === true && proof.themeCheck === true, "배포 파일·데스크톱 버튼·모바일·테마 확인이 모두 필요합니다.");
    requireValue(typeof proof.evidencePath === "string" && proof.evidencePath.length > 0, "브라우저 검증 기록 경로가 필요합니다.");
    return { ...state, phase: "verified", evidencePath: proof.evidencePath };
  }
  if (event.type === "recover") {
    requireValue(state.phase === "blocked", "차단된 배포만 복구 절차를 적용할 수 있습니다.");
    const proof = event.proof;
    requireValue(proof?.previousFailure === state.failure, "직전 오류와 복구 근거가 일치하지 않습니다.");
    requireValue(["provider-fix-confirmed", "diagnosed-input-fix"].includes(proof.kind), "시간 경과·새 버전·단순 승인은 복구 근거가 아닙니다.");
    requireValue(typeof proof.changeReference === "string" && proof.changeReference.trim().length >= 8, "확인한 원인 수정 근거가 필요합니다.");
    requireValue(typeof proof.evidencePath === "string" && proof.evidencePath.length > 0, "복구 근거 파일이 필요합니다.");
    return { ...state, phase: "ready", recovery: { kind: proof.kind, changeReference: proof.changeReference, evidencePath: proof.evidencePath } };
  }
  throw new Error("알 수 없는 배포 상태 전이입니다.");
}

export async function updateState(statePath, event) {
  const lockPath = `${statePath}.lock`;
  await mkdir(resolve(statePath, ".."), { recursive: true });
  // Never silently discard a lock: an interrupted run must be investigated.
  await mkdir(lockPath);
  const temporaryPath = `${statePath}.${process.pid}.tmp`;
  try {
    let previous = null;
    try { previous = JSON.parse(await readFile(statePath, "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    const state = transition(previous, event);
    if (event.type === "begin-fix") {
    requireValue(previous?.phase === "published", "게시 후 실제 검증 실패를 수정할 때만 사용할 수 있습니다.");
    const target = targetOf(event.target);
    requireValue(target.projectId === previous.target.projectId && target.versionId !== previous.target.versionId, "같은 사이트의 수정 버전이 필요합니다.");
    requireValue(event.proof?.failure?.length >= 12 && event.proof?.evidencePath && event.proof?.regressionPassed === true, "재현된 운영 오류와 수정 회귀 검증 근거가 필요합니다.");
    return {phase:"starting",target,attempts:previous.attempts+1,fix:{from:previous.target,failure:event.proof.failure,evidencePath:event.proof.evidencePath}};
  }
  if (event.type === "begin-rollback") {
      const backup=JSON.parse(await readFile(event.proof.backupPath,"utf8"));
      requireValue(backup.status === "succeeded" && backup.deploymentId && Object.keys(state.target).every(key=>state.target[key]===backup[key]),"성공한 이전 배포 백업과 복구 대상이 일치하지 않습니다.");
    }
    if (event.proof?.evidencePath) {
      const evidence = await readFile(event.proof.evidencePath, "utf8");
      requireValue(evidence.trim().length >= 40, "검증 근거 파일이 비어 있거나 너무 짧습니다.");
    }
    await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await rename(temporaryPath, statePath);
    return state;
  } finally {
    await rm(temporaryPath, { force: true });
    await rm(lockPath, { recursive: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const statePath = resolve(".release-state/sites-deployment.json");
  try {
    if (process.argv[2] === "status") {
      console.log(await readFile(statePath, "utf8"));
    } else {
      requireValue(process.argv[2] === "apply", "사용법: node scripts/deployment-harness.mjs status | apply < event.json");
      let input = "";
      for await (const chunk of process.stdin) input += chunk;
      const state = await updateState(statePath, JSON.parse(input));
      console.log(JSON.stringify({ phase: state.phase, attempts: state.attempts, failure: state.failure }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
