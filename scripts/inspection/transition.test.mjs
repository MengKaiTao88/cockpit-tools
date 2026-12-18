import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { transition, backup, verifyBackup, restoreIsolated } from './transition.mjs';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'mock-switch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const stores = [join(root, 'a'), join(root, 'b')];
  for (const path of stores) {
    await mkdir(path);
    await writeFile(join(path, 'settings.json'), 'MOCK-PRIVATE');
  }
  const key = randomBytes(32);
  let active = 'original';
  const events = [];
  const system = {
    root,
    stores,
    key,
    async check() {
      return { busy: false, active, verified: true };
    },
    async stop(which) {
      assert.equal(active, which);
      active = null;
      events.push('stop ' + which);
    },
    async start(which) {
      assert.equal(active, null);
      active = which;
      events.push('start ' + which);
    },
    async healthy(which) {
      return active === which;
    },
    async startup(which) {
      events.push('login ' + which);
    },
  };
  return { system, events };
}
test('encrypted copies authenticate both stores and reject altered content', async (t) => {
  const { system } = await fixture(t);
  const file = await backup(system);
  const body = await readFile(file);
  assert.equal(body.includes('MOCK-PRIVATE'), false);
  assert.equal((await verifyBackup(file, system.key)).length, 2);
  body[body.length - 1] ^= 1;
  await writeFile(file, body);
  await assert.rejects(verifyBackup(file, system.key));
});
test('busy or unverified switch preserves the active service', async (t) => {
  const { system, events } = await fixture(t);
  for (const state of [
    { busy: true, verified: true },
    { busy: false, verified: false },
  ]) {
    await assert.rejects(
      transition({ ...system, check: async () => ({ ...state, active: 'original' }) }, 'v2'),
    );
    assert.deepEqual(events, []);
  }
});
test('idle upgrade and rollback preserve records written after the switch', async (t) => {
  const { system, events } = await fixture(t);
  await transition(system, 'v2');
  const added = join(system.stores[1], 'new.json');
  await writeFile(added, 'mock-event');
  await transition(system, 'original');
  assert.equal(await readFile(added, 'utf8'), 'mock-event');
  assert.deepEqual(events, [
    'stop original',
    'start v2',
    'login v2',
    'stop v2',
    'start original',
    'login original',
  ]);
});
test('failed health check restores previous service before reporting failure', async (t) => {
  const { system, events } = await fixture(t);
  system.healthy = async (name) => name === 'original';
  await assert.rejects(transition(system, 'v2'));
  assert.deepEqual(events, ['stop original', 'start v2', 'stop v2', 'start original', 'login original']);
});

test('a partial stop brings the previous executor back before releasing the lock', async (t) => {
  const { system, events } = await fixture(t);
  const stop = system.stop;
  system.stop = async (which) => {
    await stop(which);
    throw Error('partial');
  };
  await assert.rejects(transition(system, 'v2'), /partial/);
  assert.deepEqual(events, ['stop original', 'start original', 'login original']);
  system.stop = stop;
  await transition(system, 'v2');
});

test('authenticated restore creates a new isolated copy without overwriting later records', async (t) => {
  const { system } = await fixture(t);
  const target = join(system.stores[1], 'nested');
  await mkdir(target);
  await writeFile(join(target, 'large.bin'), Buffer.alloc(160000, 49));
  await writeFile(join(target, 'empty'), '');
  const file = await backup(system);
  await writeFile(join(target, 'large.bin'), 'new');
  const restored = await restoreIsolated(file, system.key, system.root, 2);
  assert.deepEqual(await readFile(join(restored, '1', 'nested', 'large.bin')), Buffer.alloc(160000, 49));
  assert.equal((await readFile(join(restored, '1', 'nested', 'empty'))).length, 0);
  assert.equal(await readFile(join(target, 'large.bin'), 'utf8'), 'new');
  await assert.rejects(restoreIsolated(file, randomBytes(32), system.root, 2));
  await assert.rejects(restoreIsolated(file, system.key, system.root, 1));
});

test('a second idle check inside the lock can defer without stopping the service', async (t) => {
  const { system, events } = await fixture(t);
  system.beforeStop = async () => {
    throw Error('busy');
  };
  await assert.rejects(transition(system, 'v2'), /busy/);
  assert.deepEqual(events, []);
  delete system.beforeStop;
  await transition(system, 'v2');
});
test('a failed upgrade returns to the actual previous unified build, including its startup entry', async (t) => {
  const { system, events } = await fixture(t);
  await transition(system, 'v1');
  events.length = 0;
  system.healthy = async (which) => which === 'v1';
  await assert.rejects(transition(system, 'v2'), /health/);
  assert.deepEqual(events, ['stop v1', 'start v2', 'stop v2', 'start v1', 'login v1']);
});
test('startup failure restores the earlier service and an interrupted recovery keeps the lock', async (t) => {
  const { system, events } = await fixture(t);
  const startup = system.startup;
  system.startup = async (which) => {
    if (which === 'v2') throw Error('startup');
    await startup(which);
  };
  await assert.rejects(transition(system, 'v2'), /startup/);
  assert.equal(events.at(-1), 'login original');
  system.healthy = async () => false;
  await assert.rejects(transition(system, 'v2'), /manual recovery/);
  await assert.rejects(transition(system, 'v2'), { code: 'EEXIST' });
});
