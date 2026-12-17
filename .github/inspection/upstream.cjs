const fs = require('node:fs');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const file = 'src/components/codex/inspection/build.json';
const tag = /^v(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;
const sha = /^[a-f0-9]{40}$/;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function candidate(base, release) {
  if (release.draft !== false || release.prerelease !== false || !tag.test(release.tag_name)) return null;
  const current = tag.exec(base.baseline).slice(1).map(Number);
  const next = tag.exec(release.tag_name).slice(1).map(Number);
  const index = current.findIndex((n, i) => n !== next[i]);
  return index >= 0 && next[index] > current[index] ? release.tag_name : null;
}
function validate(wanted, resolved, version) {
  assert.match(wanted.baseline, tag);
  assert.match(wanted.upstream, sha);
  assert.equal(resolved, wanted.upstream, 'Official tag moved');
  assert.equal('v' + version, wanted.baseline, 'Merged version does not match the official tag');
}
function preview(config) {
  assert.equal(config.identifier, 'io.github.mengkaitao88.cockpit-inspection-preview');
  assert.deepEqual(config.plugins.updater.endpoints, []);
  assert.equal(config.bundle.createUpdaterArtifacts, false);
  return true;
}
function prepare() {
  const base = JSON.parse(fs.readFileSync(file));
  const env = process.env;
  const commit = git('rev-parse', 'HEAD');
  const desired = env.OFFICIAL_TAG ? { baseline: env.OFFICIAL_TAG, upstream: env.OFFICIAL_SHA } : base;
  assert.equal(commit, env.FEATURE_SHA);
  assert.match(desired.baseline, tag);
  assert.match(desired.upstream, sha);
  git('merge-base', '--is-ancestor', base.upstream, commit);
  git('fetch', '--no-tags', 'https://github.com/jlcodes99/cockpit-tools.git', 'refs/tags/' + desired.baseline);
  const resolved = git('rev-parse', 'FETCH_HEAD^{commit}');
  assert.equal(resolved, desired.upstream, 'Unexpected upstream commit');
  if (env.OFFICIAL_TAG) {
    assert.equal(candidate(base, { tag_name: desired.baseline, draft: false, prerelease: false }), desired.baseline);
    git('merge-base', '--is-ancestor', base.upstream, resolved);
    git('-c', 'user.name=Inspection CI', '-c', 'user.email=inspection@example.invalid',
      'merge', '--no-commit', '--no-ff', resolved);
    git('diff', '--exit-code', 'HEAD', '--', '.github/inspection', '.github/workflows/inspection-windows.yml',
      'scripts/inspection', 'src/components/codex/inspection', 'src-tauri/src/inspection.rs', 'src-tauri/src/inspection');
  }
  validate(desired, resolved, JSON.parse(fs.readFileSync('package.json')).version);
  // Compare with the selected official tag *after* the trial merge. Accept upstream
  // changes, but never ship local edits to native account, login or test implementations.
  git('diff', '--quiet', resolved, '--', 'src-tauri/src/commands', 'src-tauri/src/modules',
    'src/services', 'src/stores', 'src/components/codex/pelican', 'src/components/account-guide',
    'src/pages/CodexAddAccountDialog.tsx', 'src/pages/useCodexAccountsBaseController.tsx');
  console.log('Official commands, modules, services, stores, account guide, add dialog and manual tests unchanged.');
  preview(require('./preview.conf.json'));
  const version = desired.baseline.slice(1) + '-preview.' + env.GITHUB_RUN_ID;
  const build = { baseline: desired.baseline, upstream: resolved, version, commit, signed: false };
  fs.writeFileSync(file, JSON.stringify(build, null, 2) + '\n');
  console.log('Preview sources:', build);
}
module.exports = { candidate, validate, preview };
if (require.main === module) prepare();
