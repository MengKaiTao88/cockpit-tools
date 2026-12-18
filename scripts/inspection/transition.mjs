import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  rm,
  open,
  readdir,
  lstat,
  statfs,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

async function inventory(stores) {
  const files = [];
  async function walk(index, path) {
    const stat = await lstat(path);
    if (stat.isSymbolicLink()) throw Error('link');
    if (stat.isDirectory()) {
      for (const name of (await readdir(path)).sort()) await walk(index, join(path, name));
    } else if (stat.isFile())
      files.push({ index, path, name: relative(stores[index], path), size: stat.size });
    else throw Error('unsupported');
  }
  for (const [i, path] of stores.entries()) await walk(i, path);
  return files;
}

const magic = Buffer.from('CPI4');
export async function backup({ root, stores, key }) {
  const files = await inventory(stores);
  const space = await statfs(root);
  const bytes = files.reduce((n, f) => n + f.size, 0);
  if (space.bsize * space.bavail < bytes * 3 + 16 * 1024 * 1024) throw Error('space');
  const destination = join(root, randomUUID() + '.backup');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(magic);
  const fd = await open(destination + '.pending', 'wx', 0o600);
  const expected = [];
  try {
    await fd.writeFile(Buffer.concat([magic, iv]));
    for (const { index, path, name, size } of files) {
      const digest = createHash('sha256');
      let read = 0;
      for await (const chunk of createReadStream(path)) {
        digest.update(chunk);
        read += chunk.length;
        await fd.writeFile(cipher.update(JSON.stringify(chunk.toString('base64')) + '\n'));
      }
      if (read !== size) throw Error('changed');
      const metadata = { index, name, size, digest: digest.digest('hex') };
      expected.push(metadata);
      await fd.writeFile(cipher.update(JSON.stringify(metadata) + '\n'));
    }
    await fd.writeFile(Buffer.concat([cipher.final(), cipher.getAuthTag()]));
    await fd.sync();
  } finally {
    await fd.close();
  }
  const actual = await verifyBackup(destination + '.pending', key);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('verify');
  await rename(destination + '.pending', destination);
  await writeFile(destination + '.key', createHash('sha256').update(key).digest('hex'), { flag: 'wx' });
  return destination;
}

export function verifyBackup(path, key) {
  return scanBackup(path, key);
}
async function scanBackup(path, key, visit) {
  const fd = await open(path, 'r');
  const header = Buffer.alloc(16),
    tag = Buffer.alloc(16);
  let size;
  try {
    size = (await fd.stat()).size;
    if (size < 32) throw Error('truncated');
    await fd.read(header, 0, 16, 0);
    await fd.read(tag, 0, 16, size - 16);
  } finally {
    await fd.close();
  }
  if (!header.subarray(0, 4).equals(magic)) throw Error('format');
  const cipher = createDecipheriv('aes-256-gcm', key, header.subarray(4));
  cipher.setAAD(magic);
  cipher.setAuthTag(tag);
  const entries = [];
  let digest = createHash('sha256'),
    length = 0;
  if (size === 32) {
    cipher.final();
    return entries;
  }
  const input = createReadStream(path, { start: 16, end: size - 17 });
  input.on('error', (e) => cipher.destroy(e));
  const lines = createInterface({ input: input.pipe(cipher), crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const row = JSON.parse(line);
      if (typeof row === 'string') {
        const bytes = Buffer.from(row, 'base64');
        if (visit) await visit(entries.length, bytes);
        digest.update(bytes);
        length += bytes.length;
      } else {
        if (row.size !== length || row.digest !== digest.digest('hex')) throw Error('corrupt');
        if (visit) await visit(entries.length, null);
        entries.push(row);
        length = 0;
        digest = createHash('sha256');
      }
    }
    if (length || !cipher.readableEnded) throw Error('truncated');
    return entries;
  } finally {
    input.destroy();
    cipher.destroy();
    lines.close();
  }
}

// Use only authenticated paths from the first pass. A second pass must agree before
// returning the new directory. Never unpack into a running service's data directory.
export async function restoreIsolated(path, key, root, storeCount) {
  const entries = await verifyBackup(path, key);
  const folder = await mkdtemp(join(root, 'restore-'));
  let file;
  try {
    for (let i = 0; i < storeCount; i++) await mkdir(join(folder, String(i)));
    const restored = await scanBackup(path, key, async (i, chunk) => {
      if (!file) {
        const row = entries[i];
        if (
          !row ||
          !Number.isInteger(row.index) ||
          row.index < 0 ||
          row.index >= storeCount ||
          typeof row.name !== 'string' ||
          row.name
            .split(/[\\/]/)
            .some((part) => !part || part === '.' || part === '..' || /[:\u0000-\u001f]/.test(part))
        )
          throw Error('path');
        const destination = join(folder, String(row.index), row.name);
        await mkdir(dirname(destination), { recursive: true });
        file = await open(destination, 'wx', 0o600);
      }
      if (chunk === null) {
        await file.sync();
        await file.close();
        file = undefined;
      } else await file.writeFile(chunk);
    });
    if (file || JSON.stringify(restored) !== JSON.stringify(entries)) throw Error('changed');
    return folder;
  } catch (error) {
    await file?.close();
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}

async function rehearse(system, copy) {
  const folder = await restoreIsolated(copy, system.key, system.root, system.stores.length);
  try {
    const restored = await inventory(system.stores.map((_, i) => join(folder, String(i))));
    const actual = await inventory(system.stores);
    if (restored.length !== actual.length) throw Error('changed');
    async function checksum(path) {
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(path)) digest.update(chunk);
      return digest.digest('hex');
    }
    for (const [i, row] of restored.entries()) {
      const file = actual[i];
      if (
        row.index !== file.index ||
        row.name !== file.name ||
        row.size !== file.size ||
        (await checksum(row.path)) !== (await checksum(file.path))
      )
        throw Error('changed');
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// Data stays in the original stores. Never undo post-upgrade writes by copying a stale backup over them.
export async function transition(system, next) {
  const lockPath = join(system.root, 'transition.lock');
  const lock = await open(lockPath, 'wx', 0o600);
  let release = true;
  try {
    const { busy, verified, active } = await system.check(next);
    if (!verified || busy || !active || next === active) throw Error('blocked');
    const info = await statfs(system.root);
    if (info.bsize * info.bavail < 16 * 1024 * 1024) throw Error('space');
    await lock.writeFile(JSON.stringify({ active, next }));
    await lock.sync();
    await system.beforeStop?.();
    release = false;
    let attempted = false;
    try {
      await system.stop(active);
      const copy = await backup(system);
      await lock.writeFile('\n' + JSON.stringify({ copy }));
      await lock.sync();
      await rehearse(system, copy);
      attempted = true;
      await system.start(next);
      if (!(await system.healthy(next))) throw Error('health');
      await system.startup(next);
      release = true;
      return copy;
    } catch (error) {
      if (attempted) await system.stop(next);
      await system.start(active);
      if (!(await system.healthy(active))) throw Error('manual recovery');
      await system.startup(active);
      release = true;
      throw error;
    }
  } finally {
    await lock.close();
    if (release) await unlink(lockPath);
  }
}
