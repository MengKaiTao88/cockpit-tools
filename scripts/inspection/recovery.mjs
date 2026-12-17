import { createHash } from 'node:crypto';

const denied = { ticket: null, canAuthorize: false, linked: null };
const authReasons = new Set(
  (
    'upstream_unauthorized refresh_token_expired refresh_token_reused refresh_token_revoked ' +
    'token_expired token_revoked token_invalidated invalid_token invalid_grant authentication_error login_required reauthentication_required'
  ).split(' '),
);

// The host verifies the imported identity. Never fetch an export here, dispatch
// a new login, clear a cooldown or change membership.
export function recovery(host) {
  const { monitor, auth, bridge } = host;
  const pool = monitor.pool;
  const claimed = (id) => (auth.state.records[id]?.inspectionClaim || 0) > Date.now();
  if (auth.tick) {
    const tick = auth.tick.bind(auth);
    auth.tick = (context, ...options) =>
      tick({ ...context, members: context.members.filter((m) => !claimed(m.sourceAccountId)) }, ...options);
  }
  function actions(id, verify = false, jobs = host.jobs?.() || []) {
    const record = auth.state.records[id];
    if (!record || !authReasons.has(record.reason) || !host.ready?.()) return denied;
    const account = auth.accounts.find((a) => a.id === id);
    const email = account?.email?.toLowerCase();
    if (!email || auth.accounts.filter((a) => a.email?.toLowerCase() === email).length !== 1) return denied;
    const matches = jobs.filter((j) => j.email?.toLowerCase() === email);
    const recent = matches.filter(
      (j) =>
        !['completed', 'failed', 'canceled'].includes(j.status) ||
        !(Date.parse(j.completedAt || j.updatedAt) <= record.timestamp),
    );
    const linked = matches.filter((j) => record.jobId && j.id === record.jobId);
    if (record.jobId && linked.length !== 1) return denied;
    const job = linked[0] || (recent.length === 1 ? recent[0] : null);
    if (!job && recent.length) return denied;
    if (claimed(id)) return denied;
    const view = { ...denied, linked: job?.id || null };
    const members = pool.members.filter((m) => m.sourceAccountId === id);
    if (
      !pool.connected ||
      members.length !== 1 ||
      members[0].paused ||
      members[0].mode !== 'codex' ||
      !pool.allowsAutomaticMembership(id) ||
      monitor.activeChecks.has(id) ||
      monitor.manualQueue?.has(id) ||
      monitor.state.records[id]?.inspection?.pending ||
      auth.pending
    )
      return view;
    if (!job && record.phase === 'unmanaged') return { ...view, canAuthorize: true };
    if (
      !job ||
      recent.length !== 1 ||
      recent[0] !== job ||
      record.phase !== 'syncing' ||
      job.status !== 'completed' ||
      record.jobId !== job.id ||
      !(Date.parse(job.completedAt) > record.timestamp) ||
      !job.canDownload ||
      !bridge.state.enabled ||
      !pool.enabled ||
      bridge.pending ||
      !pool.allowsAutomaticImport(id, email)
    )
      return view;
    const transfer = bridge.status(job.id);
    if (transfer?.status !== 'error' || !transfer.updatedAt || (transfer.accountId && transfer.accountId !== id))
      return view;
    const ticket = createHash('sha256')
      .update(JSON.stringify([id, record.timestamp, job.id, job.completedAt, transfer.updatedAt]))
      .digest('hex');
    return { ...view, ticket: !verify && record.inspectionRetry === ticket ? null : ticket };
  }
  async function retry(id, ticket) {
    const current = actions(id);
    if (!ticket || current.ticket !== ticket) throw Error('changed');
    const record = auth.state.records[id];
    record.inspectionRetry = ticket;
    try {
      await auth.save?.();
      if (actions(id, true).ticket !== ticket) throw Error('changed');
      await bridge.retry(current.linked);
    } catch {
      throw Error('review');
    }
  }
  async function claim(id) {
    if (!actions(id).canAuthorize) throw Error('changed');
    const latest = await host.currentJobs();
    if (!actions(id, false, latest).canAuthorize) throw Error('changed');
    const record = auth.state.records[id];
    record.inspectionClaim = Date.now() + 5 * 60 * 1000;
    await auth.save?.();
  }
  return { actions, retry, claim };
}
