import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { open, readdir, lstat, statfs, rename, unlink, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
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
  if (space.bsize * space.bavail < bytes * 2 + 16 * 1024 * 1024) throw Error('space');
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

export async function verifyBackup(path, key) {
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
        digest.update(bytes);
        length += bytes.length;
      } else {
        if (row.size !== length || row.digest !== digest.digest('hex')) throw Error('corrupt');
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
    release = false;
    await system.stop(active);
    let attempted = false;
    try {
      const copy = await backup(system);
      await lock.writeFile('\n' + JSON.stringify({ copy }));
      await lock.sync();
      const metadata = await verifyBackup(copy, system.key);
      const files = await inventory(system.stores);
      if (metadata.length !== files.length) throw Error('changed');
      for (const [i, row] of metadata.entries()) {
        const file = files[i];
        const digest = createHash('sha256');
        for await (const chunk of createReadStream(file.path)) digest.update(chunk);
        if (
          file.index !== row.index ||
          file.name !== row.name ||
          file.size !== row.size ||
          digest.digest('hex') !== row.digest
        )
          throw Error('changed');
      }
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
