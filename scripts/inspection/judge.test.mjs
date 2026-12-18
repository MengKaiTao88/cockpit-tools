import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJudge } from './judge.mjs';

test('desktop judge only sends the synthetic picture once, persists no credentials and rechecks the gateway', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'judge-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = (port) =>
    writeFile(
      join(root, 'codex_local_access.json'),
      JSON.stringify({ enabled: true, port, apiKey: 'mock-canary' }),
    );
  await config(31415);
  let calls = 0;
  const send = async (url, opts) => {
    calls++;
    assert.equal(url.href, 'http://127.0.0.1:31415/v1/responses');
    assert.equal(opts.headers.authorization, 'Bearer mock-canary');
    assert.match(opts.body, /data:image\/png;base64/);
    const round = opts.body.match(/round equal to ([a-f0-9-]+)/)[1];
    return Response.json({
      status: 'completed',
      output: [
        {
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                round,
                subject: 3,
                bicycle: 2,
                posture: 1,
                integrity: 2,
                findings: ['complete'],
              }),
            },
          ],
        },
      ],
    });
  };
  const create = () => createJudge(root, root, {}, send);
  const judge = await create();
  const draft = { source: 'local', model: 'example-vision' };
  await assert.rejects(judge.run({ ...draft, model: 'https://invalid' }));
  assert.equal((await judge.run(draft)).score, 8);
  assert.equal(judge.provider, null);
  await judge.save(draft);
  assert.equal(calls, 1);
  assert.doesNotMatch(await readFile(join(root, 'inspection-judge.json'), 'utf8'), /mock-canary/);
  const loaded = await create();
  assert.equal(loaded.provider.label, '127.0.0.1:31415 / example-vision');
  await config(31416);
  await assert.rejects(loaded.provider.score({}));
  assert.equal(calls, 1);
});
