import test from 'node:test';
import assert from 'node:assert/strict';
import { recovery } from './recovery.mjs';

function setup() {
  const account = { id: 'mock', email: 'user@example.invalid' };
  const job = {
    email: account.email,
    id: 'test',
    status: 'completed',
    canDownload: true,
    completedAt: new Date(2000).toISOString(),
  };
  const record = { timestamp: 1000, phase: 'syncing', jobId: 'test', reason: 'invalid_grant' };
  const host = {
    auth: { state: { records: { mock: record } }, accounts: [account] },
    jobs: () => [job],
    ready: () => true,
    monitor: {
      state: { records: {} },
      activeChecks: new Map(),
      pool: {
        members: [{ sourceAccountId: 'mock', mode: 'codex' }],
        enabled: true,
        connected: true,
        allowsAutomaticImport: () => true,
        allowsAutomaticMembership: () => true,
      },
    },
    bridge: {
      state: { enabled: true },
      status: () => ({ status: 'error', updatedAt: 3000 }),
      async retry(id) {
        calls.push(id);
      },
    },
  };
  const calls = [];
  return { host, calls, job, record, api: recovery(host) };
}
test('manual status refresh preserves host options while excluding reserved members', async () => {
  const { host, record } = setup();
  const options = { force: true };
  let received;
  host.auth.tick = async (context, flags) => { received = { context, flags }; };
  record.inspectionClaim = Date.now() + 60000;
  recovery(host);
  await host.auth.tick({ members: [{ sourceAccountId: 'mock' }, { sourceAccountId: 'other' }] }, options);
  assert.deepEqual(received.context.members, [{ sourceAccountId: 'other' }]);
  assert.equal(received.flags, options);
});
test('one confirmed import ticket clears exactly one failed transfer and never starts login', async () => {
  const { api, calls } = setup();
  const token = api.actions('mock').ticket;
  assert.ok(token);
  await Promise.allSettled([api.retry('mock', token), api.retry('mock', token)]);
  assert.deepEqual(calls, ['test']);
  assert.equal(api.actions('mock').ticket, null);
});
test('changed, paused, ambiguous, stale, protected or offline imports stop before a write', async () => {
  for (const change of [
    (s) => (s.job.completedAt = new Date(999).toISOString()),
    (s) => (s.host.jobs = () => [s.job, s.job]),
    (s) => (s.host.monitor.pool.members[0].paused = true),
    (s) => (s.host.monitor.pool.connected = false),
    (s) => (s.host.monitor.pool.allowsAutomaticMembership = () => false),
    (s) => (s.record.phase = 'cooldown'),
    (s) => s.host.monitor.activeChecks.set('mock', {}),
    (s) => (s.host.bridge.pending = true),
    (s) => (s.host.bridge.status = () => ({ status: 'imported' })),
    (s) => (s.job.status = 'canceled'),
    (s) => (s.host.ready = () => false),
  ]) {
    const s = setup();
    const previous = s.api.actions('mock').ticket;
    change(s);
    await assert.rejects(s.api.retry('mock', previous));
    assert.equal(s.calls.length, 0);
  }
});

test('historical jobs do not hide native authorization, and a fresh claim prevents two dialogs', async () => {
  const s = setup();
  s.record.phase = 'unmanaged';
  s.record.jobId = null;
  s.job.completedAt = new Date(500).toISOString();
  s.host.currentJobs = async () => s.host.jobs();
  assert.equal(s.api.actions('mock').canAuthorize, true);
  await s.api.claim('mock');
  await assert.rejects(s.api.claim('mock'));
  s.record.inspectionClaim = 0;
  s.host.currentJobs = async () => [{ ...s.job, status: 'working' }];
  await assert.rejects(s.api.claim('mock'));
});
