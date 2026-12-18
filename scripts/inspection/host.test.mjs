import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runUnified } from './host.mjs';
import { createHash } from 'node:crypto';

const hash = (text) => createHash('sha256').update(text).digest('hex');
test('one process owns both loopback interfaces, repeated start does not launch more work', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'paired-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'app', 'src'), { recursive: true });
  await mkdir(join(root, 'cockpit-addon'));
  const workbench = `#!/usr/bin/env node
import http from 'node:http';
 const requestedPort=4399,requestedHost='127.0.0.1';
 const vite = await createViteServer({});
 const server = http.createServer(async (req, res) => {res.end(JSON.stringify({pid:process.pid,kind:'jobs'}))});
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
  const options = {
    root,
    digests: [hash(workbench), hash(assistant)],
    ports: [0, 0],
    integrator: (source) => source,
  };
  await assert.rejects(runUnified({ ...options, digests: [hash('bad'), hash(assistant)] }), /incompatible/);
  const host = await runUnified(options);
  try {
    const urls = host.ports.map((port) => 'http://127.0.0.1:' + port);
    const get = (url) => fetch(url + '/api/test').then((r) => r.json());
    assert.deepEqual(await get(urls[0]), { pid: process.pid, kind: 'jobs' });
    assert.deepEqual(await get(urls[1]), { pid: process.pid, kind: 'pool' });
    await assert.rejects(runUnified({ ...options, ports: [0, host.ports[1]] }), { code: 'EADDRINUSE' });
    assert.equal((await get(urls[0])).kind, 'jobs');
  } finally {
    await host.close();
  }
});
