import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runUnified } from './host.mjs';
import { createHash } from 'node:crypto';

const hash = (text) => createHash('sha256').update(text).digest('hex');
test('the PM2 fork wrapper starts only its configured entry, even when imported from a module', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mock-fork-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const wrapper = join(dir, 'ProcessContainerFork.js');
  const entry = new URL('./host.mjs', import.meta.url);
  const copy = join(dir, 'host.mjs');
  const source = await readFile(entry, 'utf8');
  const fixture = source.replace(
    'root, digests: config.digests',
    'root, ports: [0, 0], digests: config.digests',
  );
  assert.notEqual(fixture, source);
  await writeFile(copy, fixture);
  await writeFile(join(dir, 'entry.mjs'), 'export const integrate = x => x, loadBank = async () => ({});');
  const digests = await mockSources(join(dir, 'toSub2'));
  await writeFile(join(dir, 'local-host.json'), JSON.stringify({ digests, run:'101' }));
  await writeFile(
    wrapper,
    `
    process.send = ({ ready, ports }) => {
      if (ready && ports.length === 2 && ports[0] !== ports[1]) console.log('both ready');
      process.emit('message', 'shutdown');
    };
    import(${JSON.stringify(pathToFileURL(copy).href)});
  `,
  );
  const run = (target) =>
    spawnSync(process.execPath, [wrapper], {
      windowsHide: true,
      timeout: 5000,
      encoding: 'utf8',
      cwd: dir,
      env: { ...process.env, LOCALAPPDATA: dir, pm_exec_path: target },
    });
  const imported = run(join(dir, 'windows.mjs'));
  assert.equal(imported.status, 0);
  assert.equal(imported.stdout, '');
  const actual = run(copy);
  assert.equal(actual.status, 0);
  assert.match(actual.stdout, /both ready/);
});
async function mockSources(root) {
  await mkdir(join(root, 'app', 'src'), { recursive: true });
  await mkdir(join(root, 'cockpit-addon'));
  const workbench = `#!/usr/bin/env node
import http from 'node:http';
 const requestedPort=4399,requestedHost='127.0.0.1';
 const vite = await createViteServer({});
 const server = http.createServer(async (req, res) => {
   if (!req.url.startsWith('/api/')) return vite.middlewares(req,res);
   res.end(JSON.stringify({pid:process.pid,kind:'jobs'}))
 });
 server.listen(requestedPort, requestedHost, () => {});
 async function shutdown(){server.close()}
 `;
  const assistant = `import http from 'node:http';
 export async function startAssistant({port}){
 const server = http.createServer(async (request, response) => {response.end(JSON.stringify({pid:process.pid,kind:'pool'}))});
 await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
 return {server,close:async()=>{server.close()}};
 }`;
  await writeFile(join(root, 'app', 'src', 'console-server.mjs'), workbench);
  await writeFile(join(root, 'cockpit-addon', 'server.mjs'), assistant);
  return [hash(workbench), hash(assistant)];
}
test('one process owns both loopback interfaces, repeated start does not launch more work', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'paired-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = {
    root,
    digests: await mockSources(root),
    ports: [0, 0],
    integrator: (source) => source,
  };
  await assert.rejects(
    runUnified({ ...options, digests: [hash('bad'), options.digests[1]] }),
    /incompatible/,
  );
  const host = await runUnified(options);
  try {
    const urls = host.ports.map((port) => 'http://127.0.0.1:' + port);
    const get = (url) => fetch(url + '/api/test').then((r) => r.json());
    assert.deepEqual(await get(urls[0]), { pid: process.pid, kind: 'jobs' });
    const dist = join(root, 'app', 'web', 'dist');
    assert.equal((await fetch(urls[0])).status, 404);
    await mkdir(join(dist, 'assets'), { recursive: true });
    await writeFile(join(dist, 'index.html'), '<main>Mock console</main>');
    await writeFile(join(dist, 'assets', 'index-test.js'), 'void 0');
    const index = await fetch(urls[0] + '/#login');
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(await index.text(), /Mock console/);
    const js = await fetch(urls[0] + '/assets/index-test.js?v=2');
    assert.equal(await js.text(), 'void 0');
    assert.match(js.headers.get('content-type'), /javascript/);
    for (const path of ['/src/console-server.mjs', '/assets/..%2findex.html', '/assets/a.js.map', '/data/state.json'])
      assert.equal((await fetch(urls[0] + path)).status, 404);
    assert.equal((await fetch(urls[0], { method: 'POST' })).status, 405);
    assert.deepEqual(await get(urls[1]), { pid: process.pid, kind: 'pool' });
    await assert.rejects(runUnified({ ...options, ports: [0, host.ports[1]] }), { code: 'EADDRINUSE' });
    assert.equal((await get(urls[0])).kind, 'jobs');
  } finally {
    await host.close();
  }
});
