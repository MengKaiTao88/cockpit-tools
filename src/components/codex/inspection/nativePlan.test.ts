import assert from 'node:assert/strict';
import test from 'node:test';
import { animationBlock, animationScope, nextSlot, validPlan } from './nativePlan.ts';
import type { Pool } from './inspection';
import type { Person } from './useDirectory';

test('animation count is independent of concurrency, duplicate and malformed plans fail closed', () => {
  const keys = Array.from({ length: 14 }, (_, i) => i.toString(16).padStart(64, '0'));
  const plan = { keys, concurrency: 8, minutes: 60, effort: 'medium', model: 'fixture-1' };
  assert.equal(validPlan(plan), true);
  for (const change of [{ keys: [] }, { keys: [keys[0], keys[0]] }, { keys: ['bad'] },
    { concurrency: 11 }, { minutes: 0 }, { minutes: 0.1 }, { model: '' }, { effort: 'unknown' }])
    assert.equal(validPlan({ ...plan, ...change }), false);
});

test('desktop skips missed intervals without replaying a backlog', () => {
  assert.equal(nextSlot(1, 2, 5, false), undefined);
  assert.deepEqual(nextSlot(2, 2, 5, false), { run: true, next: 300002 });
  assert.deepEqual(nextSlot(2, 2, 5, true), { run: false, next: 300002 });
  assert.deepEqual(nextSlot(900002, 2, 5, false), { run: false, next: 1200002 });
});

test('animation respects protection, reauthorization and unknown membership', () => {
  const pool = { connected: true, quality: { records: [
    { id: 'a', phase: 'active', canCheck: false, skipReason: 'protected' },
  ] } } as Pool;
  const person = { key: 'a', label: 'mock', quota: '', group: '', plan: '', hasQuota: true, inApi: true };
  const people = new Map<string, Person>([
    ['a', person], ['b', { ...person, key: 'b', requiresAuth: true }],
    ['c', { ...person, key: 'c', inApi: false }], ['d', { ...person, key: 'd', inApi: undefined }],
  ]);
  assert.deepEqual(animationScope(people, pool).map(p => p.reason), [
    '受保护或已暂停', '需重新授权', '', '成员状态未知',
  ]);
  assert.ok(animationBlock({ ...pool, readOnly: true }));
  assert.ok(animationBlock({ ...pool, connected: false }));
  pool.quality.records[0].queued = true;
  assert.ok(animationBlock(pool));
});
