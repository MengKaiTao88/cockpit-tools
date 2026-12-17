const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');

// Tauri's patch_binary stamps the NSIS payload, then restores the original
// release executable on disk. Reproduce exactly that change in memory.
function expectedNsisHash(bytes) {
  const offset = bytes.indexOf('__TAURI_BUNDLE_TYPE_VAR_UNK');
  if (offset < 0) throw new Error('Missing Tauri bundle marker');
  const installed = Buffer.from(bytes);
  installed.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset, 'ascii');
  return createHash('sha256').update(installed).digest('hex');
}

module.exports = { expectedNsisHash };
if (require.main === module) console.log(expectedNsisHash(readFileSync(process.argv[2])));
