import { createHash, randomBytes, verify, X509Certificate } from 'node:crypto';
import { readFile, writeFile, access, mkdir, rename, rm } from 'node:fs/promises';
import { createRequire, registerHooks } from 'node:module';
import { dirname, join, resolve, basename } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { prepareSources } from './host.mjs';
import { transition, backup, verifyBackup } from './transition.mjs';
import { loadBank } from './entry.mjs';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function idle(status) {
  const q = status.pool?.qualityMonitor,
    a = status.pool?.authMonitor;
  return (
    status.sourceReady === true &&
    a?.running === false &&
    !a.pendingCount &&
    q?.running === false &&
    !q.queuedCount &&
    Array.isArray(status.jobs) &&
    status.jobs.every(
      (job) =>
        !job.browserActive &&
        !job.smsAutomationActive &&
        job.transfer?.status !== 'importing' &&
        ['completed', 'failed', 'canceled', 'resume_available', 'reauth_required'].includes(job.status),
    ) &&
    Array.isArray(q.records) &&
    q.records.every(
      (r) => !r.checking && !r.queued && !['restore_pending', 'remove_pending'].includes(r.phase),
    )
  );
}
async function get(port, path, headers = {}) {
  const response = await fetch('http://127.0.0.1:' + port + '/api/' + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers,
  });
  if (!response.ok) throw Error('offline');
  return response.json();
}
async function snapshot() {
  const [a, b] = await Promise.all([get(4401, 'bootstrap'), get(4399, 'bootstrap')]);
  const status = await get(4401, 'status', { 'x-assistant-token': a.token });
  const jobs = await readJobs(
    (page) => get(4399, 'jobs?page=' + page, { 'x-console-token': b.token }),
    status.jobs,
  );
  return { ...status, jobs: [...status.jobs, ...jobs] };
}
export async function readJobs(fetchPage, expected) {
  if (!Array.isArray(expected)) throw Error('stale');
  const ids = new Set(expected.map((job) => job.id));
  if (ids.size !== expected.length || ids.has(undefined)) throw Error('stale');
  const jobs = [];
  let pages;
  for (let page = 1; page <= (pages ?? 1); page++) {
    const web = await fetchPage(page);
    const p = web.pagination;
    if (
      !Array.isArray(web.jobs) ||
      p?.page !== page ||
      p.total !== expected.length ||
      !Number.isInteger(p.totalPages) ||
      p.totalPages < 0 ||
      p.totalPages > 1000 ||
      (page > 1 && p.totalPages !== pages)
    )
      throw Error('stale');
    pages = p.totalPages;
    for (const job of web.jobs) {
      if (!ids.delete(job.id)) throw Error('stale');
      jobs.push(job);
    }
  }
  if (ids.size) throw Error('stale');
  return jobs;
}
function protect(key) {
  return new Promise((resolve, reject) => {
    const ps = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-File', join(here, 'startup.ps1'), 'Protect'],
      { windowsHide: true, timeout: 20000 },
      (err, text) => {
        if (err || text.length < 64) reject(Error('vault'));
        else resolve(text);
      },
    );
    ps.stdin.on('error', reject);
    ps.stdin.end(key.toString('base64') + '\n');
  });
}
async function checkReceipt() {
  const base = join(process.env.LOCALAPPDATA, 'CockpitInspection', 'full-v1');
  const signed = JSON.parse(await readFile(join(base, 'current.json'), 'utf8'));
  const cert = new X509Certificate(await readFile(join(base, 'local.cer')));
  if (!verify('sha256', Buffer.from(signed.body), cert.publicKey, Buffer.from(signed.signature, 'base64')))
    throw Error('signature');
  const meta = JSON.parse(signed.body);
  if (
    !/^[1-9]\d{0,14}$/.test(meta.run) ||
    meta.channel !== 'full-v1' ||
    meta.arch !== 'windows-x64' ||
    meta.bridge !== 1
  )
    throw Error('version');
  const exe = join(base, 'versions', String(meta.run), 'cockpit-tools.exe');
  if (resolve(exe) !== resolve(process.argv[3]) || hash(await readFile(exe)) !== meta.sha256)
    throw Error('binary');
  return meta;
}
const validRun = (v) => typeof v === 'string' && /^[1-9]\d{0,14}$/.test(v);
export async function installedRun(folder) {
  const { run } = JSON.parse(await readFile(join(folder, 'local-host.json'), 'utf8'));
  if (!validRun(run)) throw Error('unknown build');
  return run;
}
export function canSync({ target, observed, flag, installed }) {
  // Previous managed builds did not publish a runtime version. In that case
  // require both the active PM2 entry and last successful switch to agree.
  return (
    validRun(target) &&
    validRun(installed) &&
    flag === installed &&
    (observed === undefined || observed === installed) &&
    Number(target) > Number(installed)
  );
}
async function launch(action) {
  if (
    process.platform !== 'win32' ||
    !['merge', 'restore', 'backup', 'auto'].includes(action) ||
    !registerHooks
  )
    throw Error('unsupported');
  const meta = await checkReceipt();
  const root = join(process.env.LOCALAPPDATA, 'toSub2');
  const state = join(root, 'inspection-transitions');
  const addon = join(root, 'cockpit-addon');
  const stores = [join(root, 'data'), join(addon, 'data')];
  const script = join(root, 'tools', 'node_modules', 'pm2', 'bin', 'pm2');
  const names = ['tosub2', 'cockpit-auto-login'];
  const current = 'cockpit-inspection';
  const env = { ...process.env, PM2_HOME: join(root, 'pm2') };
  delete env.COCKPIT_ASSISTANT_AUTOSTART;
  const pm = async (...args) =>
    (
      await run(process.execPath, [script, ...args], {
        cwd: root,
        env,
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024,
      })
    ).stdout;
  const ps = async (name) =>
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', join(here, 'startup.ps1'), name], {
      windowsHide: true,
      timeout: 30000,
    });
  const sources = await Promise.all(
    [join(root, 'app', 'src', 'console-server.mjs'), join(addon, 'server.mjs')].map((p) =>
      readFile(p, 'utf8'),
    ),
  );
  prepareSources(sources, ['a', 'b']);
  const require = createRequire(import.meta.url);
  require('@resvg/resvg-js');
  if (!(await loadBank())) throw Error('package');
  await mkdir(state, { recursive: true });
  const processes = async () => JSON.parse(await pm('jlist')).filter((p) => p.pm2_env.status === 'online');
  const running = await processes();
  const merged = running.find((p) => p.name === current);
  const active = merged ? dirname(merged.pm2_env.pm_exec_path) : 'original';
  const expected = join(addon, 'inspection', 'managed');
  if (merged && (dirname(active) !== expected || basename(merged.pm2_env.pm_exec_path) !== 'host.mjs'))
    throw Error('foreign process');
  if (names.filter((n) => running.some((p) => p.name === n)).length !== (merged ? 0 : 2))
    throw Error('mixed mode');
  if (!merged) {
    for (const [index, path] of [
      join(root, 'run-server.mjs'),
      join(addon, 'server-inspection.mjs'),
    ].entries())
      if (running.find((p) => p.name === names[index])?.pm2_env.pm_exec_path !== path)
        throw Error('foreign process');
  }
  const next = action === 'restore' ? 'original' : here;
  const auto = action === 'auto';
  const flag = join(state, 'unified.flag');
  if (auto && !merged) throw Error('not managed');
  if (merged && action !== 'restore' && action !== 'backup') {
    const installed = await installedRun(active);
    const previous = (await readFile(flag, 'utf8')).trim();
    if (installed === meta.run && installed === previous) return 'current';
    if (!canSync({ target: meta.run, installed, flag: previous })) throw Error('build mismatch');
  }
  async function inspectIdle() {
    let status;
    try {
      status = await snapshot();
    } catch {
      throw Error('waiting');
    }
    if (!idle(status)) throw Error('waiting');
    if (merged && next !== 'original' && action !== 'backup') {
      const observed = status.pool?.qualityMonitor?.inspection?.backendRun;
      const installed = await installedRun(active);
      const previous = (await readFile(flag, 'utf8')).trim();
      if (!canSync({ target: meta.run, installed, observed, flag: previous })) throw Error('build mismatch');
    }
    return status;
  }
  await inspectIdle();
  const key = randomBytes(32);
  const system = { root: state, stores, key };
  async function prepareBackup() {
    const shield = await protect(key);
    await writeFile(join(state, hash(key) + '.dpapi'), shield, { flag: 'wx', mode: 0o600 });
  }
  if (action === 'backup') {
    await prepareBackup();
    const copy = await backup(system);
    await verifyBackup(copy, key);

    return;
  }
  const startup = join(state, 'original-startup');
  if (!merged) {
    try {
      await access(startup);
    } catch {
      await ps('Backup');
    }
  } else await access(startup);
  const original = [join(root, 'ecosystem.config.cjs'), join(addon, 'ecosystem.config.cjs')];
  const argsFor = (which) => [
    'start',
    join(which, 'host.mjs'),
    '--name',
    current,
    '--interpreter',
    process.execPath,
    '--shutdown-with-message',
    '--kill-timeout',
    '30000',
  ];
  const start = async (which) => {
    const live = await processes();
    const has = (name) => live.some((p) => p.name === name);
    if (which === 'original') {
      if (has(current)) throw Error('mixed mode');
      for (const [i, config] of original.entries()) {
        if (!has(names[i])) await pm('startOrRestart', config, '--update-env');
      }
    } else {
      if (names.some(has)) throw Error('mixed mode');
      if (!has(current)) await pm(...argsFor(which));
    }
  };
  const stop = async (which) => {
    const live = JSON.parse(await pm('jlist'));
    for (const name of which === 'original' ? [...names].reverse() : [current]) {
      if (live.some((p) => p.name === name)) await pm('delete', name);
    }
  };
  const healthy = async (which) => {
    for (let i = 0; i < 20; i++) {
      try {
        const after = await snapshot();
        const live = await processes();
        const expectedProcess =
          which === 'original'
            ? names.every((n) => live.some((p) => p.name === n)) && !live.some((p) => p.name === current)
            : live.some((p) => p.name === current && p.pm2_env.pm_exec_path === join(which, 'host.mjs')) &&
              !live.some((p) => names.includes(p.name));
        if (!expectedProcess) throw Error('wrong process');
        if (which === here && after.pool?.qualityMonitor?.inspection?.backendRun !== meta.run)
          throw Error('wrong version');
        if (
          after.sourceReady &&
          after.pool?.qualityMonitor?.inspection?.schema === 2 &&
          (which === 'original' || after.pool.qualityMonitor.inspection.benchmarks?.includes('cockpitMixed'))
        )
          return true;
      } catch {}
      await delay(750);
    }
    return false;
  };
  const updateStartup = async (which) => {
    if (which !== 'original') {
      const bootstrap =
        'const {execFileSync}=require("node:child_process");process.env.PM2_HOME=' +
        JSON.stringify(env.PM2_HOME) +
        ';execFileSync(process.execPath,' +
        JSON.stringify([script, ...argsFor(which)]) +
        ',{windowsHide:true,stdio:"ignore"});';
      await writeFile(join(state, 'start.cjs.tmp'), bootstrap);
      await rename(join(state, 'start.cjs.tmp'), join(state, 'start.cjs'));
    }
    await ps(which === 'original' ? 'Original' : 'Unified');
    await pm('save');
    if (which === 'original') await rm(join(state, 'unified.flag'), { force: true });
    else {
      // Rollback must record the restored build, never the candidate that failed.
      const restored = await installedRun(which);
      await writeFile(flag + '.tmp', restored);
      await rename(flag + '.tmp', flag);
    }
  };
  await transition(
    {
      ...system,
      start,
      stop,
      healthy,
      startup: updateStartup,
      beforeStop: async () => {
        await prepareBackup();
        await writeFile(
          join(here, 'local-host.json'),
          JSON.stringify({ digests: sources.map(hash), run: String(meta.run) }),
          { flag: 'wx' },
        );
        if (auto) await delay(3000);
        const online = await processes();
        if (
          merged &&
          (!online.some(
            (p) =>
              p.name === current &&
              p.pid === merged.pid &&
              p.pm2_env.pm_exec_path === merged.pm2_env.pm_exec_path,
          ) ||
            online.some((p) => names.includes(p.name)))
        )
          throw Error('changed');
        if ((await checkReceipt()).sha256 !== meta.sha256) throw Error('changed');
        await inspectIdle();
      },
      check: async () => ({
        verified: (await checkReceipt()).sha256 === meta.sha256,
        active,
        busy: !idle(await inspectIdle()),
      }),
    },
    next,
  );
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await launch(process.argv[2]);
    console.log(result ?? 'complete');
  } catch (error) {
    if (error.message === 'waiting') {
      console.log('waiting');
      process.exitCode = 2;
    } else {
      console.error('Operation not confirmed. Verify runtime, backup, service state and signature.');
      process.exitCode = 1;
    }
  }
}
