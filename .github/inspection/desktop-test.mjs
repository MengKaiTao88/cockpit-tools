import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { results, server } from './mock-helper.mjs';
import { exercise } from './desktop-ui.mjs';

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
};
let details = 0;
const jobs = http.createServer((req, res) => {
  const reply = data => res.end(JSON.stringify(data));
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/bootstrap') return reply({ token: 'mock' });
  if (req.headers['x-console-token'] === 'mock' && req.method === 'GET') {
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
async function connect(port, child) {
  let previous;
  for (let i = 0; i < 70; i++) {
    assert.equal(child.exitCode, null, 'Installed app exited before loading the main window');
    await wait(500);
    const pages = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(1500) })
      .then(res => res.json()).catch(e => {
        if (!i) console.log('WebView connection', e.cause?.code || e.name);
        return null;
      });
    if (i === 20 || i === 60) {
      const report = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', `
        $app = Get-Process -Id ${child.pid}
        $wv = @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'")
        $debug = @($wv | Where-Object { $_.CommandLine -match 'remote-debugging-port=${port}' })
        $log = Get-ChildItem -Path './data' -Filter '*.log' -File -Recurse | Select-Object -First 1
        $lines = if ($log) { Get-Content -LiteralPath $log.FullName -Tail 500 }
        [PSCustomObject]@{ Window = $app.MainWindowHandle -ne 0; Responding = $app.Responding
          Browser = $wv.Count; DebugFlags = $debug.Count; Threads = $app.Threads.Count
          Installed = (Get-Process -Name cockpit-tools).Count
          Profile = Test-Path './webview/EBWebView'
          Setup = [bool]($lines -match 'Cockpit Tools 启动')
          Errors = @($lines -match 'ERROR').Count } | ConvertTo-Json -Compress
      `], { windowsHide: true, cwd: root, encoding: 'utf8' });
      console.log('Isolated host status', report.trim());
    }
    const summary = pages?.map(p => ({
      kind: ['webview', 'page', 'iframe', 'other'].includes(p.type) ? p.type : 'unknown',
      tauri: /^https?:\/\/tauri\.localhost\//.test(p.url),
      home: /^https?:\/\/tauri\.localhost\/(index\.html)?([?#].*)?$/.test(p.url),
      debug: !!p.webSocketDebuggerUrl,
    }));
    const status = JSON.stringify(summary ?? 'not listening');
    if (status !== previous) console.log('Isolated WebView targets', status);
    previous = status;
    const page = pages?.find(p => p.webSocketDebuggerUrl && /^https?:\/\/tauri\.localhost\//.test(p.url));
    if (!page) continue;
    const url = new URL(page.webSocketDebuggerUrl);
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === String(port));
    url.hostname = '127.0.0.1';
    const socket = new WebSocket(url);
    await once(socket, 'open', { signal: AbortSignal.timeout(5000) });
    return socket;
  }
  throw Error('Installed WebView2 main window unavailable');
}

async function launch(reopen) {
  const probe = http.createServer();
  await listen(probe, 0);
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.argv[2], [], {
    cwd: root, windowsHide: true, stdio: 'ignore',
    env: {
      ...env,
      COCKPIT_TOOLS_TEST_DATA_DIR: join(root, 'data'),
      COCKPIT_TOOLS_DATA_DIR: join(root, 'data'),
      WEBVIEW2_USER_DATA_FOLDER: join(root, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
    },
  });
  let socket;
  try {
    await once(child, 'spawn');
    socket = await connect(port, child);
    const signal = AbortSignal.timeout(90000);
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
      expression: '(' + exercise.toString() + ')(' + reopen + ')', awaitPromise: true, returnByValue: true,
    } }));
    for (;;) {
      const [message] = await once(socket, 'message', { signal });
      const response = JSON.parse(message.data);
      if (response.id !== 1) continue;
      const step = response.result?.result?.value;
      assert.equal(step, 'passed', 'Installed UI stopped at ' + (step || 'WebView evaluation'));
      break;
    }
  } finally {
    socket?.close();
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
} finally {
  for (const service of [jobs, server]) {
    service.close();
    service.closeAllConnections();
  }
}
