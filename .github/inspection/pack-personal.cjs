const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { deflateRawSync } = require('node:zlib');
const assert = require('node:assert/strict');
const build = JSON.parse(fs.readFileSync('inspection-stage/build.json'));
const data = fs.readFileSync(process.argv[2]);
const sha256 = createHash('sha256').update(data).digest('hex');
assert.equal(sha256, process.env.DESKTOP_HASH.toLowerCase());
assert.equal(build.commit, process.env.FEATURE_SHA);
assert.equal(process.env.GITHUB_REPOSITORY,'MengKaiTao88/cockpit-tools');
const manifest = { channel: 'personal-readonly-v1', arch: 'windows-x64', bridge: 1,
  commit: build.commit, baseline: build.baseline, upstream: build.upstream,
  run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
  size: data.length, sha256 };
const output = Buffer.concat([Buffer.from(JSON.stringify(manifest)+'\n'),deflateRawSync(data,{level:6})]);
fs.writeFileSync('personal.cpi',output,{flag:'wx'});
fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Personal sandbox payload SHA-256 '+sha256+'\n');
