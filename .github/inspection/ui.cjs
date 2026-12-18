const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname, resolve, basename } = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const { buildSync } = require('esbuild');
const dir = fs.mkdtempSync(join(tmpdir(), 'inspection-fixture-'));
// Dispose only the scratch profile and assets created for this browser run.
process.once('exit', () => {
  const target = resolve(dir);
  if (dirname(target) !== resolve(tmpdir()) || !/^inspection-fixture-[A-Za-z0-9]{6}$/.test(basename(target))) return;
  try {
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    console.warn('Temporary browser profile is still in use.');
  }
});
const app = join(dir, 'fixture.html');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
buildSync({
  entryPoints: [join(__dirname, 'ui-fixture.tsx')],
  outfile: join(dir, 'fixture.js'),
  bundle: true,
  loader: { '.png': 'dataurl', '.svg': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl' },
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
});
fs.writeFileSync(
  app,
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline'; connect-src 'none'">
  <link rel="stylesheet" href="fixture.css"><style>
  body { --bg-primary:white; --text-primary:#122; --primary:#26e; --border:gray }
  body[data-theme=dark] { --bg-primary:#121; --text-primary:white; --primary:#6af }
  </style><div id="root"></div><script src="fixture.js"></script>`,
);
const result = spawnSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--disable-background-networking',
    '--user-data-dir=' + join(dir, 'profile'),
    '--dump-dom',
    '--virtual-time-budget=10000',
    pathToFileURL(app).href,
  ],
  { windowsHide: true, encoding: 'utf8', timeout: 45000 },
);
if (result.error) throw result.error;
if (result.status !== 0 || !result.stdout.includes('data-test="passed"')) {
  throw new Error(
    'Mock desktop scenario failed at ' + (result.stdout.match(/data-step="([^"]*)"/)?.[1] || 'load'),
  );
}
console.log(
  'Mock desktop passed: native tabs, geometry, batch consent and stop, paired evidence, recovery, jobs, SMS, offline and narrow themes.',
);
