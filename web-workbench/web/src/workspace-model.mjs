import { taskCategory } from "../../src/console-workspace.mjs";

export const loginPages = ["overview", "accounts", "tasks", "sms", "logs", "settings", "totp"];

export function routeFor(hash) {
  const page = hash.replace(/^#/, "");
  if (page === "quality") return { section: "quality" };
  if (page === "automation" || page === "patrol") return { section: "patrol" };
  return { section: "login", tab: loginPages.includes(page) ? page : "overview" };
}

export function timestamp(value) {
  if (value == null || value === "") return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export const latestTime = job => Math.max(...[job.updatedAt, job.lastOperationAt, job.completedAt, job.createdAt].map(timestamp));
export const recentJobs = jobs => [...jobs].sort((a, b) => latestTime(b) - latestTime(a));
export const taskName = job => ({
  force_relogin: "重新登录", relogin: "重新登录", automatic_relogin: "自动重登",
  reauthorize: "重新授权", regenerate: "重新授权", browser_login: "浏览器登录",
  resume: "继续登录", retry: "重试登录", setup_2fa: "设置 2FA", add_password: "添加密码",
  account_update: "更新账号", proxy_update: "更新代理",
})[job.lastOperationType] || "账号登录";

const two = n => String(n).padStart(2, "0");
export function displayTime(value, seconds = true, withDate = false) {
  const ms = timestamp(value);
  if (!ms) return "—";
  const d = new Date(ms);
  const today = new Date();
  const day = withDate && d.toDateString() !== today.toDateString() ? two(d.getMonth() + 1) + "/" + two(d.getDate()) + " " : "";
  return day + two(d.getHours()) + ":" + two(d.getMinutes()) + (seconds ? ":" + two(d.getSeconds()) : "");
}

// Counts describe the saved jobs. A later completion belongs to its own local day.
export function taskSeries(jobs, length, now = Date.now()) {
  const end = new Date(now);
  const days = Array.from({length}, (_, i) => {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - length + 1 + i);
    return { key: d.toDateString(), label: two(d.getMonth() + 1) + "/" + two(d.getDate()), created: 0, done: 0 };
  });
  const byDay = new Map(days.map(day => [day.key, day]));
  for (const job of jobs) {
    for (const [key, value] of [["created", job.createdAt], ["done", job.completedAt]]) {
      const ms = timestamp(value);
      const day = ms && byDay.get(new Date(ms).toDateString());
      if (day) day[key]++;
    }
  }
  return days;
}

export function overviewMetrics(snapshot, status) {
  const total = status?.connected && Number.isInteger(status.memberCount) ? status.memberCount : null;
  const count = total !== null && Number.isInteger(status.pausedCount) ? Math.max(0, total - status.pausedCount) : null;
  const attention = snapshot?.jobs?.filter(job => taskCategory(job) === "attention") || [];
  const isolated = status?.helperConnected === false ? null : status?.qualityMonitor?.isolatedCount;
  return { total, count, attention, isolated };
}

// Only join a job to an account by explicit ids. Duplicate addresses are not evidence of ownership.
export function accountIndex(data) {
  const { details, status } = data;
  const accounts = details?.accounts || [];
  const byId = new Map(accounts.map(row => [row.accountId, row]));
  const identities = new Map();
  const forJob = id => {
    if (!identities.has(id)) identities.set(id, { ids: new Set(), members: [], recoveries: [], probes: [] });
    return identities.get(id);
  };
  for (const account of accounts) {
    if (account.jobId && account.accountId) forJob(account.jobId).ids.add(account.accountId);
  }
  for (const member of details?.members || []) {
    if (!member.jobId) continue;
    const entry = forJob(member.jobId);
    const id = member.sourceAccountId || member.accountId;
    if (id) entry.ids.add(id);
    entry.members.push(member);
  }
  for (const item of status?.authMonitor?.records || details?.authMonitor?.records || []) {
    if (!item.jobId) continue;
    const entry = forJob(item.jobId);
    if (item.accountId) entry.ids.add(item.accountId);
    entry.recoveries.push(item);
  }
  const groups = status?.accountGroups || details?.accountGroups;
  const names = new Map((groups?.groups || []).map(row => [row.id, row.name]));
  const quality = new Map((status?.qualityMonitor?.records || []).map(row => [row.accountId, row]));
  for (const entry of identities.values()) {
    const ids = [...entry.ids];
    entry.probes = ids.map(id => quality.get(id)).filter(Boolean);
    if (ids.length === 1) {
      entry.account = byId.get(ids[0]);
      if (groups?.assignments && groups.available !== false) {
        entry.groupId = groups.assignments[ids[0]] || "ungrouped";
        entry.groupName = entry.groupId === "ungrouped" ? "未分组" : names.get(entry.groupId);
      }
    } else if (ids.length > 1) {
      entry.groupName = "多个关联";
    }
  }
  return identities;
}
