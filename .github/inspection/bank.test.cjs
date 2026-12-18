const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { stageExtension } = require('../../scripts/inspection/build-bank.cjs');

test('isolated helper loads Cockpit questions and the matching original grader', async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), 'cockpit-bank-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'inspection');
  stageExtension(dir);
  const runtime = await import(pathToFileURL(join(dir, 'windows.mjs')));
  const web = [{ status: 'completed' }];
  const pool = { authMonitor: { running: false }, qualityMonitor: { running: false, records: [] } };
  assert.equal(runtime.idle({ sourceReady: true, pool, jobs: web }), true);
  assert.equal(runtime.idle({ sourceReady: true, pool, jobs: [{ status: 'working' }] }), false);
  assert.equal(
    runtime.idle({
      sourceReady: true,
      pool,
      jobs: [{ status: 'completed', transfer: { status: 'importing' } }],
    }),
    false,
  );
  assert.equal(runtime.idle({ pool, jobs: [] }), false);
  assert.throws(() => stageExtension(dir), { code: 'EEXIST' });
  assert.ok(fs.statSync(join(dir, 'benchmarkNotices.json')).size);
  const { loadBank } = await import(pathToFileURL(join(dir, 'entry.mjs')));
  const { attach } = await import(pathToFileURL(join(dir, 'monitor.mjs')));
  assert.equal(typeof attach, 'function');
  const bank = await loadBank();
  assert.match(bank.version, /^[a-f0-9]{64}$/);
  const source = fs.readFileSync(join(__dirname, '../../src-tauri/src/inspection.rs'), 'utf8');
  const accepted = source.match(/const BENCHMARKS: &str = "([^"]+)"/)[1].split(' ');
  assert.deepEqual([...bank.ids].sort(), accepted.sort());
  for (const id of bank.ids) {
    const plan = bank.plan(id);
    assert.equal(plan.length, id === 'cockpitMixed' ? 3 : 1);
    for (const question of plan) {
      assert.ok(question.prompt.length > 10);
      assert.deepEqual(Object.keys(question).sort(), ['builtin', 'family', 'id', 'prompt']);
      assert.equal(bank.grade(question, { kind: 'error', reason: 'timeout' }).result, 'ungraded');
      assert.equal(bank.grade(question, { kind: 'complete', answer: '' }).result, 'ungraded');
    }
  }
  assert.throws(() => bank.plan('candy'));
  assert.throws(() => bank.plan('animation'));
  const [question] = bank.plan('simple1');
  const grade = (answer) => bank.grade(question, { kind: 'complete', answer }).result;
  assert.equal(grade('Answer: B'), 'passed');
  assert.equal(grade('Answer: A'), 'failed');
  assert.equal(grade('Answer: A\nAnswer: B'), 'ungraded');
  assert.equal(grade('x'.repeat(65537)), 'ungraded');
});
