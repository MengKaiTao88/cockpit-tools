import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configuredVision } from './provider.mjs';

const pick = {
  INSPECTION_VISION_PROVIDER_ID: 'fixture',
  INSPECTION_VISION_KEY_ID: 'test-key',
  INSPECTION_VISION_MODEL: 'vision',
};
const catalog = [
  {
    id: 'fixture',
    baseUrl: 'https://gateway.invalid/v1',
    wireApi: 'chat_completions',
    modelCapabilities: { vision: { supportsVision: true } },
    apiKeys: [{ id: 'test-key', apiKey: 'MOCK_ONLY' }],
  },
];

test('explicit selection uses the saved protocol, never publishes secrets and checks for changes before each image', async () => {
  let reads = 0;
  const load = async () => {
    reads++;
    return rows;
  };
  let rows = structuredClone(catalog);
  const calls = [];
  const send = async (url, options) => {
    calls.push(url.href);
    assert.equal(options.headers.authorization, 'Bearer MOCK_ONLY');
    assert.equal(JSON.parse(options.body).messages.length, 1);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }] });
  };
  assert.equal(await configuredVision({}, load, send), null);
  assert.equal(reads, 0);
  const provider = await configuredVision(pick, load, send);
  assert.equal(provider.label, 'gateway.invalid / vision');
  assert.ok(!JSON.stringify(provider).includes('MOCK_ONLY'));
  await provider.score({ image: 'fixture', round: 'mock' });
  rows[0].baseUrl = 'https://different.invalid/v1';
  await assert.rejects(provider.score({ image: 'fixture', round: 'other' }));
  assert.deepEqual(calls, ['https://gateway.invalid/v1/chat/completions']);
  rows[0].modelCapabilities.vision.supportsVision = false;
  assert.equal(await configuredVision(pick, load), null);
  assert.equal(await configuredVision({ ...pick, INSPECTION_VISION_KEY_ID: 'unknown' }, load), null);
});
test('responses preset and unknown protocol behavior are explicit', async () => {
  const row = structuredClone(catalog[0]);
  row.wireApi = 'responses';
  assert.match((await configuredVision(pick, async () => [row])).identity, /\/responses#/);
  row.wireApi = 'anthropic';
  assert.equal(await configuredVision(pick, async () => [row]), null);
  row.wireApi = 'responses';
  assert.equal(await configuredVision(pick, async () => [row, row]), null);
});
