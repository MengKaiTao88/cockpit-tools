const assert = require('node:assert/strict');
const test = require('node:test');
const { expectedNsisHash } = require('./payload.cjs');
const { createHash } = require('node:crypto');
const hash = (value) => createHash('sha256').update(value).digest('hex');

test('installed EXE may differ only by the first Tauri NSIS marker', () => {
  const build = Buffer.from('MZ\0__TAURI_BUNDLE_TYPE_VAR_UNK\0__TAURI_BUNDLE_TYPE_VAR_UNK');
  const bundled = 'MZ\0__TAURI_BUNDLE_TYPE_VAR_NSS\0__TAURI_BUNDLE_TYPE_VAR_UNK';
  assert.equal(expectedNsisHash(build), hash(bundled));
  assert.notEqual(expectedNsisHash(build), hash(bundled + 'extra'));
  assert.throws(() => expectedNsisHash(Buffer.from('unrecognized')), /marker/);
});
