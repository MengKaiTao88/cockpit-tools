import assert from 'node:assert/strict';
import test from 'node:test';
import { conclusion, phaseLabel, watch, type Round } from './inspection.ts';

const failure: Round = { result: 'failed', reason: 'wrong_answer', at: 100, plannedCount: 3,
  completedCount: 3, passedCount: 2, model: 'example', effort: 'high' };

test('only complete, explicitly graded results are observations', () => {
  assert.match(conclusion(failure), /答错/);
  assert.match(conclusion({ ...failure, result: 'passed', reason: 'correct', passedCount: 3 }), /通过/);
  for (const [reason, expected] of Object.entries({
    timeout: /超时/, network_error: /网络/, quota: /额度/, auth_required: /授权/,
    request_failed: /请求异常/, matcher_error: /评分/, invalid_answer: /未判分/, new_error: /未判分/,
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
  const stop = watch(() => new Promise<number>(done => { resolve = done; }), v => seen.push(v), () => assert.fail());
  stop();
  resolve(10);
  await new Promise<void>(done => setImmediate(done));
  assert.equal(seen.length, 0);
  const close = watch(async () => 20, v => seen.push(v), () => assert.fail());
  await new Promise<void>(done => setImmediate(done));
  close();
  assert.deepEqual(seen, [20]);
});
