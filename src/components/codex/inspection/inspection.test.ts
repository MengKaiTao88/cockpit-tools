import assert from 'node:assert/strict';
import test from 'node:test';
import {
  conclusion,
  phaseLabel,
  watch,
  withInspectionTabs,
  cardHistory,
  verdict,
  roundVerdict,
  checkTargets,
  type Round,
  type Pool,
} from './inspection.ts';

const failure: Round = {
  result: 'failed',
  reason: 'wrong_answer',
  at: 100,
  plannedCount: 3,
  completedCount: 3,
  passedCount: 2,
  model: 'example',
  effort: 'high',
};

test('only complete, explicitly graded results are observations', () => {
  assert.match(conclusion(failure), /答错/);
  assert.match(conclusion({ ...failure, result: 'passed', reason: 'correct', passedCount: 3 }), /通过/);
  for (const [reason, expected] of Object.entries({
    timeout: /超时/,
    network_error: /网络/,
    quota: /额度/,
    auth_required: /授权/,
    request_failed: /请求异常/,
    matcher_error: /评分/,
    invalid_answer: /未判分/,
    new_error: /未判分/,
  })) {
    const summary = conclusion({ ...failure, reason });
    assert.match(summary, expected);
    assert.doesNotMatch(summary, /答错|低分|通过/);
  }
  assert.match(conclusion({ ...failure, completedCount: 2 }), /未判分/);
  assert.match(conclusion({ ...failure, plannedCount: 0, completedCount: 0 }), /未判分/);
  assert.match(phaseLabel('active', 1, failure), /初次异常/);
  assert.match(phaseLabel('active', 2, failure), /待复测/);
  assert.equal(phaseLabel('manual_pause', 1, failure), '已手动暂停');
  assert.equal(phaseLabel('isolated', 0), '已隔离');
  assert.equal(phaseLabel('confirming', 0), '恢复观察');
});

test('closing stops the view and ignores a late response, reopening issues only reads', async () => {
  const seen: unknown[] = [];
  let resolve!: (value: number) => void;
  const stop = watch(
    () =>
      new Promise<number>((done) => {
        resolve = done;
      }),
    (v) => seen.push(v),
    () => assert.fail(),
  );
  stop();
  resolve(10);
  await new Promise<void>((done) => setImmediate(done));
  assert.equal(seen.length, 0);
  const close = watch(
    async () => 20,
    (v) => seen.push(v),
    () => assert.fail(),
  );
  await new Promise<void>((done) => setImmediate(done));
  close();
  assert.deepEqual(seen, [20]);
});

test('Codex keeps its official order and adds the three pages right after the visible quota tab', () => {
  const saved = [
    'overview',
    'providers',
    'wakeup',
    'sessions',
    'quota-history',
    'proxy',
    'top-layout',
  ] as const;
  assert.deepEqual(withInspectionTabs([...saved], { proxy: 'more', 'top-layout': 'more' }), [
    'overview',
    'providers',
    'wakeup',
    'sessions',
    'quota-history',
    'quality',
    'auth',
    'jobs',
    'proxy',
    'top-layout',
  ]);
  assert.deepEqual(withInspectionTabs(['overview', 'quota-history'], { 'quota-history': 'more' }), [
    'overview',
    'quality',
    'auth',
    'jobs',
    'quota-history',
  ]);
});

test('cards compare only known rounds for the same rubric and never count a timeout as a low score', () => {
  const run = (id: string, score: number, rubric = 'v1'): Round => ({
    ...failure,
    runId: id,
    basis: 'same',
    mode: 'both',
    visual: {
      score,
      rubric,
      reason: 'scored',
      source: 'test',
      at: 100,
      hasImage: true,
    },
  });
  const row: Pool['quality']['records'][number] = {
    id: 'sample',
    phase: 'active',
    reason: 'wrong_answer',
    lastRunId: 'C',
    lastCheckedAt: 100,
    nextDueAt: null,
    failStreak: 1,
    checking: false,
    queued: false,
    scheduled: false,
    history: [run('A', 7), run('B', 9, 'v0'), run('C', 0)],
  };
  assert.deepEqual(
    cardHistory(row).map((r) => r?.runId),
    ['C', 'A'],
  );
  assert.equal(verdict(row, 6), 'low');
  assert.equal(verdict({ ...row, checking: true }, 6), 'testing');
  assert.equal(verdict({ ...row, lastRunId: 'D' }, 6), 'missing');
  assert.equal(cardHistory({ ...row, lastRunId: 'D' })[0], undefined);
  assert.equal(verdict({ ...row, history: [{ ...failure, runId: 'C', reason: 'timeout' }] }, 6), 'failed');
  assert.equal(
    verdict({ ...row, history: [{ ...run('C', 9), result: 'passed', reason: 'correct', passedCount: 3 }] }, 6),
    'normal',
  );
});

test('an explicit manual check only offers eligible members with known positive quota and no check in flight', () => {
  const row: Pool['quality']['records'][number] = {
    id: 'A',
    phase: 'active',
    reason: 'unknown',
    lastCheckedAt: null,
    nextDueAt: null,
    canCheck: true,
    checking: false,
    queued: false,
    history: [],
    scheduled: false,
    failStreak: 0,
  };
  const quota = new Map([
    ['A', true],
    ['B', false],
    ['C', true],
    ['D', true],
    ['E', true],
  ]);
  const rows = [
    row,
    { ...row, id: 'B' },
    { ...row, id: 'C', queued: true },
    { ...row, id: 'D', canCheck: false },
    { ...row, id: 'E', checking: true },
    { ...row, id: 'F' },
  ];
  assert.deepEqual(
    checkTargets(rows, quota).map((r) => r.id),
    ['A'],
  );
  assert.deepEqual(checkTargets([row, row], quota), []);
});

test('combined inspections need both grading channels, and objective verdicts follow the helper grading rule', () => {
  const pass: Round = { ...failure, mode: 'both', reason: 'correct', result: 'passed', passedCount: 3 };
  const visual = { reason: 'scored', score: 8, source: 'test', hasImage: true, rubric: 'v1', at: 100 };
  assert.equal(roundVerdict(pass, 6), 'failed');
  assert.equal(
    roundVerdict({ ...pass, visual: { ...visual, score: undefined, reason: 'vision_off' } }, 6),
    'failed',
  );
  assert.equal(
    roundVerdict(
      { ...failure, mode: 'both', visual: { ...visual, score: undefined, reason: 'network_error' } },
      6,
    ),
    'failed',
  );
  assert.equal(roundVerdict({ ...pass, visual: { ...visual, score: NaN } }, 6), 'failed');
  assert.equal(roundVerdict({ ...pass, visual: { ...visual, score: 11 } }, 6), 'failed');
  assert.equal(roundVerdict({ ...pass, visual, passedCount: 2 }, 6), 'normal');
  assert.equal(roundVerdict({ ...pass, visual, passedCount: 0 }, 6), 'failed');
  assert.equal(roundVerdict({ ...pass, visual, reason: 'stale_result' }, 6), 'failed');
  assert.equal(
    roundVerdict({ ...pass, mode: 'drawing', reason: 'no_objective', result: 'ungraded', visual }, 6),
    'normal',
  );
  assert.equal(
    roundVerdict({ ...pass, mode: 'drawing', reason: 'no_objective', result: 'ungraded', visual }, 9),
    'low',
  );
  assert.equal(roundVerdict({ ...pass, mode: 'objective', passedCount: 2 }, 6), 'normal');
});

test('pending work preserves a dated previous sample without attributing it to the new run', () => {
  const old = { ...failure, runId: 'ready', basis: 'one', mode: 'objective' };
  const row: Pool['quality']['records'][number] = {
    id: 'ghost',
    phase: 'active',
    reason: 'unknown',
    lastCheckedAt: 100,
    nextDueAt: null,
    lastRunId: 'pending',
    checking: true,
    queued: false,
    history: [old],
    scheduled: false,
    failStreak: 0,
  };
  assert.deepEqual(cardHistory(row), [undefined, old]);
  assert.deepEqual(cardHistory({ ...row, checking: false }), [undefined, undefined]);
  assert.equal(
    checkTargets(
      [{ ...row, canCheck: true, checking: false, phase: 'manual_pause' }],
      new Map([['ghost', true]]),
    ).length,
    0,
  );
});
