const phaseStates = {
  isolated: ["已隔离", "warning", 90],
  confirming: ["恢复确认中", "info", 70],
  remove_pending: ["正在移出", "warning", 95],
  restore_pending: ["正在接入", "info", 75],
  manual_pause: ["手动暂停", "neutral", 60],
  manual_removed: ["手动移出", "neutral", 60],
  deleted: ["账号已删除", "neutral", 60],
  review: ["需手动处理", "warning", 95],
};
const reasonStates = {
  model_capacity: ["模型繁忙", "warning"],
  rate_limit: ["请求频率受限", "warning"],
  probe_error: ["检测进程异常", "warning"],
  quota: ["等待额度恢复", "warning"],
  auth_required: ["授权异常", "warning"],
  cloudflare: ["网络受限", "warning"],
  network_error: ["网络异常", "warning"],
  transport_error: ["网络异常", "warning"],
  timeout: ["检测超时", "warning"],
  format_error: ["未能判分", "neutral"],
  invalid_answer: ["未能判分", "neutral"],
  stale_result: ["待重新检测", "neutral"],
  cancelled: ["检测已停止", "neutral"],
  custom_policy: ["需手动隔离", "warning"],
  policy_changed: ["需手动处理", "warning"],
  identity_unavailable: ["等待身份信息", "neutral"],
  account_unavailable: ["账号暂不可读", "warning"],
  unsupported_proxy: ["代理不支持", "warning"],
  unsupported_pool_proxy: ["代理不支持", "warning"],
  unsupported_account: ["暂不支持检测", "neutral"],
  unsupported_storage: ["暂不支持检测", "neutral"],
};
export function qualityState(row, monitor) {
  const result = (label, tone = "neutral", priority = 20, note = "") => ({
    label, tone, priority, note,
    lastCheckedAt: row?.lastCheckedAt || null,
    checking: row?.checking === true,
    checkStartedAt: row?.checkStartedAt || null,
    nextDueAt: monitor?.enabled !== false && row?.scheduled !== false && !["review", "manual_pause", "manual_removed", "deleted"].includes(row?.phase) ? row?.nextDueAt || null : null,
    detail: [row?.message, note, row?.lastCheckedAt ? "上次检查：" + new Date(row.lastCheckedAt).toLocaleString("zh-CN", { hour12: false }) : ""].filter(Boolean).join("；"),
  });
  if (!row) return result(monitor ? monitor.enabled ? "未检测" : "检测未开启" : "读取中");
  const phase = phaseStates[row.phase];
  if (row.checking) return result(
    row.phase === "isolated" ? "隔离复测中" : row.phase === "confirming" ? "恢复复测中" : "检测中",
    "info", 80, "正在检查该账号");
  if (row.queued) return result("排队中", "info", 79, "等待手动检测");
  if (phase) return result(...phase, row.phase === "confirming" ? "已通过 " + (row.passStreak || 0) + "/" + (monitor?.settings?.recoverThreshold || 3) + " 次" : "");
  if (monitor?.enabled === false && row.history?.at(-1)?.trigger !== "manual") return result("检测已关闭", "neutral", 25, "保留上次结果");
  if (row.reason && reasonStates[row.reason]) {
    const [label, tone] = reasonStates[row.reason];
    return result(label, tone, row.reason === "custom_policy" ? 95 : 65);
  }
  if (row.reason && !["correct", "wrong_answer"].includes(row.reason)) return result("检测异常", "warning", 65, "本轮未取得有效结论");
  if (row.failStreak > 0 || row.reason === "wrong_answer") return result("疑似异常", "warning", 85, "连续答错 " + (row.failStreak || 1) + "/" + (monitor?.settings?.degradeThreshold || 3) + " 次");
  const passed = Number(row.baseline?.passed) || 0;
  if (passed < 3) return result(row.lastCheckedAt || passed > 0 ? "校准中" : "待首次检测", "info", 30, "校准通过 " + Math.min(3, passed) + "/3 次");
  const history = (row.history || []).filter(item => (!monitor?.settings?.model || item.model === monitor.settings.model)
    && (!monitor?.settings?.effort || item.effort === monitor.settings.effort));
  if (row.lastCheckedAt && (row.reason === "correct" || !row.reason && history.at(-1)?.result === "passed")) return result("正常", "success", 10, "最近检测通过");
  return result("待重新检测", "neutral", 35);
}
export function qualitySummary(rows = [], monitor, stale = false) {
  if (stale) return { label: "状态待更新", tone: "neutral", detail: "连接或账号关联信息尚未刷新，暂不显示正常结论。" };
  const results = rows.map(row => qualityState(row, monitor));
  if (!results.length) return qualityState(null, monitor);
  const current = [...results].sort((a, b) => b.priority - a.priority)[0];
  return results.length === 1 ? current : { ...current, detail: "关联 " + rows.length + " 个成员：" + results.map(row => row.label).join("、") + "。" + current.detail };
}
export function qualityTimeLines(state) {
  const format = value => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).format(parsed).replaceAll("/", "-");
  };
  const lines = [];
  if (state.checking && state.checkStartedAt) {
    const time = format(state.checkStartedAt); if (time) lines.push({ label: "开始", value: time, at: state.checkStartedAt });
  } else if (state.lastCheckedAt) {
    const time = format(state.lastCheckedAt); if (time) lines.push({ label: "上次", value: time, at: state.lastCheckedAt });
  }
  if (!state.checking && state.nextDueAt) {
    const time = format(state.nextDueAt); if (time) lines.push({ label: "下次", value: time, at: state.nextDueAt });
  }
  return lines;
}
