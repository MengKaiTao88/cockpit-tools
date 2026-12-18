import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

test(
  'Windows startup round trip touches only the two known mock links',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const mock = await mkdtemp(join(await realpath(tmpdir()), 'mock-cockpit-'));
    t.after(() => rm(mock, { recursive: true, force: true }));
    const links = join(mock, 'links');
    const root = join(mock, 'toSub2');
    const dir = join(root, 'cockpit-addon', 'Inspection', 'managed', 'test');
    await mkdir(dir, { recursive: true });
    await mkdir(join(root, 'inspection-transitions'));
    await mkdir(links);
    const file = join(dir, 'startup.ps1');
    const script = (await readFile(new URL('./startup.ps1', import.meta.url), 'utf8')).replace(
      "[Environment]::GetFolderPath('Startup')",
      '$env:MOCK_LINKS',
    );
    assert.ok(script.includes('$startup=$env:MOCK_LINKS') && !script.includes('GetFolderPath'));
    await writeFile(file, script);
    const run = (cmd) =>
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          "$ErrorActionPreference='Stop';if(!$env:MOCK_LINKS -or $env:LOCALAPPDATA -ne (Split-Path $env:MOCK_LINKS -Parent)){throw 'isolation'};" +
            cmd,
        ],
        {
          windowsHide: true,
          stdio: 'pipe',
          env: { ...process.env, LOCALAPPDATA: mock, MOCK_LINKS: links, MOCK_SCRIPT: file },
        },
      );
    run(String.raw`
  $wsh=New-Object -ComObject WScript.Shell
  foreach($prefix in @('one','two','other')){
    $link=$wsh.CreateShortcut((Join-Path $env:MOCK_LINKS ($prefix+'.lnk')))
    $link.TargetPath=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $path=switch($prefix){'one'{'toSub2\manage.ps1'} 'two'{'toSub2\cockpit-addon\manage.ps1'} 'other'{'ignored.ps1'}}
    $link.Arguments='-File "'+(Join-Path $env:LOCALAPPDATA $path)+'" -Action Start'
    $link.Save()
  }
 `);
    const action = (name) => run('& $env:MOCK_SCRIPT -Action ' + name);
    const original = await readdir(links);
    const bytes = await Promise.all(original.map((name) => readFile(join(links, name))));
    action('Backup');
    action('Unified');
    assert.deepEqual((await readdir(links)).sort(), ['Cockpit-Inspection.lnk', 'other.lnk']);
    const shortcut = join(links, 'Cockpit-Inspection.lnk');
    const known = await readFile(shortcut);
    await writeFile(shortcut, await readFile(join(links, 'other.lnk')));
    assert.throws(() => action('Original'));
    assert.deepEqual((await readdir(links)).sort(), ['Cockpit-Inspection.lnk', 'other.lnk']);
    await writeFile(shortcut, known);
    action('Original');
    assert.deepEqual(await readdir(links), original);
    assert.deepEqual(await Promise.all(original.map((name) => readFile(join(links, name)))), bytes);
    await writeFile(join(links, 'one.lnk'), 'changed');
    assert.throws(() => action('Unified'));
    assert.equal(await readFile(join(links, 'one.lnk'), 'utf8'), 'changed');
  },
);
