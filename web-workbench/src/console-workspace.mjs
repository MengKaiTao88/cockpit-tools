import {normalizeSmsPolicy} from "./sms-policy-settings.mjs";

export function taskCategory(job) {
  const smsActive = job.smsAutomationActive ?? Boolean(job.smsAutomation?.active);
  const autoMail = job.autoEmailOtp ?? Boolean(job.mailApiUrl);
  if (["completed", "failed", "canceled", "reauth_required", "resume_available"].includes(job.status)) return "history";
  if (job.browserAttention || ["password", "mfa_otp", "totp_setup_otp"].includes(job.status)
    || job.status === "email_otp" && (!autoMail || job.mailApiError)
    || ["phone", "phone_otp"].includes(job.status) && !smsActive) return "attention";
  return "running";
}

// Read-only data for the workbench. Prices retain their supplier currency.
export function workspaceSnapshot(jobs, history = {}, settings = {}) {
  const policy=normalizeSmsPolicy(settings);
  const fields = ["id", "email", "status", "prompt", "progress", "createdAt", "updatedAt", "completedAt",
    "lastOperationAt", "lastOperationType", "lastError", "canDownload", "attempt", "smsProviderId", "smsProviderName",
    "smsServiceLabel", "smsSelectionReason", "smsLastOutcome", "smsLastWait", "smsAutomationActive", "smsAutomationAttempts",
    "smsAutomationAcquired", "smsAutomationChecks", "smsReleaseStatus", "smsPendingCancellations",
    "smsFailedCancellations", "smsStatus", "smsError", "browserActive", "browserAttention", "autoEmailOtp",
    "verificationIssue", "canRetry", "canForceRelogin", "hasTotpKey", "accountSecurity",
    "loginSecurityPolicy", "loginSecurityPolicyEditable", "rotateOnFirstLogin"];
  const publicJobs = jobs.map(job => Object.fromEntries(fields.filter(key => Object.hasOwn(job, key)).map(key => [key, job[key]])));
  const channels = Object.values(history.successMemory?.channels || {}).filter(row =>
    row && /^[a-z][a-z0-9-]{0,31}$/.test(row.provider || "") && /^[A-Z]{2}$/.test(row.iso || "") &&
    Number.isFinite(row.price) && row.price > 0 && Number(row.consecutiveFailures || 0) < policy.memoryFailureLimit
  ).map(row => ({
    provider: row.provider, iso: row.iso, price: row.price, currency: "USD",
    successes: Math.max(0, Number(row.successes) || 0),
    consecutiveFailures: Math.max(0, Number(row.consecutiveFailures) || 0),
    lastSuccessAt: Number(row.lastSuccessAt) || null,
  })).sort((a, b) => (b.lastSuccessAt || 0) - (a.lastSuccessAt || 0));
  return { jobs: publicJobs, channels, updatedAt: new Date().toISOString(), policy };
}
