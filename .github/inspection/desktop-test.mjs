import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { serve } from '../../scripts/inspection/personal-bridge.mjs';
import http from 'node:http';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { results, server } from './mock-helper.mjs';
import { fileURLToPath } from 'node:url';

const env = process.env;
assert.equal(process.platform, 'win32');
assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted');
assert.equal(env.GITHUB_REPOSITORY, 'MengKaiTao88/cockpit-tools');
const root = mkdtempSync(join(env.RUNNER_TEMP, 'inspection-desktop-'));
mkdirSync(join(root, 'data'));
mkdirSync(join(root, 'webview'));
const job = {
  id: '12345678-0000-4000-8000-000000000001', email: 'demo@example.invalid',
  createdAt: Date.now(), updatedAt: Date.now(), status: 'failed',
  smsSendAccepted: true, smsStatus: 'error', smsError: '等待短信超时 CANARY', lastError: 'CANARY',
  smsAutomationActive: false, smsProviderId: 'custom', smsProviderName: 'CANARY',
};
let details = 0;
const jobs = http.createServer((req, res) => {
  const reply = data => res.end(JSON.stringify(data));
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/bootstrap') return reply({ token: 'mock',
    features: { smsProviders: [{ id: 'custom', name: 'CANARY' }] } });
  if (req.headers['x-console-token'] === 'mock' && req.method === 'GET') {
    if (req.url === '/api/sms-policy') return reply({ maxPriceCny: 0.45, maxAttempts: null, secret: 'CANARY' });
    if (req.url === '/api/jobs?page=1') return reply({ jobs: [job], pagination: { page: 1, totalPages: 1 } });
    if (req.url === '/api/jobs/' + job.id) {
      details++;
      return reply({ job });
    }
  }
  res.writeHead(404).end();
});
async function listen(service, port) {
  service.listen(port, '127.0.0.1');
  await once(service, 'listening');
}
async function launch(reopen) {
  const child = spawn(process.argv[2], [], {
    cwd: root, windowsHide: true, stdio: 'ignore',
    env: {
      ...env,
      COCKPIT_TOOLS_TEST_DATA_DIR: join(root, 'data'),
      COCKPIT_TOOLS_DATA_DIR: join(root, 'data'),
      WEBVIEW2_USER_DATA_FOLDER: join(root, 'webview'),
      ...(reopen === 3 ? { COCKPIT_INSPECTION_BRIDGE: root } : {}),
    },
  });
  try {
    await once(child, 'spawn');
    const ui = spawn('pwsh', [
      '-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./desktop-ui.ps1', import.meta.url)),
      String(child.pid), String(Number(reopen)),
    ], { stdio: 'inherit', windowsHide: true, timeout: 100000,
      env: { ...env, TEST_SMS_SETTINGS: process.argv[3] === '--personal' ? '1' : '0' } });
    const [code] = await once(ui, 'exit');
    assert.equal(code, 0, 'Installed UI verification failed');
  } finally {
    if (child.pid && child.exitCode == null) {
      const done = once(child, 'exit', { signal: AbortSignal.timeout(10000) });
      child.kill();
      await done;
    }
  }
}
try {
  await listen(jobs, 4399);
  await listen(server, 4401);
  for (const reopen of [false, true]) {
    await launch(reopen);
    const { probes, scores, row, settings, enabled } = results();
    assert.equal(probes, 8);
    assert.equal(scores, 2);
    assert.equal(enabled, false);
    assert.equal(settings.actionEnabled, false);
    assert.equal(row.phase, 'active');
    assert.equal(row.history.length, 2);
    const [first, second] = row.history;
    assert.equal(second.parent, first.runId);
    assert.equal(second.basis, first.basis);
    assert.equal(row.inspection.retry, null);
    assert.equal(row.failStreak, 0);
    assert.ok(details >= (reopen ? 2 : 1));
    console.log(reopen ? 'App restarted. Both entries and images reloaded with no additional probes.'
      : 'Installed UI passed. Combined check 3/10, confirmed retest 8/10, two PNGs, masked login task and unknown delivery.');
    if (!reopen) await wait(3000);
  }
  // The separate entry checks may install a retained, pre-bridge package.
  if (process.argv[3] === '--personal') {
    mkdirSync(join(root,'requests'));
    mkdirSync(join(root,'responses'));
    const stop = new AbortController();
    const running = serve(root,stop.signal,()=>'current');
    try {
      await wait(3000);
      await launch(3);
      assert.equal(results().probes,8);
      assert.equal(results().scores,2);
    } finally { stop.abort(); await running; }
  }
} finally {
  for (const service of [jobs, server]) {
    service.close();
    service.closeAllConnections();
  }
}
// Repeat with neither assistant running. Keep the offline panel open while using the original controls.
await wait(3000);
await launch(2);
console.log('Original controls remained usable with both local services stopped.');
