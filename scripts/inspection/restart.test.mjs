import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { attach } from './monitor.mjs';
import { backup } from './entry.mjs';

const phase = process.argv[2];
if (!phase) {
  test('fresh processes read evidence, planned retry, manual pause and interrupted operation, backup restores', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'inspection-restart-'));
    try {
      for (const step of ['first', 'second', 'third'])
        execFileSync(process.execPath, [fileURLToPath(import.meta.url), step, dir], {
          windowsHide: true,
          timeout: 15000,
        });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
} else {
  const root = process.argv[3];
  const file = join(root, 'quality-monitor.json');
  const accountId = 'sample';
  const row = {
    accountId,
    memberId: accountId,
    phase: 'active',
    sequence: 0,
    failStreak: 0,
    passStreak: 0,
    history: [],
    nextDueAt: 90000,
  };
  const settings = {
    model: 'mock',
    effort: 'low',
    intervalMinutes: 5,
    bankMode: 'builtin',
    questions: [],
    roundMode: 'all',
    degradeThreshold: 2,
    recoverThreshold: 2,
    confirmMinutes: 1,
    recoveryMinutes: 5,
    historyLimit: 10,
    questionTimeoutSeconds: 45,
  };
  const authFile = join(root, 'auth-monitor.json');
  if (phase === 'first') {
    await writeFile(
      file,
      JSON.stringify({
        revision: 2,
        enabled: false,
        settings,
        records: {
          sample: row,
          paused: { phase: 'manual_pause' },
          held: { owned: true, phase: 'isolated', inspection: { owner: 'isolated-round' } },
        },
      }),
    );
    await writeFile(authFile, JSON.stringify({ records: { pending: { jobId: 'task', phase: 'waiting' } } }));
  }
  await backup(root);
  const state = JSON.parse(await readFile(file, 'utf8'));
  const auth = { state: JSON.parse(await readFile(authFile, 'utf8')) };
  const events = [];
  const monitor = {
    state,
    manualQueue: new Set(),
    activeChecks: new Map(),
    now: () => 100000,
    inScheduleScope: () => true,
    pool: { connected: true, members: [{ accountId, sourceAccountId: accountId, mode: 'codex' }] },
    adapter: {
      async inspect() {
        return { available: true, eligible: true, policy: 'demo', generation: 'stable' };
      },
      async probe() {
        events.push('probe');
        return {
          kind: 'complete',
          answer: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="8" height="6"/></svg>',
        };
      },
    },
    async save() {
      await writeFile(file, JSON.stringify(state));
    },
    async configure(body) {
      Object.assign(state.settings, body.settings);
      state.revision++;
      state.enabled = body.enabled;
      await this.save();
    },
    async runAccount() {
      throw Error('old scheduler');
    },
    async isolate() {
      events.push('isolate');
    },
  };
  const api = attach({
    stateRoot: root,
    monitor,
    auth,
    nextScheduledAt: () => 400000,
    provider: {
      identity: 'demo',
      label: 'mock / test',
      score: async ({ round }) => ({
        round,
        subject: 0,
        bicycle: 0,
        posture: 0,
        integrity: 1,
        findings: ['subject_unclear'],
      }),
    },
  });
  const sample = state.records.sample;
  if (phase === 'first') {
    const current = api.status();
    await api.command({
      type: 'configure',
      confirmed: true,
      version: current.version,
      enabled: true,
      settings: { model: 'mock' },
      policy: { ...current.policy, mode: 'drawing', vision: true },
    });
    await monitor.runAccount(sample, new AbortController().signal, false);
    assert.deepEqual(events, ['probe']);
  } else {
    assert.equal(api.status().needsReview, false);
    assert.equal(api.status().policy.mode, 'drawing');
    assert.equal(sample.nextDueAt, 160000);
    assert.equal(sample.inspection.retry, sample.lastRunId);
    assert.equal(sample.history[0].visual.score, 1);
    assert.match(await api.image(accountId, sample.lastRunId), /^iVBOR/);
    assert.equal(state.records.held.inspection.owner, 'isolated-round');
    assert.equal(state.records.paused.phase, 'manual_pause');
    assert.equal(auth.state.records.pending.jobId, 'task');
    if (phase === 'second') {
      sample.inspection.pending = 'isolate';
      await monitor.save();
    } else {
      await monitor.runAccount(sample, new AbortController().signal, false);
      assert.equal(sample.inspection.status, 'review');
      assert.deepEqual(events, []);
      await writeFile(file, await readFile(file + '.before-inspection'));
      const original = JSON.parse(await readFile(file, 'utf8'));
      assert.equal(original.enabled, false);
      assert.equal(original.revision, 2);
      assert.equal(original.records.paused.phase, 'manual_pause');
    }
  }
}
