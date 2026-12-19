import assert from 'node:assert/strict';
import test from 'node:test';
import { attach } from './monitor.mjs';

const accountId = 'synthetic';
const member = { sourceAccountId: accountId, accountId, mode: 'codex', paused: false };
const art =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><circle cx="20" cy="35" r="10" fill="red"/></svg>';
function assistant(saved, bank) {
  let now = 1000000;
  const events = [],
    members = [{ ...member }];
  const auth = { state: { records: {} } };
  const monitor = {
    now: () => now,
    manualQueue: new Set(),
    activeChecks: new Map(),
    inScheduleScope: () => true,
    pool: { connected: true, members, allowsAutomaticMembership: () => true },
    adapter: {
      async inspect() {
        return {
          available: true,
          eligible: true,
          generation: 'g',
          principal: 'p',
          canRemove: true,
          policy: 'ok',
        };
      },
      async probe(id, settings, q) {
        events.push(q.builtin ? 'objective' : 'drawing');
        if (!q.builtin) return { kind: 'complete', answer: art };
        return monitor.outcome === 'timeout'
          ? { kind: 'error', reason: 'timeout' }
          : { kind: 'complete', answer: monitor.outcome || 'bad' };
      },
    },
    state: saved || {
      revision: 1,
      enabled: false,
      records: {
        [accountId]: {
          accountId,
          memberId: accountId,
          history: [],
          phase: 'active',
          sequence: 0,
          failStreak: 0,
          passStreak: 0,
          nextDueAt: now,
        },
      },
      settings: {
        model: 'demo',
        effort: 'high',
        bankMode: 'builtin',
        roundMode: 'all',
        questions: [],
        scheduleGroupId: 'all',
        intervalMinutes: 60,
        concurrency: 2,
        historyLimit: 10,
        scheduleType: 'interval',
        questionTimeoutSeconds: 45,
        actionEnabled: true,
        errorPolicy: 'record',
        degradeThreshold: 2,
        recoverThreshold: 2,
        confirmMinutes: 2,
        recoveryMinutes: 5,
      },
    },
    async save() {
      saved = structuredClone(this.state);
    },
    async configure({ settings, enabled }) {
      Object.assign(this.state.settings, settings);
      this.state.enabled = enabled;
      this.state.revision++;
      await this.save();
    },
    async isolate(row) {
      events.push('isolate');
      row.owned = true;
      row.phase = 'isolated';
      row.policy = 'ok';
      members.length = 0;
      await this.save();
    },
    async restore(row) {
      events.push('restore');
      row.owned = false;
      row.phase = 'active';
      members.push({ ...member });
      await this.save();
    },
    async runAccount() {
      throw Error('unexpected legacy check');
    },
    async checkNow(id) {
      return this.runAccount(this.state.records[id], new AbortController().signal, true);
    },
    tick() {},
  };
  const api = attach({
    bank,
    monitor,
    auth,
    provider: {
      label: 'mock / vision',
      identity: 'mock',
      async score({ round }) {
        events.push('score');
        return { round, subject: 1, bicycle: 0, posture: 0, integrity: 1, findings: ['wheel_missing'] };
      },
    },
    makeChallenge: () => ({}),
    gradeChallenge: (_, o) =>
      o.reason
        ? { reason: o.reason, result: 'ungraded' }
        : o.answer === 'ok'
          ? { result: 'passed', reason: 'correct' }
          : { result: 'failed', reason: 'wrong_answer' },
    nextScheduledAt: (_, time) => time + 3600000,
  });
  const edit = {
    mode: 'both',
    vision: true,
    threshold: 6,
    maxRetests: 2,
    isolate: false,
    restore: false,
    confirmMinutes: 2,
    recoverThreshold: 2,
    degradeThreshold: 2,
    recoveryMinutes: 5,
    questionTimeoutSeconds: 45,
  };
  const save = (changes = {}, plan, bankMode = 'builtin') =>
    api.command({
      type: 'configure',
      plan,
      confirmed: true,
      version: api.status().version,
      enabled: true,
      policy: { ...edit, ...changes },
      settings: { model: 'demo', effort: 'high', intervalMinutes: 60, concurrency: 2, bankMode },
    });
  const tick = async () => {
    const row = monitor.state.records[accountId];
    if (row.nextDueAt <= now && monitor.state.enabled)
      await monitor.runAccount(row, new AbortController().signal, false);
  };
  return {
    api,
    save,
    tick,
    monitor,
    auth,
    events,
    members,
    snapshot: () => saved,
    row: monitor.state.records[accountId],
    advance: (minutes) => {
      now += minutes * 60000;
    },
  };
}

test('count all probe usage once, with no judge or invented missing counts', async () => {
  const h = assistant();
  await h.save({ vision: false });
  const probe = h.monitor.adapter.probe;
  h.monitor.adapter.probe = async (...args) => ({
    ...await probe(...args), usage: { input_tokens: 11, output_tokens: 3, reasoning_output_tokens: 2 },
  });
  await h.tick();
  assert.equal(h.row.history[0].tokens, 56);
  assert.equal(h.row.history[0].visual.tokens, undefined);
  assert.equal(h.row.history[0].visual.reason, 'vision_off');
  h.monitor.adapter.probe = probe;
  h.advance(60);
  await h.tick();
  assert.equal(h.row.history[1].tokens, undefined);
});

test('configured schedule binds one new image to each independent attempt, concurrent clicks coalesce', async () => {
  const h = assistant();
  await assert.rejects(h.api.command({ type: 'configure', confirmed: false }));
  assert.deepEqual(h.events, []);
  await h.save();
  const version = h.api.status().version;
  await Promise.allSettled([h.tick(), h.api.command({ type: 'check', accountId, version, confirmed: true })]);
  assert.deepEqual(h.events, ['objective', 'objective', 'objective', 'drawing', 'score']);
  assert.equal(h.row.history[0].visual.score, 2);
  assert.match(await h.api.image(accountId, h.row.history[0].runId), /^iVBOR/);
  assert.equal(h.row.failStreak, 1);
  assert.equal(h.row.nextDueAt, 1120000);
  await h.tick();
  assert.equal(h.row.history.length, 1);
  h.advance(2);
  await h.tick();
  assert.equal(h.row.history.length, 2);
  assert.equal(h.row.history[1].parent, h.row.history[0].runId);
  assert.notEqual(h.row.history[1].runId, h.row.history[0].runId);
  assert.equal(h.row.inspection.status, 'suggested');
  assert.ok(!h.events.includes('isolate'));
});

test('timeouts and a changed policy do not count; restart preserves the retry and owned recovery', async () => {
  let h = assistant();
  await h.save({ mode: 'objective', vision: false, isolate: true, restore: true });
  await h.tick();
  const first = h.row.lastRunId;
  h = assistant(h.snapshot());
  h.advance(2);
  h.monitor.outcome = 'timeout';
  await h.tick();
  assert.equal(h.row.failStreak, 1);
  assert.equal(h.events.includes('isolate'), false);
  h.advance(2);
  h.monitor.outcome = 'bad';
  await h.tick();
  assert.equal(h.row.history.at(-1).parent, first);
  assert.equal(h.events.filter((e) => e === 'isolate').length, 1);
  assert.equal(h.row.phase, 'isolated');
  h.monitor.outcome = 'ok';
  h.advance(5);
  await h.tick();
  assert.equal(h.row.phase, 'confirming');
  assert.equal(h.events.includes('restore'), false);
  h.auth.state.records.synthetic = { phase: 'waiting' };
  h.advance(5);
  await h.tick();
  assert.equal(h.events.includes('restore'), false);
  h.auth.state.records.synthetic.phase = 'recovered';
  await h.tick();
  assert.equal(h.events.filter((e) => e === 'restore').length, 1);
  assert.equal(h.row.phase, 'active');
  h.monitor.state.settings.model = 'changed';
  assert.equal(h.api.status().needsReview, true);
  const count = h.events.length;
  h.advance(65);
  await h.tick();
  assert.equal(h.events.length, count);
});

test('interruption, duplicate manual requests, manual removal and changed identity cannot replay actions', async () => {
  const h = assistant();
  await h.save({ mode: 'objective', vision: false, isolate: true });
  const check = {
    type: 'check',
    accountId,
    previous: null,
    version: h.api.status().version,
    confirmed: true,
  };
  await h.api.command(check);
  await assert.rejects(h.api.command(check));
  h.members[0].paused = true;
  h.advance(2);
  await h.tick();
  assert.equal(h.events.includes('isolate'), false);
  const saved = h.snapshot();
  saved.records.synthetic.inspection.pending = 'interrupted';
  const restored = assistant(saved);
  restored.advance(60);
  await restored.tick();
  assert.deepEqual(restored.events, []);
  assert.equal(restored.row.inspection.status, 'review');
});

test('conflicting evidence or visual-only failure cannot isolate, even after repeated low scores', async () => {
  const h = assistant();
  await h.save({ isolate: true });
  h.monitor.outcome = 'ok';
  for (let i = 0; i < 3; i++) {
    await h.tick();
    h.advance(2);
  }
  assert.equal(h.row.failStreak, 0);
  assert.equal(h.row.inspection.status, 'review');
  assert.ok(!h.events.includes('isolate'));
  await assert.rejects(h.save({ mode: 'drawing', isolate: true }));
});

test('drawing-only low scores reach review threshold without touching membership', async () => {
  const h = assistant();
  await h.save({ mode: 'drawing' });
  await h.tick();
  assert.equal(h.row.inspection.status, 'retest');
  h.advance(2);
  await h.tick();
  assert.equal(h.row.failStreak, 2);
  assert.equal(h.row.inspection.status, 'review');
  assert.deepEqual(h.events, ['drawing', 'score', 'drawing', 'score']);
});

test('counts new members, honors protections and keeps the current baseline across a settings reload', async () => {
  const h = assistant();
  h.members.push(
    { ...member, sourceAccountId: 'new' },
    { ...member, sourceAccountId: 'paused', paused: true },
  );
  assert.equal(h.api.status().targets, 2);
  await h.save();
  h.monitor.state.settings = Object.fromEntries(Object.entries(h.monitor.state.settings).reverse());
  assert.equal(h.api.status().needsReview, false);
  await h.tick();
  assert.ok(!JSON.stringify(h.snapshot()).includes('iVBOR'));
  assert.equal(await h.api.image('new', h.row.lastRunId), null);
  assert.equal(h.api.status().policy.vision, true);
});

test('the batch explains skipped members without changing membership or running a probe', async () => {
  const h = assistant();
  await h.save();
  const reason = () => h.api.project({
    qualityMonitor: { records: [{ accountId }] }, authMonitor: { records: [] },
  }).qualityMonitor.records[0].skipReason;
  h.auth.state.records[accountId] = { phase: 'waiting' };
  assert.equal(reason(), 'authorization');
  delete h.auth.state.records[accountId];
  h.monitor.pool.allowsAutomaticMembership = () => false;
  assert.equal(reason(), 'protected');
  assert.deepEqual(h.events, []);
});

test('changed membership during a model call cannot supply evidence or cause a pool write', async () => {
  const h = assistant();
  await h.save({ mode: 'objective', vision: false, isolate: true });
  await h.tick();
  h.advance(2);
  const original = h.monitor.adapter.probe;
  h.monitor.adapter.probe = (...args) => {
    h.members[0].paused = true;
    return original(...args);
  };
  await h.tick();
  assert.ok(!h.events.includes('isolate'));
  assert.equal(h.row.history.at(-1).reason, 'stale_result');
});

test('an interrupted probe is reconciled without replay and new members wait for consent', async () => {
  const h = assistant();
  await h.save();
  await h.tick();
  const state = h.snapshot();
  state.records.synthetic.inspection.pending = state.records.synthetic.lastRunId;
  const again = assistant(state);
  assert.equal(again.row.inspection.status, 'review');
  again.advance(120);
  await again.tick();
  assert.deepEqual(again.events, []);
  again.members.push({ ...member, sourceAccountId: 'unapproved' });
  assert.ok(again.api.status().scopeChanged);
});

test('an extended recovery period discards old passes and requires new full observations', async () => {
  const h = assistant();
  const policy = { mode: 'objective', vision: false, isolate: true, restore: true };
  await h.save(policy);
  await h.tick();
  h.advance(2);
  await h.tick();
  h.monitor.outcome = 'ok';
  h.advance(5);
  await h.tick();
  assert.equal(h.row.passStreak, 1);
  await h.save({ ...policy, recoveryMinutes: 20 });
  h.advance(5);
  await h.tick();
  assert.equal(h.row.passStreak, 0);
  assert.ok(!h.events.includes('restore'));
  h.advance(15);
  await h.tick();
  assert.equal(h.row.passStreak, 1);
  h.advance(20);
  await h.tick();
  assert.equal(h.events.filter((e) => e === 'restore').length, 1);
});

test('review rechecks actual membership and never replays an interrupted write', async () => {
  const h = assistant();
  await h.save();
  await h.tick();
  const saved = h.snapshot();
  saved.records.synthetic.inspection.pending = 'isolate';
  const next = assistant(saved);
  next.monitor.pool.command = async () => next.members;
  const request = {
    type: 'reconcile',
    confirmed: true,
    version: next.api.status().version,
    accountId: 'synthetic',
    previous: next.row.lastRunId,
  };
  await next.api.command(request);
  assert.equal(next.row.phase, 'active');
  assert.deepEqual(next.events, []);
  await assert.rejects(next.api.command(request));
});

test('official bank enforces availability, exact prompt, graded count and no reference leak', async () => {
  const opts = { mode: 'objective', vision: false, benchmark: 'simple1' };
  const old = assistant();
  await assert.rejects(old.save(opts));
  const bank = {
    version: 'demo-bank-v1',
    ids: ['simple1'],
    plan: (id) => [{ id, prompt: 'demo prompt' }],
    grade: (_q, r) =>
      r.answer === 'demo answer'
        ? { result: 'passed', reason: 'correct' }
        : { result: 'failed', reason: 'wrong_answer' },
  };
  const h = assistant(undefined, bank);
  await assert.rejects(h.save({ ...opts, benchmark: 'unknown' }));
  await assert.rejects(h.save({ ...opts, isolate: true }));
  await h.save(opts);
  const seen = [];
  h.monitor.adapter.probe = async (_id, _settings, q) => {
    seen.push(q.prompt);
    return { kind: 'complete', answer: 'demo answer' };
  };
  await h.tick();
  assert.deepEqual(seen, ['demo prompt']);
  assert.equal(h.row.history[0].passedCount, 1);
  assert.equal(h.row.history[0].plannedCount, 1);
  assert.doesNotMatch(JSON.stringify(h.row.history), /demo answer|demo prompt/);
  assert.equal(h.api.status().policy.benchmark, 'simple1');
  assert.equal(h.row.history[0].bankVersion, bank.version);
  assert.equal(h.row.history[0].questions[0].benchmark, 'simple1');
  assert.match(h.row.history[0].questions[0].questionRef, /^[a-f0-9]{64}$/);
  bank.version = 'demo-bank-v2';
  assert.equal(h.api.status().needsReview, true);
});

test('plan preview does not activate a schedule, changed scope and stale previews fail closed', async () => {
  const h = assistant();
  const policy = { mode: 'objective', vision: false };
  const plan = {
    scheduleType: 'daily',
    dailyTime: '09:20',
    cron: '0 1 * * *',
    scheduleGroupId: 'all',
    questions: [
      {
        id: 'demo',
        enabled: true,
        title: 'Demo',
        prompt: 'Synthetic',
        answer: 'OK',
        matcher: 'exact',
        caseSensitive: true,
      },
    ],
  };
  const preview = await h.api.command({
    type: 'previewPlan',
    confirmed: true,
    version: h.api.status().version,
    plan,
  });
  assert.equal(preview.targets, 1);
  assert.equal(preview.next, 4600000);
  assert.equal(h.monitor.state.enabled, false);
  await assert.rejects(h.save(policy, { ...plan, targets: 0 }));
  for (const action of ['isolate', 'restore']) {
    await assert.rejects(h.save({ ...policy, [action]: true }, { ...plan, targets: 1 }, 'custom'));
  }
  await h.save(policy, { ...plan, targets: 1 }, 'custom');
  assert.equal(h.monitor.state.settings.dailyTime, '09:20');
  assert.equal(h.api.status().plan.questions[0].id, 'demo');
  assert.doesNotMatch(JSON.stringify(h.api.status()), /Synthetic/);
  await assert.rejects(h.save(policy, { ...plan, targets: 1, scheduleGroupId: 'bogus' }));
});

test('legacy single-question actions wait for a policy review', async () => {
  const h = assistant();
  Object.assign(h.monitor.state.settings, {
    bankMode: 'custom',
    actionEnabled: true,
    questions: [{ enabled: true }],
  });
  h.monitor.state.enabled = true;
  assert.equal(h.api.status().needsReview, true);
  await h.tick();
  assert.equal(h.row.history.length, 0);
});
