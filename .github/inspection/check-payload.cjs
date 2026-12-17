const { readdirSync, readFileSync } = require('node:fs');
const { extname, join } = require('node:path');

function scan(file) {
  const data = readFileSync(file);
  for (const marker of ['CANARY_SECRET', 'mock-only-inspection-secret']) {
    if (data.includes(Buffer.from(marker)) || data.includes(Buffer.from(marker, 'utf16le'))) {
      throw new Error('Synthetic secret detected in production output');
    }
  }
}
function scanTree(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Unexpected link in production output');
    const path = join(dir, entry.name);
    if (entry.isDirectory()) scanTree(path);
    else if (['.js', '.json', '.html', '.map', '.exe', '.txt'].includes(extname(path))) scan(path);
  }
}
module.exports = { scan };
if (require.main === module) {
  if (!process.argv[2]) throw new Error('Missing output directory');
  for (const dir of process.argv.slice(2)) scanTree(dir);
}
