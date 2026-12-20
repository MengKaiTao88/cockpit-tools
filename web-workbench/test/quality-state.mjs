import assert from "node:assert/strict";
import test from "node:test";
import { qualityState, qualitySummary, qualityTimeLines } from "../web/src/quality-state.mjs";
const status = { enabled: true, running: true, settings: { model: "fixed", effort: "max", degradeThreshold: 3, recoverThreshold: 3 } };
const healthy = { phase: "active", reason: "correct", baseline: { passed: 3, total: 3 }, failStreak: 0, passStreak: 1,
  lastCheckedAt: 1800000000000, nextDueAt: 1800007200000,
  history: [{ model: "fixed", effort: "max", result: "passed" }] };
test("normal requires completed calibration and a confirmed recent pass, not just being in the pool", () => {
  assert.equal(qualityState(healthy, status).label, "正常");
  assert.equal(qualityState({ ...healthy, baseline: { passed: 2 } }, status).label, "校准中");
  assert.equal(qualityState({ phase: "active", baseline: { passed: 0 } }, status).label, "待首次检测");
  assert.equal(qualityState({ ...healthy, reason: "stale_result" }, status).label, "待重新检测");
  assert.equal(qualityState({ ...healthy, reason: null, history: [{ model: "previous", effort: "max", result: "passed" }] }, status).label, "待重新检测");
});
test("running is specific to the account, while quota/network/auth outcomes never become a wrong-answer verdict", () => {
  assert.equal(qualityState(healthy, status).label, "正常");
  assert.equal(qualityState({ ...healthy, checking: true, checkStartedAt: 1800000100000 }, status).label, "检测中");
  for (const [reason, label] of Object.entries({ quota: "等待额度恢复", network_error: "网络异常", auth_required: "授权异常", format_error: "未能判分" })) {
    assert.equal(qualityState({ ...healthy, reason, failStreak: 1 }, status).label, label);
  }
  assert.equal(qualityState({ ...healthy, reason: "wrong_answer", failStreak: 1 }, status).label, "疑似异常");
});
test("isolation, recovery, manual controls, disabled monitoring and stale association remain explicit", () => {
  assert.equal(qualityState({ ...healthy, phase: "isolated" }, status).label, "已隔离");
  assert.equal(qualityState({ ...healthy, phase: "isolated", checking: true }, status).label, "隔离复测中");
  assert.equal(qualityState({ ...healthy, phase: "confirming", passStreak: 2 }, status).note, "已通过 2/3 次");
  assert.equal(qualityState({ ...healthy, phase: "manual_pause" }, status).label, "手动暂停");
  assert.equal(qualityState(healthy, { ...status, enabled: false }).label, "检测已关闭");
  assert.equal(qualitySummary([healthy], status, true).label, "状态待更新");
  assert.equal(qualitySummary([healthy, { ...healthy, phase: "isolated" }], status).label, "已隔离");
});
test("times show actual completion or start and next due time, without inventing missing or disabled schedules", () => {
  const normal = qualityTimeLines(qualityState(healthy, status));
  assert.deepEqual(normal.map(row => row.label), ["上次", "下次"]);
  assert.equal(normal[0].at, healthy.lastCheckedAt);
  assert.match(normal[0].value, /\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  const checking = qualityTimeLines(qualityState({ ...healthy, checking: true, checkStartedAt: 1800000100000 }, status));
  assert.deepEqual(checking.map(row => row.label), ["开始"]);
  assert.equal(checking[0].at, 1800000100000);
  assert.equal(qualityTimeLines(qualityState(healthy, { ...status, enabled: false })).some(row => row.label === "下次"), false);
  assert.deepEqual(qualityTimeLines(qualityState(null, status)), []);
  assert.deepEqual(qualityTimeLines(qualityState({ ...healthy, lastCheckedAt: "invalid", nextDueAt: "invalid" }, status)), []);
});

test("manual queue and running status remain visible with scheduling off",()=>{
  const disabled={...status,enabled:false};
  assert.equal(qualityState({...healthy,checking:true},disabled).label,"检测中");
  assert.equal(qualityState({...healthy,queued:true},disabled).label,"排队中");
  assert.equal(qualityState({...healthy,history:[{model:"fixed",effort:"max",result:"passed",trigger:"manual"}]},disabled).label,"正常");
});

test("out-of-scope group members do not show a scheduled time, but keep their actual result",()=>{
  const state=qualityState({...healthy,scheduled:false},status);
  assert.equal(state.label,"正常");assert.equal(state.nextDueAt,null);
});
