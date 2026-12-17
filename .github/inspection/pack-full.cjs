const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {deflateRawSync} = require('node:zlib');
const assert = require('node:assert/strict');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function pack(dir, build, env) {
  assert.equal(build.channel,'full-v1');
  assert.equal(build.commit,env.FEATURE_SHA);
  assert.equal(env.GITHUB_REPOSITORY,'MengKaiTao88/cockpit-tools');
  const files = [], chunks = [];
  const add = (name, expected) => {
    const file = path.join(dir,name);
    const stat = fs.lstatSync(file);
    assert.ok(stat.isFile() && stat.size > 0 && stat.size <= 400 * 1024 * 1024);
    const bytes = fs.readFileSync(file);
    const sha256 = hash(bytes);
    if (expected) assert.equal(sha256,expected.toLowerCase());
    const compressed = deflateRawSync(bytes,{level:6});
    files.push({name, size:bytes.length, compressed:compressed.length, sha256});
    chunks.push(compressed);
  };
  assert.ok(env.DESKTOP_HASH && env.CLI_HASH);
  add('cockpit-tools.exe',env.DESKTOP_HASH);
  add('cockpit-cli-bundled.exe',env.CLI_HASH);
  for (const folder of ['licenses','native-menu-icons','scripts']) {
    const root = path.join(dir,folder);
    assert.ok(fs.lstatSync(root).isDirectory());
    for (const name of fs.readdirSync(root).sort()) {
      assert.match(name,/^[a-zA-Z0-9_-]+\.(?:txt|png|svg|cjs)$/);
      add(folder+'/'+name);
    }
  }
  assert.ok(files.some(v=>v.name==='scripts/claude-desktop-auth-helper.cjs'));
  assert.ok(files.some(v=>v.name==='native-menu-icons/codex.svg'));
  const index = JSON.stringify(files);
  const manifest = {channel:'full-v1', arch:'windows-x64', bridge:1, commit:build.commit,
    baseline:build.baseline, upstream:build.upstream, run:env.GITHUB_RUN_ID, attempt:env.GITHUB_RUN_ATTEMPT,
    size:files[0].size, sha256:files[0].sha256, indexHash:hash(index)};
  return Buffer.concat([Buffer.from(JSON.stringify(manifest)+'\n'+index+'\n'),...chunks]);
}
module.exports = {pack};
if (require.main === module) {
  const build = JSON.parse(fs.readFileSync('inspection-stage/build.json'));
  const blob = pack(path.dirname(process.argv[2]),build,process.env);
  fs.writeFileSync('full.cpi',blob,{flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Full personal channel SHA-256 '+hash(blob)+'\n');
}
