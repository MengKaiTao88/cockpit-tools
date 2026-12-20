import React, { useEffect, useState } from "react";
import { verificationIssue } from "../../src/login-diagnostics.mjs";

export function useVerificationDiagnostics(token, jobs, attentionJobs) {
  const [diagnostics, setDiagnostics] = useState({});
  const candidates = [...new Map([...jobs, ...attentionJobs].map((job) => [job.id, job])).values()]
    .filter((job) => ["password", "email_otp", "mfa_otp"].includes(job.status) && job.verificationIssue === undefined);
  const key = JSON.stringify(candidates.map((job) => [job.id, job.status, job.hasTotpKey, job.attempt, job.lastOperationAt]));
  useEffect(() => {
    if (!token || !candidates.length) { setDiagnostics({}); return; }
    const controller = new AbortController();
    let timer;
    async function poll() {
      const next = {};
      await Promise.all(candidates.map(async (job) => {
        try {
          const response = await fetch("/api/jobs/" + job.id + "/logs", {
            headers: { "x-console-token": token }, signal: controller.signal,
          });
          if (!response.ok) return;
          const data = await response.json();
          next[job.id] = {
            status: job.status, attempt: job.attempt, lastOperationAt: job.lastOperationAt,
            issue: verificationIssue(job, data.logs),
          };
        } catch {}
      }));
      if (!controller.signal.aborted) {
        setDiagnostics(next);
        timer = setTimeout(poll, 2500);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, key]);
  function decorate(job) {
    const local = diagnostics[job.id];
    const issue = job.verificationIssue !== undefined ? job.verificationIssue
      : local?.status === job.status && local?.attempt === job.attempt && local?.lastOperationAt === job.lastOperationAt ? local.issue : verificationIssue(job, "");
    return issue ? { ...job, verificationIssue: issue, prompt: issue.message } : job;
  }
  return { displayedJobs: jobs.map(decorate), displayedAttention: attentionJobs.map(decorate) };
}

export default function VerificationNotice({ issue }) {
  if (!issue) return null;
  const official = [issue.code, issue.httpStatus ? "HTTP " + issue.httpStatus : ""].filter(Boolean).join(" · ");
  return <div className="verification-notice" role="status">
    {official && <span className="verification-code">官方返回　{official}</span>}
    <span>{issue.detail}</span>
    <strong>{issue.action}</strong>
  </div>;
}
