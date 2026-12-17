import assert from 'node:assert/strict';
import test from 'node:test';
import { integrate } from './entry.mjs';
const host = [
  'await authMonitor.initialize();',
  'const poolStatus = () => ({ qualityMonitor: qualityMonitor.status() });',
  'let stopping = false;',
  'if (request.headers["x-assistant-token"] !== token) return sendJson(response, 403, {});',
  'if (url.pathname === "/api/status" && request.method === "GET") {}',
].join('\n');
test('injects only under the authenticated route and refuses unknown or duplicate anchors', () => {
  const entry = integrate(host);
  assert.ok(entry.indexOf('/api/inspection') > entry.indexOf('x-assistant-token'));
  assert.ok(entry.includes('inspection.project('));
  for (const unknown of [host + host, host.replace('403', '200'), entry]) assert.throws(() => integrate(unknown));
});
