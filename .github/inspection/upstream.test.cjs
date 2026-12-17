const { test } = require('node:test');
const assert = require('node:assert/strict');
const { candidate, validate, preview } = require('./upstream.cjs');
const base = { baseline: 'v1.6.2', upstream: 'a'.repeat(40) };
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
