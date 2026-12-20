const usageFields = ["input_tokens", "cached_input_tokens", "output_tokens", "reasoning_output_tokens", "total_tokens"];
function safeUsage(value) {
  return Object.fromEntries(usageFields.filter(key => value && Object.hasOwn(value, key)
    && (value[key] === null || Number.isSafeInteger(value[key]) && value[key] >= 0)).map(key => [key, value[key]]));
}
function safeMetrics(value) {
  return { ...Object.fromEntries(["plannedCount", "attemptedCount", "completedCount", "passedCount", "usageSampleCount", "requestAttemptCount", "attemptCount"].filter(key=>Number.isSafeInteger(value?.[key]) && value[key]>=0).map(key=>[key,value[key]])),
    usage: safeUsage(value?.usage), knownUsage: safeUsage(value?.knownUsage), usageCoverage: safeUsage(value?.usageCoverage) };
}
function safeDiagnostic(value) {
  return value ? pick(value,["code","message","httpStatus","exitCode","retryable"]) : undefined;
}
function safeAttempts(value) {
  return Array.isArray(value) ? value.slice(0,2).map(item=>({
    ...pick(item,["number","kind","reason","durationMs"]),usage:safeUsage(item.usage),diagnostic:safeDiagnostic(item.diagnostic),
  })) : undefined;
}
function safeHistory(value) {
  return { ...pick(value,["kind","page","pageSize","total","totalPages"]), rows: (value.rows||[]).slice(0,100).map(row=>({
    ...pick(row,["id","runId","accountId","label","at","startedAt","batchId","batchStartedAt","detectionType","result","reason","durationMs","model","effort","trigger","action","message","questionCount"]),
    ...safeVisual(row), ...safeMetrics(row),
    ...(Array.isArray(row.questions)?{questions:row.questions.slice(0,23).map(q=>({...pick(q,["id","title","family","prompt","expected","actual","matcher","result","reason","durationMs","completed"]),...safeMetrics(q),diagnostic:safeDiagnostic(q.diagnostic),attempts:safeAttempts(q.attempts)}))}: {})
  })) };
}
function pick(value, fields) { return Object.fromEntries(fields.filter(key => value && Object.hasOwn(value, key)).map(key => [key, value[key]])); }
function safeGroups(value) {
  return {...pick(value,["available","error","revision"]),groups:(value.groups||[]).slice(0,100).map(row=>pick(row,["id","name","createdAt","count"])),
    assignments:Object.fromEntries(Object.entries(value.assignments||{}).filter(([id,groupId])=>/^[A-Za-z0-9_-]{1,180}$/.test(id)&&/^group_[a-f0-9-]{36}$/.test(groupId)).slice(0,5000))};
}
function safeVisual(row) {
  const v=row?.visual;
  return {...pick(row,["mode","animation","benchmark","bank","probeMs","tokens"]),
    ...(v?{visual:{...pick(v,["hasImage","animated","protocol","samples","manualVerdict","rescoreAt","rescoreCount","at","score","tokens","durationMs","reason","source","timeoutStage"]),
      parts:v.parts?.slice(0,4),findings:v.findings?.slice(0,12)}}:{})};
}
function safeInspection(ext) {
  if(!ext) return {};
  return {inspection:{...pick(ext,["version","scanId","nativePrompt","initialized","provider","needsReview","targets","scopeChanged"]),
    policy:pick(ext.policy,["mode","animation","vision","benchmark","threshold","isolate","restore","maxRetests","confirmMinutes","degradeThreshold","recoverThreshold","recoveryMinutes","questionTimeoutSeconds"]),
    judge:pick(ext.judge,["source","preset"]),benchmarks:ext.benchmarks?.slice(0,100)||[]}};
}
function safeQualityStatus(value) {
  return { ...safeInspection(value.inspection), ...pick(value, ["enabled", "running", "isolatedCount", "recoveredCount", "lastError", "lastCheckAt", "nextCheckAt", "queuedCount", "runningCount"]),
    settings: pick(value.settings, ["model", "effort", "intervalMinutes", "degradeThreshold", "recoverThreshold", "recoveryMinutes", "recoveryMaxMinutes", "confirmMinutes", "actionEnabled", "bankMode", "roundMode", "errorPolicy", "scheduleType", "dailyTime", "cron", "timezone", "questionTimeoutSeconds", "historyLimit", "questions", "concurrency", "scheduledMode", "scheduleGroupId"]),
    records: (Array.isArray(value.records) ? value.records : []).slice(0, 500).map(row => ({
      ...pick(row, ["accountId", "label", "phase", "reason", "message", "failStreak", "passStreak", "lastCheckedAt", "nextDueAt", "route", "isolationSupported", "checking", "checkStartedAt", "queued", "scheduled", "canCheck","skipReason","inspectionStatus"]),
      baseline: pick(row.baseline, ["passed", "total"]), recent: pick(row.recent, ["passed", "total"]),
      history: (Array.isArray(row.history) ? row.history : []).slice(-12).map(item => ({ ...pick(item, ["runId", "at", "startedAt", "batchId", "batchStartedAt", "detectionType", "family", "challengeId", "model", "effort", "result", "reason", "durationMs", "action", "questionCount", "trigger"]),
        ...safeVisual(item), ...safeMetrics(item) })),
    })) };
}

function safeAuthStatus(value) {
  return { enabled: value.enabled === true, running: value.running === true,
    settings: pick(value.settings, ["intervalSeconds","cooldownSeconds","maxAttempts","requestTimeoutSeconds","loginTimeoutSeconds"]),
    history: (value.history || []).slice(0,200).map(row=>pick(row,["id","accountId","jobId","at","action","attempts","nextRetryAt"])),
    intervalSeconds: Number(value.intervalSeconds) || 30, lastCheckAt: Number(value.lastCheckAt) || null, nextCheckAt: Number(value.nextCheckAt) || null,
    pendingCount: Number(value.pendingCount) || 0, waitingCount: Number(value.waitingCount) || 0, blockedCount: Number(value.blockedCount) || 0,
    importErrorCount: Number(value.importErrorCount) || 0, recoveredCount: Number(value.recoveredCount) || 0, checkedMembers: Number(value.checkedMembers) || 0,
    lastError: value.lastError ? "授权监控暂未完成，请检查 Cockpit 和登录助手连接" : null,
    records: (Array.isArray(value.records) ? value.records : []).slice(0, 500).map(row => pick(row, ["accountId", "email", "jobId", "phase", "stage", "stageLabel", "reason", "reasonLabel", "message", "action",
      "observedAt", "startedAt", "recoveredAt", "jobStatus", "jobStatusLabel", "jobUpdatedAt", "attempt", "importStatus", "importMessage", "canRetryImport", "attempts", "nextRetryAt", "canRetry"])) };
}

export function createCockpitPoolClient({ origin = process.env.COCKPIT_ASSISTANT_ORIGIN || "http://127.0.0.1:4401", fetchImpl = fetch } = {}) {
  const base = new URL(origin);
  if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)
    || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("Cockpit 助手地址必须是本机 HTTP 地址");
  let token = null, requestTimeoutMs = 25000;
  async function request(endpoint, body, retry = true) {
    try {
      if (!token) {
        const bootstrap = await fetchImpl(new URL("/api/bootstrap", base), { signal: AbortSignal.timeout(4000), redirect: "error" });
        if (!bootstrap.ok) throw new Error();
        token = (await bootstrap.json()).token;
        if (typeof token !== "string" || !token) throw new Error();
      }
      const response = await fetchImpl(new URL(endpoint, base), {
        method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(Math.max(body?.type==="testJudge"?40000:requestTimeoutMs, Number.isInteger(body?.settings?.requestTimeoutSeconds) && body.settings.requestTimeoutSeconds <= 300 ? (body.settings.requestTimeoutSeconds + 5) * 1000 : 0)),
        headers: { "content-type": "application/json", "x-assistant-token": token },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.status === 403 && retry) { token = null; return await request(endpoint, body, false); }
      const value = await response.json();
      if (endpoint==="/api/inspection") {
        if(!response.ok) throw Object.assign(new Error("后台状态已变化或裁判不可用，请刷新后检查本地 API 和配置"),{status:409,safe:true});
        if(body.type==="image") return {png:typeof value.png==="string" && value.png.length<4000000 && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(value.png)?value.png:null};
        if(body.type==="testJudge") return pick(value,["score","parts","findings","reason","durationMs","tokens","source"]);
      }
      if (!response.ok) throw Object.assign(new Error(response.status === 400 ? String(value.error || "设置无法保存").slice(0,240) : "Cockpit 助手请求未完成"), {status:response.status===400?400:503, safe:true});
      if (Number.isInteger(value.authMonitor?.settings?.requestTimeoutSeconds)) requestTimeoutMs = (value.authMonitor.settings.requestTimeoutSeconds + 5) * 1000;
      if (endpoint.includes("/history") || endpoint.includes("/clear-history")) return safeHistory(value);
      return { helperConnected: true, enabled: value.enabled === true, connected: value.connected === true,
        running: value.running === true, memberCount: Number(value.memberCount) || 0, pausedCount: Number(value.pausedCount) || 0,
        lastCheckAt: Number(value.lastCheckAt) || null, lastAdded: Number(value.lastAdded) || 0,
        lastError: value.lastError ? "Codex 池同步未完成，请确认 Cockpit Tools 已启动，或稍后点击立即同步" : null,
        ...(Array.isArray(value.accounts) ? { accounts: value.accounts.slice(0,500).map(row => ({...pick(row,["accountId","email","plan","expiresAt","member","paused","mode","jobId"]), quota: { ...pick(row.quota,["status","updatedAt"]), windows:(row.quota?.windows||[]).slice(0,2).map(w=>pick(w,["windowMinutes","remainingPercent","resetAt"])) }})) } : {}),
        ...(value.accountGroups ? {accountGroups:safeGroups(value.accountGroups)} : {}),
        ...(value.authMonitor ? { authMonitor: safeAuthStatus(value.authMonitor) } : {}),
        ...(Array.isArray(value.members) ? { members: value.members.slice(0, 500).map(row => pick(row, ["accountId", "sourceAccountId", "email", "mode", "paused", "jobId"])) } : {}),
        ...(value.qualityMonitor ? { qualityMonitor: safeQualityStatus(value.qualityMonitor) } : {}),
        ...(typeof value.selected === "number" ? { selected: value.selected, pooled: Number(value.pooled) || 0,
          pending: Number(value.pending) || 0, skipped: Number(value.skipped) || 0 } : {}) };
    } catch (error) {
      if (error.safe) throw error;
      throw Object.assign(new Error("Cockpit 自动登录助手暂时无法连接，请启动本机 Cockpit Tools 和自动登录助手后重试"), { status: 503 });
    }
  }
  return {
    async status() {
      try { return await request("/api/pool"); }
      catch (error) { return { helperConnected: false, connected: false, enabled: null, running: false, memberCount: null, lastError: error.message }; }
    },
    configure(enabled) {
      if (typeof enabled !== "boolean") throw Object.assign(new Error("自动入池设置必须为布尔值"), { status: 400 });
      return request("/api/pool", { enabled });
    },
    sync: () => request("/api/pool/sync", {}),
    details: () => request("/api/pool/details"),
    import: ids => request("/api/pool/import", { ids }),
    configureAuthMonitor: body => request("/api/pool/auth-monitor", typeof body === "boolean" ? {enabled:body} : body),
    retryAuth: accountId => request("/api/pool/auth-monitor/retry", {accountId}),
    inspection: body => request("/api/inspection",body,false),
    configureQualityMonitor: settings => request("/api/pool/quality-monitor", settings),
    configureGroups: body => request("/api/pool/groups",body),
    checkAllQuality: (scope={}) => request("/api/pool/quality-monitor/check-all", scope),
    qualityHistory: params => request("/api/pool/quality-monitor/history?" + new URLSearchParams(params)),
    clearQualityHistory: body => request("/api/pool/quality-monitor/clear-history", body),
    checkQuality: accountId => request("/api/pool/quality-monitor/check", { accountId }),
  };
}
