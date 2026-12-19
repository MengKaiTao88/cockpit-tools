const { test } = require('node:test');
const assert = require('node:assert/strict');
const { candidate, validate, preview } = require('./upstream.cjs');
const base = { baseline: 'v1.6.2', upstream: 'a'.repeat(40) };
test('gateway integration refuses extra changes, moved anchors and unrelated modules', () => {
  const { verifyGatewayHook } = require('./upstream.cjs');
  const file = 'src-tauri/src/modules/codex_local_access_collection.rs';
  const original = 'async fn ensure_gateway_matches_runtime_locked() -> Result<(), String> {';
  const hook = 'include!("../inspection/gateway.rs");\n\nasync fn ensure_gateway_with_fallback_locked() -> Result<(), String> {';
  verifyGatewayHook(file, original, hook);
  assert.throws(() => verifyGatewayHook(file, original, hook + 'more'));
  assert.throws(() => verifyGatewayHook(file, original + original, hook));
  assert.throws(() => verifyGatewayHook(file, 'changed', hook));
  assert.throws(() => verifyGatewayHook('other', original, hook));
});
test('managed build preserves native identity and never inherits official updates', () => {
  const { full } = require('./upstream.cjs');
  const cfg = require('./full.conf.json');
  const native = { identifier: 'com.jlcodes.cockpit-tools', productName: 'Cockpit Tools',
    plugins: { 'deep-link': { desktop: { schemes:['cockpit-tools','cockpittools','zcode'] } } } };
  full(cfg,native);
  assert.throws(()=>full({...cfg,identifier:'preview'},native));
  assert.throws(()=>full({...cfg,plugins:{updater:{endpoints:['https://example.invalid']}}},native));
  assert.throws(()=>full(cfg,{...native,identifier:'other'}));
});
test('full package binds CLI, desktop and resources and excludes installer and local files', () => {
  const { pack } = require('./pack-full.cjs');
  const fs = require('node:fs'), path = require('node:path');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'full-test-'));
  const hash = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
  const build = { ...base, channel:'full-v1', commit:'b'.repeat(40) };
  const env = { GITHUB_REPOSITORY:'MengKaiTao88/cockpit-tools', FEATURE_SHA:build.commit,
    DESKTOP_HASH:hash('desktop'), CLI_HASH:hash('cli'), GITHUB_RUN_ID:'123', GITHUB_RUN_ATTEMPT:'1' };
  try {
    for (const name of ['licenses','native-menu-icons','scripts']) fs.mkdirSync(path.join(root,name));
    for (const [name,value] of Object.entries({'cockpit-tools.exe':'desktop','cockpit-cli-bundled.exe':'cli',
      'scripts/claude-desktop-auth-helper.cjs':'helper','native-menu-icons/codex.svg':'icon','licenses/example.txt':'license',
      'uninstall.exe':'uninstaller','config.json':'private'})) fs.writeFileSync(path.join(root,name),value);
    const data = pack(root,build,env);
    const h = data.indexOf(10), end = data.indexOf(10,h+1), index = data.subarray(h+1,end);
    assert.equal(JSON.parse(data.subarray(0,h)).indexHash,hash(index));
    const rows = JSON.parse(index);
    assert.equal(rows.length,5);
    let offset = end+1;
    for (const row of rows) {
      const file = require('node:zlib').inflateRawSync(data.subarray(offset,offset+row.compressed));
      assert.equal(hash(file),row.sha256);
      offset += row.compressed;
    }
    assert.equal(offset,data.length);
    assert.throws(()=>pack(root,build,{...env,CLI_HASH:hash('tamper')}));
    assert.throws(()=>pack(root,{...build,channel:'personal-readonly-v1'},env));
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
test('test-only markers block a preview, even in UTF-16', () => {
  const { scan } = require('./check-payload.cjs');
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'inspection-canary-'));
  const file = path.join(dir, 'fixture.bin');
  try {
    for (const encoding of ['utf8', 'utf16le']) {
      fs.writeFileSync(file, 'mock-only-inspection-secret', encoding);
      assert.throws(() => scan(file), /Synthetic secret/);
    }
  } finally {
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
});
const stable = { tag_name: 'v1.6.10', draft: false, prerelease: false };
test('skip older, identical, draft, pre-release and non-version tags', () => {
  assert.equal(candidate(base, stable), 'v1.6.10');
  for (const tag_name of ['v1.6.2','v1.5.9','v1.6.3-beta.1','v1.6.3\nother','other']) {
    assert.equal(candidate(base, { ...stable, tag_name }), null);
  }
  assert.equal(candidate(base, { ...stable, draft: true }), null);
  assert.equal(candidate(base, { ...stable, prerelease: true }), null);
});
test('a moved tag, changed version or unexpected source fails before building', () => {
  const wanted = { baseline: 'v1.6.10', upstream: 'b'.repeat(40) };
  assert.doesNotThrow(() => validate(wanted, wanted.upstream, '1.6.10'));
  assert.throws(() => validate(wanted, base.upstream, '1.6.10'));
  assert.throws(() => validate(wanted, wanted.upstream, '1.6.2'));
  assert.throws(() => validate({ ...wanted, upstream: 'bad' }, 'bad', '1.6.10'));
});
test('preview never inherits a release endpoint or updater signing mode', () => {
  const config = require('./preview.conf.json');
  assert.equal(preview(config), true);
  assert.throws(() => preview({ ...config, plugins: { updater: { endpoints: ['https://example.invalid'] } } }));
  assert.throws(() => preview({ ...config, bundle: { createUpdaterArtifacts: true } }));
});

test('desktop smoke script parses and does not assign read-only PowerShell variables',
  {skip: process.platform !== 'win32'}, () => {
    const {execFileSync} = require('node:child_process');
    execFileSync('pwsh.exe', ['-NoProfile','-NonInteractive','-Command', `
      $ErrorActionPreference = 'Stop'
      $errorsFound = @()
      $scriptAst = [Management.Automation.Language.Parser]::ParseFile(
        (Resolve-Path './desktop-ui.ps1'), [ref]$null, [ref]$errorsFound)
      if ($errorsFound) { throw $errorsFound[0] }
      $assignments = $scriptAst.FindAll({
        param($node)
        $node -is [Management.Automation.Language.AssignmentStatementAst]
      }, $true)
      $reserved = @(Get-Variable | Where-Object { $_.Options -match 'Constant|ReadOnly' } | ForEach-Object Name)
      foreach ($assignment in $assignments) {
        $targetName = $assignment.Left.VariablePath.UserPath
        if ($targetName -and $targetName -in $reserved) { throw "Reserved variable at line $($assignment.Extent.StartLineNumber)" }
      }
    `], { cwd: __dirname, windowsHide: true, timeout: 15000 });
  });
