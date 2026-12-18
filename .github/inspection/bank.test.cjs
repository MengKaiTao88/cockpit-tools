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
  const active = join(root, 'active');
  fs.mkdirSync(active);
  fs.writeFileSync(join(active, 'local-host.json'), JSON.stringify({ run: '101' }));
  assert.equal(await runtime.installedRun(active), '101');
  const update = (target, observed, flag = '101') =>
    runtime.canSync({ target, observed, flag, installed: '101' });
  assert.equal(update('102', undefined), true);
  assert.equal(update('102', '101'), true);
  for (const blocked of [
    ['101', '101'],
    ['100', '101'],
    ['102', '99'],
    ['102', '101', '100'],
    ['bogus', null],
  ])
    assert.equal(update(...blocked), false);
  const expected = [{ id: 'first' }, { id: 'second' }];
  const fetchPage = async (page) => ({
    pagination: { page, total: 2, totalPages: 2 },
    jobs: [expected[page - 1]],
  });
  assert.deepEqual(await runtime.readJobs(fetchPage, expected), expected);
  await assert.rejects(
    runtime.readJobs(async (page) => ({ ...(await fetchPage(page)), jobs: [expected[0]] }), expected),
  );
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

test('embedded helper contains only staged files and matches its sources', (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'mock-embedded-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bundle = join(dir, 'bundle.json');
  require('node:child_process').execFileSync(process.execPath, [
    require.resolve('../../scripts/inspection/build-bank.cjs'),
    bundle,
    '--embed',
  ]);
  const actual = JSON.parse(fs.readFileSync(bundle, 'utf8'));
  const staged = join(dir, 'stage');
  stageExtension(staged);
  assert.deepEqual(Object.keys(actual).sort(), fs.readdirSync(staged).sort());
  for (const [name, text] of Object.entries(actual)) {
    assert.match(name, /^[a-zA-Z0-9_-]+(?:\.generated)?\.(?:mjs|json|ps1)$/);
    assert.equal(text, fs.readFileSync(join(staged, name), 'utf8'));
  }
});
